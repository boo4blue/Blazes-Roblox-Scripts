// Root skills on things above the ground (user 2026-12-06). A root tip in reach of a surface thing can:
// Impale / Wrap animals and monsters (Wrap holds it still and squeezes it every WrapHitSeconds until Release or it
// dies), Absorb / Extract plants, mushrooms, motes, water and remains, Connect for a steady trickle, and Break rocks,
// crystals and logs. The surface actions run through the normal action data (costs, abilities, rewards, kills), from
// the root tip instead of the trunk. Grabbing surface items is in limbActions.ts (shared with branches).
// Numbers: growthTuning.json RootSurface.
import * as THREE from 'three';
import type { ResourceId } from '../../core/resourceLedger';
import type { ActionDef } from '../../data/types';
import { evaluateOne, collectedResources, type TreeContext } from '../actionEvaluator';
import { executeAction, strikeCreature } from '../actionExecutor';
import type { Interactable } from '../interactable';
import { paralysis } from '../paralysis';
import { questBus } from '../questEvents';
import type { BranchWorld } from './branchTypes';
import type { Limb } from './limb';
import { reachOf, type LimbActionId, type LimbActionResult, type LimbActionView, type LimbWorld } from './limbActions';

export type RootSurfaceActionId = Extract<LimbActionId, `surface_${string}`>;

/** Surface actions a root can run, in list order, and the action data each one uses. */
const COLLECT: { id: RootSurfaceActionId; action: string }[] = [
  { id: 'surface_absorb', action: 'absorb' },
  { id: 'surface_absorb_nutrients', action: 'absorb_nutrients' },
  { id: 'surface_extract', action: 'extract' },
  { id: 'surface_extract_minerals', action: 'extract_minerals' },
  { id: 'surface_break', action: 'break' },
];
const CONNECT_ACTIONS = ['absorb', 'absorb_nutrients'];

/** Which existing effect each surface action shows (world/fx/treeFx.ts). */
export const SURFACE_FX: Record<RootSurfaceActionId, string> = {
  surface_impale: 'impale',
  surface_wrap: 'wrap',
  surface_release: 'release',
  surface_absorb: 'absorb',
  surface_absorb_nutrients: 'absorb',
  surface_extract: 'absorb',
  surface_extract_minerals: 'absorb',
  surface_break: 'break',
  surface_connect: 'connect',
  surface_disconnect: 'disconnect',
};

export function isRootSurfaceAction(id: string): id is RootSurfaceActionId {
  return id in SURFACE_FX;
}

/** The tree context with the reach measured from the root tip (the actions check reach from `trunk`). */
function fromTip(world: LimbWorld, limb: Limb): TreeContext {
  const tip = limb.tip();
  return { ...world.tree(), trunk: [tip.x, tip.y, tip.z], damageScale: limb.group?.strength ?? 1 };
}

/** Distance from the tip to the thing's surface (focus point minus its select radius). */
function gap(limb: Limb, it: Interactable): number {
  return new THREE.Vector3(...it.focusPoint()).distanceTo(limb.tip()) - it.selectRadius;
}

function inReach(limb: Limb, it: Interactable, world: LimbWorld): boolean {
  return gap(limb, it) <= reachOf(limb) + world.growth.RootSurface.ExtraReach;
}

function byIndex(world: LimbWorld, index: number | null): Interactable | null {
  if (index === null) return null;
  return world.surfaceItems.find((s) => s.interactable.index === index)?.interactable ?? null;
}

/** Nearest available surface thing in reach that passes the filter. */
function nearest(limb: Limb, world: LimbWorld, filter: (it: Interactable) => boolean): Interactable | null {
  let best: Interactable | null = null;
  let bestGap = Infinity;
  for (const s of world.surfaceItems) {
    const it = s.interactable;
    if (!it.isAvailable() || !filter(it) || !inReach(limb, it, world)) continue;
    const g = gap(limb, it);
    if (g < bestGap) {
      bestGap = g;
      best = it;
    }
  }
  return best;
}

const isCreature = (it: Interactable) => it.isCreatureForm() && it.getHealth() > 0;
const name = (it: Interactable) => it.definition?.DisplayName ?? '';
const hasAction = (it: Interactable, id: string) => !!it.definition?.Actions?.includes(id);

