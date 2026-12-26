// What a controlled limb tip can do right now, and doing it. Roots: Absorb, Connect, Grab, Impale,
// Wrap, Break, Sense (underground objects and soil creatures). Branches: Grab seed pods and
// puffballs (pulled back to the trunk to harvest). Branch-type actions (Strike, Barrier, Pick
// Fruit, Send Mana) come from branchTypes.ts. Also the per-frame effects: connections trickle
// resources, wrapped creatures are drained, held objects follow the tip and are collected at the
// trunk.
import * as THREE from 'three';
import type { ResourceId } from '../../core/resourceLedger';
import type { DataStore } from '../../data/dataStore';
import type { GrowthTuning } from '../../data/growthTypes';
import type { IconName, ResourceAmount } from '../../data/types';
import type { BuriedObject, UndergroundField } from '../../world/underground/undergroundField';
import type { SoilCreature, SoilCreatures } from '../../world/underground/soilCreatures';
import type { TreeContext } from '../actionEvaluator';
import { executeAction } from '../actionExecutor';
import { formatPoints } from '../creatureStats';
import { questBus } from '../questEvents';
import type { Interactable } from '../interactable';
import { absorbEfficiency } from './growthCosts';
import type { Limb } from './limb';
import type { LimbNetwork } from './limbNetwork';

export type LimbActionId =
  | 'absorb'
  | 'source_absorb'
  | 'source_connect'
  | 'connect'
  | 'disconnect'
  | 'grab'
  | 'drop'
  | 'impale'
  | 'wrap'
  | 'release'
  | 'break'
  | 'sense'
  | 'strike'
  | 'barrier'
  | 'pick_fruit'
  | 'send_mana'
  | 'pour_essence'
  | 'eat_spirit'
  | 'drip_essence'
  | 'drop_fruit'
  | 'creature_grab'
  | 'creature_drop'
  | 'choke'
  | 'choke_stop'
  | 'drop_spirit'
  | 'absorb_bloom'
  | 'connect_bloom'
  | 'disconnect_bloom'
  | 'plant_seed'
  // Root skills on surface things (rootSurfaceActions.ts)
  | 'surface_impale'
  | 'surface_wrap'
  | 'surface_release'
  | 'surface_absorb'
  | 'surface_absorb_nutrients'
  | 'surface_extract'
  | 'surface_extract_minerals'
  | 'surface_break'
  | 'surface_connect'
  | 'surface_disconnect';

export interface LimbActionView {
  id: LimbActionId;
  label: string;
  detail: string; // cost or why it cannot run
  icon: IconName;
  enabled: boolean;
}

/** A surface prop a branch can carry. */
export interface SurfaceItem {
  interactable: Interactable;
  root: THREE.Object3D;
  home: THREE.Vector3;
  /** A creature body a vine / branch can carry (Grab, limbGrab.ts). */
  body?: { setCarried(p: THREE.Vector3 | null): void };
}

export interface LimbWorld {
  data: DataStore;
  growth: GrowthTuning;
  network: LimbNetwork;
  field: UndergroundField;
  soil: SoilCreatures;
  tree(): TreeContext;
  surfaceItems: SurfaceItem[];
  worldTime(): number;
  message(text: string): void;
  /** Resource wisp flying from a point to the crown. */
  wisp(from: THREE.Vector3, gained: ResourceAmount): void;
  /** Seed Nurture: true = a delivered buried seed was stored instead of giving Evolution. */
  keepSeed?: () => boolean;
  /** Your level for Grab (the tree's rank tier through Tame.TreeTierLevels); 1 when missing. */
  treeLevel?: () => number;
}

export interface LimbActionResult {
  ok: boolean;
  message: string;
}

