// Turning a limb tip and moving it through the world: turn-rate limits, collision with obstacle
// spheres (sliding around them instead of stopping dead) and the bounds of the space it lives in
// (roots stay underground inside the clearing; branches stay above the ground).
import * as THREE from 'three';
import type { LimbKindTuning } from '../../data/growthTypes';

export interface SteerInput {
  forward: number; // -1 (retract) .. 1 (grow)
  turn: number; // -1 left .. 1 right
  vertical: number; // -1 down .. 1 up
  /** Where the player looks (yaw / pitch, degrees): while growing, the tip turns toward it instead. */
  aim?: { yaw: number; pitch: number };
  /** Grow straight at this point, never past it (a combined limb following the one you steer, pileFollow.ts). */
  toward?: THREE.Vector3;
  /** Growth speed × this (default 1). */
  speedScale?: number;
  /** Pulling back stops at this length (m) at the least (the limb you steer keeps a stub; a pile member its join point). */
  floor?: number;
}

export const NO_STEER: SteerInput = { forward: 0, turn: 0, vertical: 0 };

export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
  label: string; // "rock", used in "Blocked by a rock"
}

export interface BoundsResult {
  /** Adjusted point (inside the space). */
  point: THREE.Vector3;
  /** Outward normal of the bound that was hit, or null when the point was already inside. */
  normal: THREE.Vector3 | null;
  /** Why the bound exists ("Roots stay underground"). */
  reason: string;
}

export interface GrowthSpace {
  /** Obstacle spheres that may overlap a sphere at p with the given radius. */
  obstacles(p: THREE.Vector3, radius: number, out: Sphere[]): Sphere[];
  clamp(p: THREE.Vector3): BoundsResult;
}

const DEG = Math.PI / 180;
const MIN_SLIDE = 0.25; // a head-on hit (less sideways motion than this) blocks instead of sliding

/** Unreal-style yaw/pitch (degrees) -> unit direction in three space. */
export function headingDirection(yawDeg: number, pitchDeg: number, out = new THREE.Vector3()): THREE.Vector3 {
  const y = yawDeg * DEG;
  const p = pitchDeg * DEG;
  return out.set(Math.cos(p) * Math.cos(y), Math.sin(p), Math.cos(p) * Math.sin(y));
}

export function headingFromDirection(d: THREE.Vector3): [number, number] {
  const len = d.length() || 1;
  return [Math.atan2(d.z, d.x) / DEG, Math.asin(Math.min(Math.max(d.y / len, -1), 1)) / DEG];
}

/** Applies joystick turn / vertical input with the kind's turn-rate limits. */
export function steerHeading(yaw: number, pitch: number, input: SteerInput, dt: number, t: LimbKindTuning): [number, number] {
  const clamp1 = (v: number) => Math.min(Math.max(v, -1), 1);
  let ny = yaw + clamp1(input.turn) * t.TurnRateDeg * dt;
  if (ny > 180) ny -= 360;
  if (ny < -180) ny += 360;
  const np = Math.min(Math.max(pitch + clamp1(input.vertical) * t.PitchRateDeg * dt, -t.MaxPitchDeg), t.MaxPitchDeg);
  return [ny, np];
}

/** Turns the heading toward (aimYaw, aimPitch) at the kind's turn-rate limits. */
export function steerToward(yaw: number, pitch: number, aimYaw: number, aimPitch: number, dt: number, t: LimbKindTuning): [number, number] {
  let dy = aimYaw - yaw;
  dy -= Math.round(dy / 360) * 360; // shortest way round
  const maxYaw = t.TurnRateDeg * dt;
  let ny = yaw + Math.min(Math.max(dy, -maxYaw), maxYaw);
  if (ny > 180) ny -= 360;
  if (ny <= -180) ny += 360;
  const target = Math.min(Math.max(aimPitch, -t.MaxPitchDeg), t.MaxPitchDeg);
  const maxPitch = t.PitchRateDeg * dt;
  const np = pitch + Math.min(Math.max(target - pitch, -maxPitch), maxPitch);
  return [ny, np];
}