/** Root tip actions on surface things in reach (empty when nothing above ground is near the tip). */
export function rootSurfaceActions(limb: Limb, world: LimbWorld): LimbActionView[] {
  if (limb.kind !== 'root') return [];
  // Only a tip at or just under the surface (within the soil's top layer) can work on things above it.
  const tip = limb.tip();
  const ground = (world as Partial<BranchWorld>).ground;
  if (ground && tip.y < ground(tip.x, tip.z) - world.growth.Underground.MinDepth) return [];
  const views: LimbActionView[] = [];
  const rs = world.growth.RootSurface;
  const res = world.tree().resources;
  const energy = res.get('NatureEnergy');
  const dead = limb.withered ? 'Withered - pull it back to heal' : '';
  const tree = fromTip(world, limb);

  // Animals and monsters.
  const held = byIndex(world, limb.surfaceWrap);
  if (held) views.push({ id: 'surface_release', label: 'Release', detail: `${name(held)} ${held.getHealth().toFixed(1)}/${held.maxHealth().toFixed(1)} health`, icon: 'Animal', enabled: true });
  else {
    const c = nearest(limb, world, isCreature);
    if (c) {
      const attack = world.data.findAction('attack');
      const why = attack ? evaluateOne(world.data, attack, c, tree) : { state: 'unavailable', status: '' };
      const friend = c.guard?.() ? `The ${name(c)} is your friend` : '';
      const impaleWhy = dead || friend || (why.state === 'available' ? '' : why.status);
      views.push({ id: 'surface_impale', label: `Impale ${name(c)}`, detail: impaleWhy || why.status || 'Stab it with the root tip', icon: 'Attack', enabled: !impaleWhy });
      const wrapWhy = dead || friend || (energy < rs.WrapEnergy ? `Needs ${rs.WrapEnergy} Nature Energy` : '');
      views.push({ id: 'surface_wrap', label: `Wrap ${name(c)}`, detail: wrapWhy || `Hold it still and squeeze · ${rs.WrapEnergy} Energy`, icon: 'Influence', enabled: !wrapWhy });
    }
  }

  // Plants, mushrooms, motes, water, rocks, logs, remains: one button per action the thing has.
  const thing = nearest(limb, world, (it) => !isCreature(it) && COLLECT.some((c) => hasAction(it, c.action)));
  if (thing) {
    for (const c of COLLECT) {
      if (!hasAction(thing, c.action)) continue;
      const def = world.data.findAction(c.action);
      if (!def) continue;
      const e = evaluateOne(world.data, def, thing, tree);
      if (e.state === 'hidden') continue;
      const why = dead || (e.state === 'available' ? '' : e.status);
      views.push({ id: c.id, label: `${def.DisplayName} ${name(thing)}`, detail: why || e.status || def.ShortDescription, icon: def.Icon, enabled: !why });
    }
  }
  const tapped = byIndex(world, limb.surfaceConnection);
  if (tapped) views.push({ id: 'surface_disconnect', label: 'Disconnect', detail: `Tapped into ${name(tapped)}`, icon: 'ConnectRoot', enabled: true });
  else {
    const src = nearest(limb, world, (it) => !isCreature(it) && CONNECT_ACTIONS.some((a) => hasAction(it, a)) && connectResources(world, it).length > 0);
    if (src) views.push({ id: 'surface_connect', label: `Connect ${name(src)}`, detail: dead || `Drink from it steadily · ${rs.ConnectRatePerSecond.toFixed(2)}/s`, icon: 'ConnectRoot', enabled: !dead });
  }
  return views;
}

/** Tap-to-act: the surface actions a root could aim for on this thing, and its reach (tapTargets.ts). */
export function rootSurfaceTapIds(world: LimbWorld, it: Interactable, creature: boolean): { id: RootSurfaceActionId; label: string; icon: string }[] {
  if (creature) {
    return [
      { id: 'surface_impale', label: 'Impale', icon: 'Attack' },
      { id: 'surface_wrap', label: 'Wrap', icon: 'Influence' },
    ];
  }
  const out: { id: RootSurfaceActionId; label: string; icon: string }[] = [];
  for (const c of COLLECT) {
    const def = hasAction(it, c.action) ? world.data.findAction(c.action) : undefined;
    if (def) out.push({ id: c.id, label: def.DisplayName, icon: def.Icon });
  }
  if (CONNECT_ACTIONS.some((a) => hasAction(it, a)) && connectResources(world, it).length > 0) out.push({ id: 'surface_connect', label: 'Connect', icon: 'ConnectRoot' });
  return out;
}

export function rootSurfaceReach(limb: Limb, world: LimbWorld): number {
  return reachOf(limb) + world.growth.RootSurface.ExtraReach;
}

/** Resources a Connect draws from this thing (what its Absorb collects and it still holds). */
export function connectResources(world: LimbWorld, it: Interactable): ResourceId[] {
  const out = new Set<ResourceId>();
  for (const a of CONNECT_ACTIONS) {
    if (!hasAction(it, a)) continue;
    const def = world.data.findAction(a) as ActionDef | undefined;
    if (def) for (const id of collectedResources(def, it)) if (it.amount(id) > 0.01) out.add(id);
  }
  return [...out];
}

