// Tap-to-act while controlling a root or branch: what was tapped (a buried object or soil creature
// when the camera is underground, a surface prop or creature above it) and what this limb could do
// with it once its tip is close enough. Each plan carries its own distance rule and reach, the same
// rules the in-reach action buttons use (limbActions.ts / branchTypes.ts), so "grow until in reach,
// then run the action" ends exactly where the normal button would appear.
import * as THREE from 'three';
import type { AutoGrowTuning } from '../../data/growthTypes';
import type { IconName } from '../../data/types';
import type { BuriedObject } from '../../world/underground/undergroundField';
import type { SoilCreature } from '../../world/underground/soilCreatures';
import type { Interactable } from '../interactable';
import type { BranchWorld } from './branchTypes';
import type { Limb } from './limb';
import { rootSurfaceReach, rootSurfaceTapIds } from './rootSurfaceActions';
import { ABSORBABLE, CONNECTABLE, GRABBABLE_BURIED, GRABBABLE_SURFACE, isHeldByAny, reachOf, type LimbActionId } from './limbActions';

export type TapTarget =
  | { kind: 'buried'; obj: BuriedObject }
  | { kind: 'soil'; creature: SoilCreature }
  | { kind: 'surface'; it: Interactable; pos: THREE.Vector3; creature: boolean };