export const GRABBABLE_SURFACE = new Set(['seed_windborne', 'mushroom_puffball']);
export const ABSORBABLE: BuriedObject['kind'][] = ['water', 'mineral', 'crystal', 'deadroot'];
export const CONNECTABLE: BuriedObject['kind'][] = ['water', 'mineral', 'crystal'];
export const GRABBABLE_BURIED: BuriedObject['kind'][] = ['seed', 'bone'];
const DELIVER_HEIGHT = 1.6; // m: a held object counts as "at the trunk" within this height of the base
const RESOURCE_NAME: Record<ResourceId, string> = { NatureEnergy: 'Energy', Mana: 'Mana', Water: 'Water', Nutrients: 'Nutrients' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How far from the tip a root reaches objects / soil creatures (to their surface). */
export function reachOf(limb: Limb): number {
  return limb.t.ReachRadius + limb.tipRadius();
}

function heldObject(limb: Limb, world: LimbWorld): BuriedObject | null {
  return limb.held?.source === 'underground' ? world.field.byId(limb.held.id) ?? null : null;
}

function heldSurface(limb: Limb, world: LimbWorld): SurfaceItem | null {
  return limb.held?.source === 'surface' ? world.surfaceItems.find((s) => s.interactable.index === limb.held!.id) ?? null : null;
}

export function isHeldByAny(world: LimbWorld, source: 'underground' | 'surface', id: number): boolean {
  return world.network.limbs.some((l) => l.held?.source === source && l.held.id === id);
}

function absorbTarget(limb: Limb, world: LimbWorld) {
  return world.field.nearest(limb.tip(), reachOf(limb), (o) => ABSORBABLE.includes(o.kind) && o.amount > 0.01);
}

function creatureTarget(limb: Limb, world: LimbWorld, filter: (c: SoilCreature) => boolean = () => true) {
  return world.soil.nearest(limb.tip(), reachOf(limb), filter);
}

function grabSurfaceTarget(limb: Limb, world: LimbWorld): SurfaceItem | null {
  const range = world.growth.BranchTypes.GrabRange + limb.tipRadius();
  let best: SurfaceItem | null = null;
  let bestD = Infinity;
  const tip = limb.tip();
  for (const s of world.surfaceItems) {
    const it = s.interactable;
    if (!it.isAvailable() || !GRABBABLE_SURFACE.has(it.id) || isHeldByAny(world, 'surface', it.index)) continue;
    const d = new THREE.Vector3(...it.focusPoint()).distanceTo(tip) - it.selectRadius;
    if (d <= range && d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** Contextual actions for the tip (only things in reach are listed; Sense is always there underground). */
export function rootActions(limb: Limb, world: LimbWorld): LimbActionView[] {
  const views: LimbActionView[] = [];
  const res = world.tree().resources;
  const ug = world.growth.Underground;
  const sc = world.growth.SoilCreatures;
  const energy = res.get('NatureEnergy');
  const dead = limb.withered ? 'Withered - pull it back to heal' : '';

  const abs = absorbTarget(limb, world);
  if (abs) {
    const r = abs.obj.resource!;
    const full = res.room(r) <= 0.01;
    views.push({ id: 'absorb', label: `Absorb ${RESOURCE_NAME[r]}`, detail: dead || (full ? `${RESOURCE_NAME[r]} storage full` : `${cap(abs.obj.label)} · ${Math.floor(abs.obj.amount)} left`), icon: 'Absorb', enabled: !dead && !full });
  }
  if (limb.connection !== null) {
    const o = world.field.byId(limb.connection);
    views.push({ id: 'disconnect', label: 'Disconnect', detail: o ? (o.link ? `Tapped into the ${o.label}` : `Tapped into ${o.label} · ${Math.floor(o.amount)} left`) : '', icon: 'ConnectRoot', enabled: true });
  } else {
    const con = world.field.nearest(limb.tip(), reachOf(limb), (o) => CONNECTABLE.includes(o.kind) && o.amount > 0.01);
    if (con) views.push({ id: 'connect', label: 'Connect', detail: dead || `Tap the ${con.obj.label}: +${(ug.ConnectRatePerSecond * absorbEfficiency(limb)).toFixed(2)} ${RESOURCE_NAME[con.obj.resource!]}/s`, icon: 'ConnectRoot', enabled: !dead });
  }
  const held = heldObject(limb, world);
  if (held) views.push({ id: 'drop', label: 'Drop', detail: `Holding ${held.label} - pull back to the trunk to collect`, icon: 'Seed', enabled: true });
  else {
    const g = world.field.nearest(limb.tip(), reachOf(limb), (o) => GRABBABLE_BURIED.includes(o.kind) && !isHeldByAny(world, 'underground', o.id));
    if (g) views.push({ id: 'grab', label: `Grab ${cap(g.obj.label)}`, detail: dead || 'Hold it, then pull the root back to the trunk', icon: 'Seed', enabled: !dead });
    // A root out of the soil grabs surface items like a branch (user 2026-12-06).
    else views.push(...branchGrabActions(limb, world));
  }
  if (limb.wrapping !== null) {
    const c = world.soil.byId(limb.wrapping);
    views.push({ id: 'release', label: 'Release', detail: c ? `${c.label} ${c.health.toFixed(1)}/${c.maxHealth.toFixed(1)} health` : '', icon: 'Animal', enabled: true });
  } else {
    const c = creatureTarget(limb, world, (x) => x.wrappedBy === null);
    if (c) {
      const dmg = (sc.ImpaleDamage + world.tree().upgrades.bonus('AttackDamage')) * (limb.group?.strength ?? 1);
      views.push({ id: 'impale', label: `Impale ${c.creature.label}`, detail: dead || (energy < sc.ImpaleEnergy ? `Needs ${sc.ImpaleEnergy} Nature Energy` : `${dmg.toFixed(2)} damage · ${sc.ImpaleEnergy} Energy`), icon: 'Attack', enabled: !dead && energy >= sc.ImpaleEnergy });
      views.push({ id: 'wrap', label: `Wrap ${c.creature.label}`, detail: dead || (energy < sc.WrapEnergy ? `Needs ${sc.WrapEnergy} Nature Energy` : `Hold and drain it · ${sc.WrapEnergy} Energy`), icon: 'Influence', enabled: !dead && energy >= sc.WrapEnergy });
    }
  }
  const rock = world.field.nearest(limb.tip(), reachOf(limb) + 0.1, (o) => o.kind === 'rock');
  if (rock) {
    let why = dead;
    if (!why && !rock.obj.cracked) why = 'Too solid - look for a cracked rock';
    else if (!why && limb.baseRadius < ug.BreakMinRadius) why = 'This root is too thin to crack stone';
    else if (!why && energy < ug.BreakEnergy) why = `Needs ${ug.BreakEnergy} Nature Energy`;
    views.push({ id: 'break', label: 'Break Rock', detail: why || `Shatter it · ${ug.BreakEnergy} Energy`, icon: 'Break', enabled: !why });
  }
  const mana = res.get('Mana');
  views.push({ id: 'sense', label: 'Sense', detail: mana < ug.SenseManaCost ? `Needs ${ug.SenseManaCost} Mana` : `Reveal things within ${ug.SenseRadius} m · ${ug.SenseManaCost} Mana`, icon: 'Analyze', enabled: mana >= ug.SenseManaCost });
  return views;
}

/** Branch tip actions that do not depend on the branch type (Grab / Drop). */
export function branchGrabActions(limb: Limb, world: LimbWorld): LimbActionView[] {
  const held = heldSurface(limb, world);
  if (held) return [{ id: 'drop', label: 'Drop', detail: `Holding ${held.interactable.definition?.DisplayName ?? ''} - pull back to the trunk to harvest`, icon: 'Seed', enabled: true }];
  const g = grabSurfaceTarget(limb, world);
  if (!g) return [];
  const dead = limb.withered ? 'Withered - pull it back to heal' : '';
  return [{ id: 'grab', label: `Grab ${g.interactable.definition?.DisplayName ?? ''}`, detail: dead || 'Pull it back to the trunk to harvest', icon: 'Seed', enabled: !dead }];
}

/** source: what it came from (buried kind, 'soil_grub' ...), for evolution materials and counters. */
function addResource(world: LimbWorld, id: ResourceId, amount: number, from: THREE.Vector3, source?: string): number {
  const stored = world.tree().resources.add(id, amount);
  if (stored > 0) {
    world.wisp(from, { Resource: id, Amount: stored });
    questBus.emit({ type: 'absorb', resource: id, amount: stored, source });
  }
  return stored;
}

function rewardKill(world: LimbWorld, c: SoilCreature): string {
  const sc = world.growth.SoilCreatures;
  const nt = world.growth.Nests;
  const ev = (c.kind === 'grub' ? sc.GrubEvolution : c.kind === 'beetle' ? sc.BeetleEvolution : nt.AntEvolution) * (c.queen ? nt.QueenEvolution : 1);
  world.tree().evolution.add(ev, 'kill');
  questBus.emit({ type: 'kill', target: `soil_${c.kind}`, by: 'tree' });
  const n = addResource(world, 'Nutrients', c.maxHealth * sc.NutrientsPerHealth * 0.5, c.pos, `soil_${c.kind}`);
  return `Killed ${c.label} · +${Math.round(n)} Nutrients · Evolution +${formatPoints(ev)}`;
}

export function runLimbAction(limb: Limb, id: LimbActionId, world: LimbWorld): LimbActionResult {
  const views = limb.kind === 'root' ? rootActions(limb, world) : branchGrabActions(limb, world);
  const view = views.find((v) => v.id === id);
  if (!view) return { ok: false, message: 'Nothing in reach' };
  if (!view.enabled) return { ok: false, message: view.detail };
  const res = world.tree().resources;
  const ug = world.growth.Underground;
  const sc = world.growth.SoilCreatures;
  const tip = limb.tip();
  switch (id) {
    case 'absorb': {
      const target = absorbTarget(limb, world)!;
      const o = target.obj;
      const want = Math.min(ug.AbsorbChunk * absorbEfficiency(limb), o.amount, res.room(o.resource!));
      const got = world.field.take(o, want);
      const stored = addResource(world, o.resource!, got, o.pos, o.kind);
      return { ok: stored > 0, message: `+${Math.round(stored)} ${world.data.resource(o.resource!).DisplayName} - ${cap(o.label)}` };
    }
    case 'connect': {
      const con = world.field.nearest(tip, reachOf(limb), (o) => CONNECTABLE.includes(o.kind) && o.amount > 0.01)!;
      limb.connection = con.obj.id;
      limb.autoRetract = false;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} taps the ${con.obj.label}` };
    }
    case 'disconnect':
      limb.connection = null;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} lets go` };
    case 'grab': {
      const buried = limb.kind === 'root' ? world.field.nearest(tip, reachOf(limb), (o) => GRABBABLE_BURIED.includes(o.kind) && !isHeldByAny(world, 'underground', o.id)) : null;
      if (!buried) {
        const g = grabSurfaceTarget(limb, world)!;
        limb.held = { source: 'surface', id: g.interactable.index };
        world.network.updateActivity(limb);
        return { ok: true, message: `${limb.name} grabs the ${g.interactable.definition?.DisplayName ?? ''} - pull it back to the trunk` };
      }
      const g = buried;
      limb.held = { source: 'underground', id: g.obj.id };
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} grabs the ${g.obj.label} - pull it back to the trunk` };
    }
    case 'drop':
      dropHeld(limb, world);
      return { ok: true, message: `${limb.name} drops it` };
    case 'impale': {
      const c = creatureTarget(limb, world, (x) => x.wrappedBy === null)!.creature;
      if (!res.spend([{ Resource: 'NatureEnergy', Amount: sc.ImpaleEnergy }])) return { ok: false, message: `Needs ${sc.ImpaleEnergy} Nature Energy` };
      const m = world.network.mods;
      const dmg = (sc.ImpaleDamage + world.tree().upgrades.bonus('AttackDamage')) * m.drain * (limb.group?.strength ?? 1);
      if (m.drainMana > 0) res.trickle('Mana', m.drainMana);
      questBus.emit({ type: 'hit' });
      if (world.soil.damage(c, dmg)) return { ok: true, message: rewardKill(world, c) };
      return { ok: true, message: `Impaled the ${c.label} (-${dmg.toFixed(1)} health${m.drainMana > 0 ? `, +${m.drainMana.toFixed(1)} Mana` : ''})` };
    }
    case 'wrap': {
      const c = creatureTarget(limb, world, (x) => x.wrappedBy === null)!.creature;
      if (!res.spend([{ Resource: 'NatureEnergy', Amount: sc.WrapEnergy }])) return { ok: false, message: `Needs ${sc.WrapEnergy} Nature Energy` };
      c.wrappedBy = limb.id;
      limb.wrapping = c.id;
      limb.autoRetract = false;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} wraps the ${c.label} and drains it` };
    }
    case 'release': {
      const c = limb.wrapping !== null ? world.soil.byId(limb.wrapping) : undefined;
      if (c) c.wrappedBy = null;
      limb.wrapping = null;
      world.network.updateActivity(limb);
      return { ok: true, message: `${limb.name} releases it` };
    }
    case 'break': {
      const rock = world.field.nearest(tip, reachOf(limb) + 0.1, (o) => o.kind === 'rock')!.obj;
      if (!res.spend([{ Resource: 'NatureEnergy', Amount: ug.BreakEnergy }])) return { ok: false, message: `Needs ${ug.BreakEnergy} Nature Energy` };
      world.field.remove(rock);
      const n = addResource(world, 'Nutrients', ug.BreakNutrients, rock.pos);
      return { ok: true, message: `The rock shatters · +${Math.round(n)} Nutrients` };
    }
    case 'sense': {
      if (!res.spend([{ Resource: 'Mana', Amount: ug.SenseManaCost }])) return { ok: false, message: `Needs ${ug.SenseManaCost} Mana` };
      const n = world.field.sense(tip, world.worldTime());
      return { ok: true, message: n > 0 ? `Sensed ${n} thing${n === 1 ? '' : 's'} nearby` : 'Nothing within reach of your senses' };
    }
    default:
      return { ok: false, message: '' };
  }
}

/** Lets go of whatever the tip holds where it is (surface props return to their spot). */
export function dropHeld(limb: Limb, world: LimbWorld): void {
  const s = heldSurface(limb, world);
  if (s) {
    s.root.position.copy(s.home);
    s.root.updateMatrixWorld(true);
  }
  limb.held = null;
  world.network.updateActivity(limb);
}

function atTrunk(limb: Limb, world: LimbWorld): boolean {
  const o = world.network.origin;
  const tip = limb.tip();
  return Math.hypot(tip.x - o.x, tip.z - o.z) <= limb.t.DeliverRadius + world.network.trunkRadius && Math.abs(tip.y - o.y) <= DELIVER_HEIGHT;
}

/** Per-frame (world time) effects of what the tips are doing. */
export function tickLimbEffects(world: LimbWorld, dt: number): void {
  if (dt <= 0) return;
  const res = world.tree().resources;
  const ug = world.growth.Underground;
  const sc = world.growth.SoilCreatures;
  for (const limb of [...world.network.limbs]) {
    if (limb.withered && (limb.held || limb.wrapping !== null)) {
      dropHeld(limb, world);
      const c = limb.wrapping !== null ? world.soil.byId(limb.wrapping) : undefined;
      if (c) c.wrappedBy = null;
      limb.wrapping = null;
    }
    // Connection: steady trickle until the source runs dry.
    // Connection: steady trickle until the source runs dry (linked sources tick in linkedSources.ts).
    if (limb.connection !== null && !world.field.byId(limb.connection)?.link) {
      const o = world.field.byId(limb.connection);
      if (!o || o.gone || o.amount <= 0.01) {
        limb.connection = null;
        if (o) world.message(`The ${o.label} ran dry`);
      } else if (o.resource && res.room(o.resource) > 0) {
        const got = world.field.take(o, Math.min(ug.ConnectRatePerSecond * absorbEfficiency(limb) * dt, res.room(o.resource)));
        const stored = res.trickle(o.resource, got);
        // Tapped sources count like absorbing (quests, evolution materials and counters).
        if (stored > 0) questBus.emit({ type: 'absorb', resource: o.resource, amount: stored, source: o.kind });
      }
    }
    // Wrap: drain the creature into Nutrients.
    if (limb.wrapping !== null) {
      const c = world.soil.byId(limb.wrapping);
      if (!c || !c.alive) limb.wrapping = null;
      else {
        c.pos.copy(limb.tip());
        const m = world.network.mods;
        const drained = Math.min(sc.WrapDrainPerSecond * m.drain * (limb.group?.strength ?? 1) * dt, c.health);
        res.trickle('Nutrients', drained * sc.NutrientsPerHealth);
        if (m.drainMana > 0) res.trickle('Mana', m.drainMana * dt);
        if (world.soil.damage(c, drained)) {
          limb.wrapping = null;
          world.message(rewardKill(world, c));
        }
      }
    }
    // Held underground objects ride on the tip; at the trunk they are taken in.
    const held = heldObject(limb, world);
    if (held) {
      if (held.gone) limb.held = null;
      else {
        world.field.moveTo(held, limb.tip());
        if (atTrunk(limb, world)) {
          limb.held = null;
          world.field.remove(held);
          questBus.emit({ type: 'deliver', item: held.kind });
          if (held.kind === 'seed' && world.keepSeed?.()) {
            world.message('The buried seed is kept for planting (Seed Nurture)');
          } else if (held.kind === 'seed') {
            world.tree().evolution.add(ug.SeedEvolution, 'absorb');
            world.message(`The buried seed joins your roots · Evolution +${formatPoints(ug.SeedEvolution)}`);
          } else if (held.resource) {
            const n = addResource(world, held.resource, held.amount, limb.tip(), held.kind);
            world.message(`+${Math.round(n)} ${world.data.resource(held.resource).DisplayName} - ${cap(held.label)}`);
          }
        }
      }
    }
    const surf = heldSurface(limb, world);
    if (surf) {
      if (!surf.interactable.isAvailable()) {
        dropHeld(limb, world);
      } else {
        surf.root.position.copy(limb.tip());
        surf.root.updateMatrixWorld(true);
        if (atTrunk(limb, world)) {
          surf.root.position.copy(surf.home);
          surf.root.updateMatrixWorld(true);
          limb.held = null;
          questBus.emit({ type: 'deliver', item: surf.interactable.id });
          const out = executeAction(world.data, 'harvest', surf.interactable, world.tree());
          if (out.succeeded) {
            for (const g of out.gained) world.wisp(limb.tip(), g);
            world.message(out.message);
          } else world.message(out.message || 'Cannot harvest it');
        }
      }
    }
    world.network.updateActivity(limb);
  }
}