export interface MoveResult {
  point: THREE.Vector3; // where the tip ends up
  dir: THREE.Vector3; // direction actually travelled (unit)
  slid: boolean; // deflected around an obstacle / along a bound
  blocked: string | null; // reason when it could not move at all
}

const scratch: Sphere[] = [];

/** First obstacle the sphere (p, radius) overlaps that we are moving into (or any, if from is null). */
function hitObstacle(space: GrowthSpace, p: THREE.Vector3, radius: number): Sphere | null {
  scratch.length = 0;
  for (const s of space.obstacles(p, radius, scratch)) {
    const dx = p.x - s.x;
    const dy = p.y - s.y;
    const dz = p.z - s.z;
    if (dx * dx + dy * dy + dz * dz < (s.r + radius) * (s.r + radius)) return s;
  }
  return null;
}

/**
 * Moves a tip of the given radius from `from` along unit `dir` by `dist`. Obstacles deflect the
 * motion along their surface; a head-on hit blocks. A tip already inside an obstacle (restored
 * save) may always move outward.
 */
export function resolveMove(from: THREE.Vector3, dir: THREE.Vector3, dist: number, radius: number, space: GrowthSpace): MoveResult {
  const d = dir.clone().normalize();
  let slid = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = from.clone().addScaledVector(d, dist);
    const hit = hitObstacle(space, candidate, radius);
    if (hit) {
      const n = new THREE.Vector3(from.x - hit.x, from.y - hit.y, from.z - hit.z);
      const centreDist = n.length();
      if (centreDist < 1e-6) n.copy(d).negate();
      else n.divideScalar(centreDist);
      const into = d.dot(n);
      const insideAlready = centreDist < hit.r + radius;
      if (insideAlready && into >= 0) {
        // Escaping an overlap: allowed.
      } else {
        if (into < 0) d.addScaledVector(n, -into);
        if (d.length() < MIN_SLIDE) return { point: from.clone(), dir: dir.clone(), slid: false, blocked: `Blocked by ${article(hit.label)}` };
        d.normalize();
        slid = true;
        continue;
      }
    }
    const b = space.clamp(candidate);
    if (b.normal) {
      const into = d.dot(b.normal);
      if (into > 0) {
        d.addScaledVector(b.normal, -into);
        if (d.length() < MIN_SLIDE) return { point: from.clone(), dir: dir.clone(), slid: false, blocked: b.reason };
        d.normalize();
        slid = true;
        const again = from.clone().addScaledVector(d, dist);
        const b2 = space.clamp(again);
        if (hitObstacle(space, b2.point, radius)) continue;
        return { point: b2.point, dir: d, slid, blocked: null };
      }
      return { point: b.point, dir: d, slid, blocked: null };
    }
    return { point: candidate, dir: d, slid, blocked: null };
  }
  return { point: from.clone(), dir: dir.clone(), slid: false, blocked: 'Blocked' };
}

function article(label: string): string {
  return /^[aeiou]/i.test(label) ? `an ${label}` : `a ${label}`;
}

/** Space above the ground for branches: stays over the terrain, under a ceiling, out of props. */
export function createSurfaceSpace(ground: (x: number, z: number) => number, clearance: number, ceiling: number, spheres: () => Sphere[]): GrowthSpace {
  return {
    obstacles(p, radius, out) {
      for (const s of spheres()) {
        const reach = s.r + radius + 0.5;
        if (Math.abs(p.x - s.x) < reach && Math.abs(p.z - s.z) < reach) out.push(s);
      }
      return out;
    },
    clamp(p) {
      const g = ground(p.x, p.z);
      if (p.y < g + clearance) return { point: new THREE.Vector3(p.x, g + clearance, p.z), normal: new THREE.Vector3(0, -1, 0), reason: 'Branches stay above the ground' };
      if (p.y > g + ceiling) return { point: new THREE.Vector3(p.x, g + ceiling, p.z), normal: new THREE.Vector3(0, 1, 0), reason: 'Too high for a young branch' };
      return { point: p, normal: null, reason: '' };
    },
  };
}
