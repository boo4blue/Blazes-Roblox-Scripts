// Grab / Carry / Drop / Choke for vines and branches (user 2026-12-12: "grab, which wraps around the target, and then
// you could move them around, or you can bring them places, and you can drop them, or you can choke them. And the grab
// doesn't work on everything, depending on the strength of the vine and the weight of the monster, or the level of the
// monster and the level of you").
//  - Grab: a creature in reach is lifted and hangs from the tip; you keep steering, so it comes along. Only if the
//    limb's grip strength ≥ the creature's weight × max(MinLevelRatio, its level ÷ your level).
//  - While held it cannot act (held still like a wrapped creature) and struggles: the bar fills at StrugglePerSecond ×
//    (needed ÷ strength) per second; full = it breaks free.
//  - Choke: damage every ChokeHitSeconds (scales with strength), Nature Energy per second; a kill gives the normal
//    kill rewards (strikeCreature).
//  - Drop: it falls where it is.
// Numbers: data/grabTuning.json (Strong Grip upgrade: GripStrength).
import * as THREE from 'three';
import { GRAB, type GrabTuning } from '../../data/grabTypes';
import { strikeCreature } from '../actionExecutor';
import type { Interactable } from '../interactable';
import { paralysis } from '../paralysis';
import type { Limb } from './limb';
import { reachOf, type LimbActionId, type LimbActionResult, type LimbActionView, type LimbWorld, type SurfaceItem } from './limbActions';

export type GrabActionId = Extract<LimbActionId, 'creature_grab' | 'creature_drop' | 'choke' | 'choke_stop'>;
const IDS = new Set<string>(['creature_grab', 'creature_drop', 'choke', 'choke_stop']);

export function isGrabAction(id: string): id is GrabActionId {
  return IDS.has(id);
}

const canGrab = (l: Limb) => l.kind === 'vine' || l.kind === 'branch';
const alive = (it: Interactable) => it.isCreatureForm() && it.getHealth() > 0 && it.isAvailable();
const name = (it: Interactable) => it.definition?.DisplayName ?? 'creature';
const fmt = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));

/** Grip strength of a vine / branch: by kind × (base thickness ÷ start)^exp × limbs in its pile × (1 + Strong Grip). */
export function gripStrength(l: Limb, gripBonus: number, g: GrabTuning = GRAB): number {
  const base = l.kind === 'vine' ? g.Strength.vine : l.kind === 'branch' ? g.Strength.branch : 0;
  const thick = Math.pow(Math.max(l.baseRadius, 1e-6) / l.t.StartRadius, g.ThicknessExponent);
  return base * thick * Math.max(l.group?.size ?? 1, 1) * (1 + Math.max(gripBonus, 0));
}

/** A creature's weight: its kind's (a boss BossWeightScale ×), else DefaultWeight. */
export function creatureWeight(definitionId: string, g: GrabTuning = GRAB): number {
  const w = g.Weights[definitionId];
  if (w !== undefined) return w;
  if (definitionId.endsWith('_boss')) {
    const kind = g.Weights[definitionId.slice(0, -'_boss'.length)];
    if (kind !== undefined) return kind * g.BossWeightScale;
  }
  return g.DefaultWeight;
}

/** Strength needed to lift it: weight × max(MinLevelRatio, its level ÷ your level). */
export function neededStrength(weight: number, level: number, yourLevel: number, g: GrabTuning = GRAB): number {
  return weight * Math.max(g.MinLevelRatio, Math.max(level, 1) / Math.max(yourLevel, 1));
}

function itemByIndex(world: LimbWorld, index: number | null): SurfaceItem | null {
  if (index === null) return null;
  return world.surfaceItems.find((s) => s.interactable.index === index) ?? null;
}

function needFor(world: LimbWorld, it: Interactable): number {
  return neededStrength(creatureWeight(it.id), it.getLevel(), world.treeLevel?.() ?? 1);
}

function strengthOf(world: LimbWorld, l: Limb): number {
  return gripStrength(l, world.network.mods.gripStrength);
}

function heldByAnother(world: LimbWorld, l: Limb, index: number): boolean {
  return world.network.limbs.some((o) => o !== l && (o.carrying === index || o.surfaceWrap === index));
}

/** Nearest living creature body in reach of the tip (to its surface). */
function grabTarget(l: Limb, world: LimbWorld): SurfaceItem | null {
  const tip = l.tip();
  const reach = reachOf(l) + GRAB.ExtraReach;
  let best: SurfaceItem | null = null;
  let bestGap = Infinity;
  const p = new THREE.Vector3();
  for (const s of world.surfaceItems) {
    const it = s.interactable;
    if (!s.body || !alive(it) || heldByAnother(world, l, it.index)) continue;
    const gap = p.set(...it.focusPoint()).distanceTo(tip) - it.selectRadius;
    if (gap <= reach && gap < bestGap) {
      bestGap = gap;
      best = s;
    }
  }
  return best;
}