export interface TapPlan {
  /** A limb action id, or "skill:<id>" (skills are added by the caller). */
  id: LimbActionId | `skill:${string}`;
  label: string;
  /** Cost or why it cannot run. */
  detail: string;
  icon: IconName;
  enabled: boolean;
  /** The plan is in reach when distance(tip) <= reach. */
  reach: number;
  distance(tip: THREE.Vector3): number;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function targetLabel(t: TapTarget): string {
  if (t.kind === 'buried') return cap(t.obj.label);
  if (t.kind === 'soil') return t.creature.label;
  return t.it.definition?.DisplayName ?? 'Something';
}

/** Where to aim the tip. */
export function targetPoint(t: TapTarget): THREE.Vector3 {
  if (t.kind === 'buried') return t.obj.pos;
  if (t.kind === 'soil') return t.creature.pos;
  return t.creature ? t.pos : new THREE.Vector3(...t.it.focusPoint());
}

/** Still there to act on. */
export function targetAlive(t: TapTarget): boolean {
  if (t.kind === 'buried') return !t.obj.gone;
  if (t.kind === 'soil') return t.creature.alive;
  return t.it.isAvailable() && (!t.creature || t.it.isCreatureForm());
}

export function sameTarget(a: TapTarget, b: TapTarget): boolean {
  if (a.kind === 'buried' && b.kind === 'buried') return a.obj === b.obj;
  if (a.kind === 'soil' && b.kind === 'soil') return a.creature === b.creature;
  if (a.kind === 'surface' && b.kind === 'surface') return a.it === b.it;
  return false;
}

/** Distance along the ray to the sphere (c, r), or null when it misses. */
function raySphere(ray: THREE.Ray, c: THREE.Vector3, r: number): number | null {
  const oc = new THREE.Vector3().subVectors(c, ray.origin);
  const t = oc.dot(ray.direction);
  if (t < 0) return null;
  const d2 = oc.lengthSq() - t * t;
  return d2 <= r * r ? t : null;
}

/**
 * The object under a tap. `underground`: the camera is below the surface (only buried things and soil
 * creatures can be seen); otherwise only surface props and creatures.
 */
export function pickTapTarget(ray: THREE.Ray, underground: boolean, world: BranchWorld, t: AutoGrowTuning): TapTarget | null {
  let best: TapTarget | null = null;
  let bestT = Infinity;
  const consider = (target: TapTarget, c: THREE.Vector3, radius: number, maxDistance: number) => {
    const hit = raySphere(ray, c, Math.max(t.PickRadiusMin, radius * t.PickRadiusScale));
    if (hit !== null && hit <= maxDistance && hit < bestT) {
      bestT = hit;
      best = target;
    }
  };
  if (underground) {
    for (const o of world.field.objects) if (!o.gone) consider({ kind: 'buried', obj: o }, o.pos, o.radius, t.PickMaxDistance);
    for (const c of world.soil.list) if (c.alive) consider({ kind: 'soil', creature: c }, c.pos, 0.15, t.PickMaxDistance);
    return best;
  }
  const creatures = world.surfaceCreatures();
  for (const c of creatures) consider({ kind: 'surface', it: c.it, pos: c.pos, creature: true }, new THREE.Vector3(...c.it.focusPoint()), c.it.selectRadius, t.SurfacePickMaxDistance);
  for (const s of world.surfaceItems) {
    const it = s.interactable;
    if (!it.isAvailable() || creatures.some((c) => c.it === it)) continue;
    consider({ kind: 'surface', it, pos: s.root.position, creature: false }, new THREE.Vector3(...it.focusPoint()), it.selectRadius, t.SurfacePickMaxDistance);
  }
  return best;
}

/** What this limb could do with the target once in reach (an empty list: nothing). */
export function tapPlans(limb: Limb, target: TapTarget, world: BranchWorld): TapPlan[] {
  const plans: TapPlan[] = [];
  const res = world.tree().resources;
  const energy = res.get('NatureEnergy');
  const dead = limb.withered ? 'Withered - pull it back to heal' : '';
  const ug = world.growth.Underground;
  const sc = world.growth.SoilCreatures;
  if (limb.kind === 'root' && target.kind === 'buried') {
    const o = target.obj;
    const dist = (tip: THREE.Vector3) => world.field.surfaceDistance(o, tip);
    const reach = reachOf(limb);
    if (ABSORBABLE.includes(o.kind) && o.amount > 0.01) {
      const full = res.room(o.resource!) <= 0.01 ? 'Storage full' : '';
      plans.push({ id: 'absorb', label: 'Absorb', detail: dead || full || `${Math.floor(o.amount)} ${o.resource === 'NatureEnergy' ? 'Energy' : o.resource} left`, icon: 'Absorb', enabled: !dead && !full, reach, distance: dist });
    }
    if (CONNECTABLE.includes(o.kind) && o.amount > 0.01) {
      const busy = limb.connection !== null ? 'Already connected - disconnect first' : '';
      plans.push({ id: 'connect', label: 'Connect', detail: dead || busy || 'Drink from it steadily', icon: 'ConnectRoot', enabled: !dead && !busy, reach, distance: dist });
    }
    if (GRABBABLE_BURIED.includes(o.kind)) {
      const why = limb.held ? 'Already holding something' : isHeldByAny(world, 'underground', o.id) ? 'Another root holds it' : '';
      plans.push({ id: 'grab', label: 'Grab', detail: dead || why || 'Then pull back to the trunk', icon: 'Seed', enabled: !dead && !why, reach, distance: dist });
    }
    if (o.kind === 'rock') {
      let why = dead;
      if (!why && !o.cracked) why = 'Too solid - look for a cracked rock';
      else if (!why && limb.baseRadius < ug.BreakMinRadius) why = 'This root is too thin to crack stone';
      else if (!why && energy < ug.BreakEnergy) why = `Needs ${ug.BreakEnergy} Nature Energy`;
      plans.push({ id: 'break', label: 'Break Rock', detail: why || `${ug.BreakEnergy} Energy`, icon: 'Break', enabled: !why, reach: reach + 0.1, distance: dist });
    }
  } else if (limb.kind === 'root' && target.kind === 'soil') {
    const c = target.creature;
    const dist = (tip: THREE.Vector3) => c.pos.distanceTo(tip);
    const reach = reachOf(limb);
    const held = c.wrappedBy !== null ? 'Already wrapped' : '';
    const lackI = energy < sc.ImpaleEnergy ? `Needs ${sc.ImpaleEnergy} Nature Energy` : '';
    plans.push({ id: 'impale', label: 'Impale', detail: dead || held || lackI || `${sc.ImpaleEnergy} Energy`, icon: 'Attack', enabled: !dead && !held && !lackI, reach, distance: dist });
    const busy = limb.wrapping !== null ? 'Already holding a creature' : '';
    const lackW = energy < sc.WrapEnergy ? `Needs ${sc.WrapEnergy} Nature Energy` : '';
    plans.push({ id: 'wrap', label: 'Wrap', detail: dead || held || busy || lackW || `Hold and drain it · ${sc.WrapEnergy} Energy`, icon: 'Influence', enabled: !dead && !held && !busy && !lackW, reach, distance: dist });
  } else if (limb.kind === 'root' && target.kind === 'surface') {
    // Root skills above the ground (rootSurfaceActions.ts); the run picks the nearest thing in reach.
    const it = target.it;
    const focus = new THREE.Vector3(...it.focusPoint());
    const friend = target.creature && it.guard?.() ? 'It is your friend' : '';
    for (const a of rootSurfaceTapIds(world, it, target.creature)) {
      plans.push({ id: a.id, label: a.label, detail: dead || friend || 'Grow the root to it', icon: a.icon as IconName, enabled: !dead && !friend, reach: rootSurfaceReach(limb, world), distance: (tip) => focus.distanceTo(tip) - it.selectRadius });
    }
    if (!target.creature && GRABBABLE_SURFACE.has(it.id)) {
      const why = limb.held ? 'Already holding something' : isHeldByAny(world, 'surface', it.index) ? 'Another limb holds it' : '';
      plans.push({ id: 'grab', label: 'Grab', detail: dead || why || 'Then pull back to the trunk', icon: 'Seed', enabled: !dead && !why, reach: world.growth.BranchTypes.GrabRange + limb.tipRadius(), distance: (tip) => focus.distanceTo(tip) - it.selectRadius });
    }
  } else if (target.kind === 'surface') {
    const it = target.it;
    if (!target.creature && GRABBABLE_SURFACE.has(it.id)) {
      const why = limb.held ? 'Already holding something' : isHeldByAny(world, 'surface', it.index) ? 'Another branch holds it' : '';
      const focus = new THREE.Vector3(...it.focusPoint());
      plans.push({
        id: 'grab',
        label: 'Grab',
        detail: dead || why || 'Then pull back to the trunk',
        icon: 'Seed',
        enabled: !dead && !why,
        reach: world.growth.BranchTypes.GrabRange + limb.tipRadius(),
        distance: (tip) => focus.distanceTo(tip) - it.selectRadius,
      });
    }
    if (target.creature && limb.type === 'thorn') {
      const atk = world.data.findAction('attack');
      const cost = atk?.Cost?.find((c) => c.Resource === 'NatureEnergy')?.Amount ?? 0;
      const friend = it.guard?.() ? 'It is your friend' : '';
      const lack = energy < cost ? `Needs ${cost} Nature Energy` : '';
      const pos = target.pos;
      plans.push({ id: 'strike', label: 'Strike', detail: dead || friend || lack || `Thorns lash it · ${cost} Energy`, icon: 'Attack', enabled: !dead && !friend && !lack, reach: world.growth.BranchTypes.Thorn.StrikeRange, distance: (tip) => pos.distanceTo(tip) });
    }
  }
  return plans;
}
