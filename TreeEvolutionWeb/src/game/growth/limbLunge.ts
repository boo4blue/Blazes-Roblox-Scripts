// Action motion (user 2026-12-06): when a limb acts on a real thing, the tip first shoots at it. The target of the
// action is found (lungeTarget), the tip snaps toward it and grows Lunge.SpeedFactor times faster through the normal
// LimbNetwork.step (same energy per metre, obstacles and bounds) until it stabs into it (Impale, Strike, Break) or
// touches it (Wrap, Grab, Absorb, Connect), growth is blocked, or MaxSeconds pass; then the action runs. The limb keeps
// the length it grew, so the player pulls it back or goes on from there. A limb holding something (Wrap) does not
// move: its action runs where it is. Numbers: growthTuning.json Lunge.
import * as THREE from 'three';
import type { LungeTuning } from '../../data/growthTypes';
import type { BuriedObject } from '../../world/underground/undergroundField';
import { headingFromDirection } from './growthSteering';
import type { Limb } from './limb';
import { reachOf, type LimbWorld } from './limbActions';
import type { GrowthContext, LimbNetwork } from './limbNetwork';

const STAB = new Set(['impale', 'surface_impale', 'strike', 'break', 'surface_break']);
const SOIL_CREATURE = new Set(['impale', 'wrap']);
const SURFACE_CREATURE = new Set(['surface_impale', 'surface_wrap', 'strike']);
const BURIED = new Set(['absorb', 'connect', 'break', 'source_absorb', 'source_connect']);
const SURFACE_THING = new Set(['surface_absorb', 'surface_absorb_nutrients', 'surface_extract', 'surface_extract_minerals', 'surface_break', 'surface_connect']);
const SOIL_CREATURE_RADIUS = 0.07;

/** Actions that move the tip to their thing first. */
export function isLungeAction(id: string): boolean {
  return STAB.has(id) || SOIL_CREATURE.has(id) || SURFACE_CREATURE.has(id) || BURIED.has(id) || SURFACE_THING.has(id) || id === 'grab';
}

export interface LungeTarget {
  point: THREE.Vector3;
  /** The tip stops this close to `point`. */
  stopAt: number;
}

function nearestPoint(o: BuriedObject, tip: THREE.Vector3): THREE.Vector3 {
  if (!o.path) return o.pos;
  return o.path.reduce((b, q) => (q.distanceToSquared(tip) < b.distanceToSquared(tip) ? q : b), o.path[0]);
}

/** Where the action's thing is, or null (nothing to move to: the action just runs). */
export function lungeTarget(limb: Limb, id: string, world: LimbWorld, t: LungeTuning): LungeTarget | null {
  if (limb.wrapping !== null || limb.surfaceWrap !== null) return null; // the tip is held on its prey: no motion
  const tip = limb.tip();
  const range = reachOf(limb) + t.ExtraRange + (id === 'strike' ? world.growth.BranchTypes.Thorn.StrikeRange : 0);
  const stab = STAB.has(id);
  const fit = (radius: number) => (stab ? radius * (1 - t.StabInto) : radius + t.TouchGap);
  if (SOIL_CREATURE.has(id) && limb.kind === 'root') {
    const c = world.soil.list.filter((x) => x.alive && x.pos.distanceTo(tip) <= range).sort((a, b) => a.pos.distanceTo(tip) - b.pos.distanceTo(tip))[0];
    return c ? { point: c.pos.clone(), stopAt: fit(SOIL_CREATURE_RADIUS) } : null;
  }
  const surface = (creatures: boolean) => {
    let best: { p: THREE.Vector3; r: number; d: number } | null = null;
    for (const s of world.surfaceItems) {
      const it = s.interactable;
      if (!it.isAvailable() || it.isCreatureForm() !== creatures) continue;
      const p = new THREE.Vector3(...it.focusPoint());
      const d = p.distanceTo(tip) - it.selectRadius;
      if (d <= range && (!best || d < best.d)) best = { p, r: Math.min(it.selectRadius, t.SurfaceBodyMax) * t.SurfaceBodyFit, d };
    }
    return best ? { point: best.p, stopAt: fit(best.r) } : null;
  };
  if (SURFACE_CREATURE.has(id)) return surface(true);
  if (SURFACE_THING.has(id)) return surface(false);
  if (BURIED.has(id) || (id === 'grab' && limb.kind === 'root')) {
    const linked = id.startsWith('source_');
    const hit = world.field.nearest(tip, range, (o) => !o.gone && (linked ? !!o.link : !o.link) && (id !== 'break' || o.kind === 'rock'));
    if (hit) return { point: nearestPoint(hit.obj, tip).clone(), stopAt: fit(hit.obj.radius) };
    if (id !== 'grab') return null;
  }
  if (id === 'grab') return surface(false);
  return null;
}

interface LungeJob {
  limb: Limb;
  target: LungeTarget;
  elapsed: number;
  run: () => void;
}

export class LimbLunge {
  job: LungeJob | null = null;

  constructor(private t: LungeTuning) {}

  get active(): boolean {
    return this.job !== null;
  }

  /** Starts the motion, or runs the action at once when the tip is already there. */
  start(limb: Limb, target: LungeTarget | null, run: () => void): void {
    this.finish(); // an older lunge lands first
    if (!target || limb.sealed || limb.withered || limb.tip().distanceTo(target.point) <= target.stopAt) {
      run();
      return;
    }
    this.job = { limb, target, elapsed: 0, run };
  }

  /** The limb this lunge moves (the caller does not steer it while active). */
  get limb(): Limb | null {
    return this.job?.limb ?? null;
  }

  /** One world step: fast growth straight at the target; the action runs on arrival. */
  step(dt: number, network: LimbNetwork, ctx: GrowthContext): void {
    const j = this.job;
    if (!j) return;
    if (!network.limbs.includes(j.limb)) {
      this.job = null;
      return;
    }
    j.elapsed += dt;
    const steps = Math.max(1, Math.round(this.t.SpeedFactor));
    for (let k = 0; k < steps; k++) {
      const tip = j.limb.tip();
      const d = tip.distanceTo(j.target.point);
      if (d <= j.target.stopAt) return this.finish();
      const [yaw, pitch] = headingFromDirection(new THREE.Vector3().subVectors(j.target.point, tip));
      j.limb.yaw = yaw;
      j.limb.pitch = Math.min(Math.max(pitch, -j.limb.t.MaxPitchDeg), j.limb.t.MaxPitchDeg);
      const before = j.limb.length;
      network.step(j.limb, { forward: 1, turn: 0, vertical: 0 }, dt, ctx);
      if (j.limb.length <= before + 1e-6) return this.finish(); // blocked (a rock, energy, max length)
    }
    if (j.elapsed >= this.t.MaxSeconds) this.finish();
  }

  /** Ends the motion and runs the action (also when cut short). */
  finish(): void {
    const j = this.job;
    this.job = null;
    j?.run();
  }
}