/** The control HUD's Grab / Drop / Choke buttons for this limb. */
export function grabActions(l: Limb, world: LimbWorld): LimbActionView[] {
  if (!canGrab(l)) return [];
  const held = itemByIndex(world, l.carrying);
  if (held) {
    const it = held.interactable;
    const energy = world.tree().resources.get('NatureEnergy');
    const out: LimbActionView[] = [{ id: 'creature_drop', label: `Drop ${name(it)}`, detail: `Struggle ${Math.round(l.struggle * 100)}% · it falls where it is`, icon: 'Animal', enabled: true }];
    if (l.choking) out.push({ id: 'choke_stop', label: 'Stop choking', detail: `${name(it)} ${fmt(it.getHealth())}/${fmt(it.maxHealth())} HP`, icon: 'Close', enabled: true });
    else {
      const dps = (GRAB.ChokeDamagePerSecond * strengthOf(world, l)) / GRAB.ChokeStrengthRef;
      const low = energy < GRAB.ChokeEnergyPerSecond * GRAB.ChokeHitSeconds;
      out.push({ id: 'choke', label: `Choke ${name(it)}`, detail: low ? `Needs Nature Energy (${GRAB.ChokeEnergyPerSecond}/s)` : `${fmt(dps)} damage/s · ${GRAB.ChokeEnergyPerSecond} Energy/s`, icon: 'Influence', enabled: !low });
    }
    return out;
  }
  const t = grabTarget(l, world);
  if (!t) return [];
  const it = t.interactable;
  const need = needFor(world, it);
  const have = strengthOf(world, l);
  const lv = it.getLevel();
  const why = l.withered ? 'Withered - pull it back to heal' : it.guard?.() ? 'Your friend - it will not grab it' : have + 1e-9 < need ? `Too heavy: needs ${fmt(need)} grip, you have ${fmt(have)}` : '';
  return [{ id: 'creature_grab', label: `Grab ${name(it)}${lv > 0 ? ` L${lv}` : ''}`, detail: why || `Grip ${fmt(have)} / needs ${fmt(need)} · lift and carry it`, icon: 'Animal', enabled: !why }];
}

export function runGrabAction(l: Limb, id: GrabActionId, world: LimbWorld): LimbActionResult {
  switch (id) {
    case 'creature_grab': {
      const v = grabActions(l, world).find((a) => a.id === 'creature_grab');
      const t = grabTarget(l, world);
      if (!v || !t) return { ok: false, message: 'Nothing to grab in reach' };
      if (!v.enabled) return { ok: false, message: v.detail };
      const it = t.interactable;
      l.carrying = it.index;
      l.struggle = 0;
      l.choking = false;
      l.chokeTimer = GRAB.ChokeHitSeconds;
      l.autoRetract = false;
      // Hang its body centre HangBelow under the tip: keep where its root sits relative to that centre.
      l.carryOffset.copy(t.root.position).sub(new THREE.Vector3(...it.focusPoint())).y -= GRAB.HangBelow;
      paralysis.stun(it, GRAB.ChokeHitSeconds * 2);
      t.body!.setCarried(hangPoint(l));
      return { ok: true, message: `${l.name} grabs the ${name(it)} · steer to carry it` };
    }
    case 'creature_drop': {
      const it = itemByIndex(world, l.carrying)?.interactable;
      letGo(l, world);
      return { ok: true, message: it ? `${l.name} drops the ${name(it)}` : `${l.name} lets go` };
    }
    case 'choke':
      if (l.carrying === null) return { ok: false, message: 'Not holding anything' };
      l.choking = true;
      l.chokeTimer = GRAB.ChokeHitSeconds;
      return { ok: true, message: `${l.name} squeezes tight` };
    case 'choke_stop':
      l.choking = false;
      return { ok: true, message: `${l.name} loosens its grip` };
  }
}

function hangPoint(l: Limb): THREE.Vector3 {
  return l.tip().clone().add(l.carryOffset);
}

/** Drops whatever `l` carries (it falls where it is). */
export function letGo(l: Limb, world: LimbWorld): void {
  const s = itemByIndex(world, l.carrying);
  s?.body?.setCarried(null);
  l.carrying = null;
  l.choking = false;
  l.struggle = 0;
}

/** Per frame (world time): carried bodies follow their tips, struggle, and get choked. */
export function tickGrab(world: LimbWorld, dt: number): void {
  const res = world.tree().resources;
  for (const l of world.network.limbs) {
    if (l.carrying === null) continue;
    const s = itemByIndex(world, l.carrying);
    const it = s?.interactable;
    if (!s || !it || !alive(it) || l.withered || l.sealed || !canGrab(l)) {
      letGo(l, world);
      continue;
    }
    s.body?.setCarried(hangPoint(l));
    paralysis.stun(it, GRAB.ChokeHitSeconds * 2); // held: it cannot run or fight
    if (dt <= 0) continue;
    const have = Math.max(strengthOf(world, l), 1e-6);
    l.struggle += GRAB.StrugglePerSecond * (needFor(world, it) / have) * dt;
    if (l.struggle >= 1) {
      letGo(l, world);
      world.message(`The ${name(it)} struggles free of ${l.name}`);
      continue;
    }
    if (!l.choking) continue;
    const cost = GRAB.ChokeEnergyPerSecond * dt;
    if (cost > 0 && !res.spend([{ Resource: 'NatureEnergy', Amount: cost }])) {
      l.choking = false;
      world.message(`${l.name} has no Nature Energy left to choke`);
      continue;
    }
    l.chokeTimer -= dt;
    while (l.chokeTimer <= 0 && l.carrying !== null) {
      l.chokeTimer += GRAB.ChokeHitSeconds;
      const tip = l.tip();
      const dmg = ((GRAB.ChokeDamagePerSecond * have) / GRAB.ChokeStrengthRef) * GRAB.ChokeHitSeconds;
      const hit = strikeCreature(it, dmg, { ...world.tree(), trunk: [tip.x, tip.y, tip.z] }, `${l.name} chokes`);
      if (hit.killed) {
        letGo(l, world);
        world.message(hit.message);
      }
    }
  }
}
