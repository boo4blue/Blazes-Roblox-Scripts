// New Hope City's crowd (Phase D step 3, pure logic): pedestrians walking loops on the sidewalk round their own
// block, each in its own lane (Crowd.Lane m in from the block edge), at its own speed, some clockwise and some
// not. Fewer are out at night (Crowd.NightShare). They do not collide with anyone: they are scenery that moves.
// Fixed seed: the same people in every save. cityCrowdView.ts draws them.
import type { CityTuning } from '../../data/cityTypes';
import { rng, type CityLayout } from './cityLayout';

const SEED = 0x7a11c3; // fixed: the same crowd for everyone

export interface Walker {
  block: number; // index into layout.blocks
  lane: number; // m in from the block edge
  speed: number; // m/s, signed: negative walks the loop the other way
  start: number; // m along the loop at time 0
  clothes: number;
  skin: number;
  phase: number; // step bob phase, 0..1
}

export function buildCrowd(t: CityTuning, l: CityLayout): Walker[] {
  const C = t.Crowd;
  const r = rng(SEED);
  const out: Walker[] = [];
  for (let i = 0; i < C.Count; i++) {
    const block = Math.floor(r() * l.blocks.length);
    const lane = C.Lane[0] + r() * (C.Lane[1] - C.Lane[0]);
    const speed = (C.Speed[0] + r() * (C.Speed[1] - C.Speed[0])) * (r() < C.ClockwiseShare ? -1 : 1);
    out.push({ block, lane, speed, start: r() * 1e4, clothes: Math.floor(r() * C.Clothes.length), skin: Math.floor(r() * C.Skin.length), phase: r() });
  }
  return out;
}

/** How many of the crowd are out: all by day, NightShare of them at full night (night 0..1). */
export function crowdOut(t: CityTuning, night: number): number {
  const n = Math.min(1, Math.max(0, night));
  return Math.round(t.Crowd.Count * (1 - (1 - t.Crowd.NightShare) * n));
}

/** A walker's city-local position and heading (radians, atan2(dz, dx) of where they walk) at `time` seconds. */
export function walkerAt(l: CityLayout, w: Walker, time: number): { x: number; z: number; heading: number } {
  const b = l.blocks[w.block];
  const x0 = b.x0 + w.lane;
  const x1 = b.x1 - w.lane;
  const z0 = b.z0 + w.lane;
  const z1 = b.z1 - w.lane;
  const W = x1 - x0;
  const D = z1 - z0;
  const loop = 2 * (W + D);
  let s = (w.start + w.speed * time) % loop;
  if (s < 0) s += loop;
  const dir = w.speed >= 0 ? 1 : -1;
  // Loop: along +x on the z0 side, +z on the x1 side, -x on the z1 side, -z on the x0 side.
  let x: number;
  let z: number;
  let dx: number;
  let dz: number;
  if (s < W) [x, z, dx, dz] = [x0 + s, z0, 1, 0];
  else if (s < W + D) [x, z, dx, dz] = [x1, z0 + (s - W), 0, 1];
  else if (s < 2 * W + D) [x, z, dx, dz] = [x1 - (s - W - D), z1, -1, 0];
  else [x, z, dx, dz] = [x0, z1 - (s - 2 * W - D), 0, -1];
  return { x, z, heading: Math.atan2(dz * dir, dx * dir) };
}