export function runRootSurfaceAction(limb: Limb, id: RootSurfaceActionId, world: LimbWorld): LimbActionResult {
  const view = rootSurfaceActions(limb, world).find((v) => v.id === id);
  if (!view) return { ok: false, message: 'Nothing in reach' };
  if (!view.enabled) return { ok: false, message: view.detail };
  const rs = world.growth.RootSurface;
  const res = world.tree().resources;
  const tree = fromTip(world, limb);
  switch (id) {
    case 'surface_impale': {
      const c = nearest(limb, world, isCreature)!;
      const out = executeAction(world.data, 'attack', c, tree);
      if (!out.succeeded) return { ok: false, message: out.message };
      const m = world.network.mods;
      if (m.drainMana > 0) res.trickle('Mana', m.drainMana);
      const para = paralysis.afterHit(c, m.paralyse, !c.isCreatureForm());
      return { ok: true, message: out.message.replace('Your roots lash', 'Your root impales') + para };
    }
    case 'surface_wrap': {
      const c = nearest(limb, world, isCreature)!;
      if (!res.spend([{ Resource: 'NatureEnergy', Amount: rs.WrapEnergy }])) return { ok: false, message: `Needs ${rs.WrapEnergy} Nature Energy` };
      limb.surfaceWrap = c.index;
      limb.wrapTimer = rs.WrapHitSeconds;
      limb.autoRetract = false;
      paralysis.stun(c, rs.WrapHitSeconds * 2);
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} wraps the ${name(c)} and squeezes` };
    }
    case 'surface_release':
      releaseSurface(limb, world);
      return { ok: true, message: `${limb.name} releases it` };
    case 'surface_connect': {
      const src = nearest(limb, world, (it) => !isCreature(it) && CONNECT_ACTIONS.some((a) => hasAction(it, a)) && connectResources(world, it).length > 0)!;
      limb.surfaceConnection = src.index;
      limb.autoRetract = false;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} taps the ${name(src)}` };
    }
    case 'surface_disconnect':
      limb.surfaceConnection = null;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} lets go` };
    default: {
      const c = COLLECT.find((x) => x.id === id)!;
      const thing = nearest(limb, world, (it) => !isCreature(it) && hasAction(it, c.action))!;
      const out = executeAction(world.data, c.action, thing, tree);
      if (out.succeeded) for (const g of out.gained) world.wisp(limb.tip(), g);
      return { ok: out.succeeded, message: out.message };
    }
  }
}

function releaseSurface(limb: Limb, world: LimbWorld): void {
  limb.surfaceWrap = null;
  world.network.updateActivity(limb);
}

/** Per-frame (world time): wrapped surface creatures are held and squeezed; connections trickle. */
export function tickRootSurface(world: LimbWorld, dt: number): void {
  if (dt <= 0) return;
  const rs = world.growth.RootSurface;
  const res = world.tree().resources;
  for (const limb of world.network.limbs) {
    if (limb.kind !== 'root') continue;
    if (limb.surfaceWrap !== null) {
      const c = byIndex(world, limb.surfaceWrap);
      // Lets go when withered, when the creature is gone, or when the tip was pulled away from it.
      if (!c || !isCreature(c) || !c.isAvailable() || limb.withered || gap(limb, c) > reachOf(limb) + rs.ExtraReach + rs.HoldSlack) {
        releaseSurface(limb, world);
      } else {
        paralysis.stun(c, rs.WrapHitSeconds * 2);
        limb.wrapTimer -= dt;
        if (limb.wrapTimer <= 0) {
          limb.wrapTimer += rs.WrapHitSeconds;
          const m = world.network.mods;
          const hit = strikeCreature(c, rs.WrapDamage * m.drain, fromTip(world, limb), 'Your root squeezes');
          const n = res.trickle('Nutrients', rs.WrapDamage * m.drain * rs.NutrientsPerHit);
          if (n > 0) questBus.emit({ type: 'absorb', resource: 'Nutrients', amount: n, source: 'wrap' });
          if (m.drainMana > 0) res.trickle('Mana', m.drainMana * rs.WrapHitSeconds);
          if (hit.killed) {
            releaseSurface(limb, world);
            world.message(hit.message);
          }
        }
      }
    }
    if (limb.surfaceConnection !== null) {
      const it = byIndex(world, limb.surfaceConnection);
      const ids = it && it.isAvailable() && !limb.withered && gap(limb, it) <= reachOf(limb) + rs.ExtraReach + rs.HoldSlack ? connectResources(world, it) : [];
      if (!it || ids.length === 0) {
        limb.surfaceConnection = null;
        if (it) world.message(`The ${name(it)} has nothing left to give`);
        world.network.updateActivity(limb);
        continue;
      }
      for (const id of ids) {
        const got = it.take(id, Math.min(rs.ConnectRatePerSecond * dt, res.room(id)));
        const stored = res.trickle(id, got);
        if (stored > 0) {
          it.notifyCollected(stored);
          questBus.emit({ type: 'absorb', resource: id, amount: stored, source: it.id });
        }
      }
    }
  }
}
