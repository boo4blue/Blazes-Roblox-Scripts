// A few shade trees inside the clearing, 6–14 m from the sapling so none stands over it (user, 2026-12-19). Planned
// once from a fixed seed (same spots every load), off the ponds, props, walls and gardens, apart from each other and
// spread round the sapling.
// They come out as Greenwood tree rows (worldDecor.ts TREE_STRIDE), so WorldTrees draws, shades and breaks them like
// any forest tree. Numbers in webTuning.ts (ClearingShadeTrees).
import { ClearingShadeTrees } from '../../config/webTuning';
import type { WorldTreeTuning } from '../../data/worldTypes';
import { hash2 } from './noise2';
import type { Land } from './worldHeight';

/** A spot to keep off: x, z, radius (m). */
export type AvoidSpot = [number, number, number];

const SLOPE_STEP = 1.5; // m, for the ground normal under a tree (as worldDecor.ts)

/** The smaller angle between two bearings (radians, 0 .. π). */
function angleBetween(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

/** The shade trees as TREE_STRIDE rows: x, y (ground - Sink), z, height, yaw, kind (0 conifer, 1 broadleaf), tint,
 *  ground slope dy/dx, dy/dz. Fewer than `count` if the clearing has no room left. */
export function planShadeTrees(t: WorldTreeTuning, land: Land, avoid: AvoidSpot[], c = ClearingShadeTrees): Float32Array {
  const spots: [number, number][] = [];
  const [r0, r1] = c.radius;
  for (let i = 0; i < c.tries && spots.length < c.count; i++) {
    // Area-uniform within the ring.
    const r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * hash2(i, 1, c.seed));
    const a = hash2(i, 2, c.seed) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (avoid.some(([ax, az, ar]) => Math.hypot(x - ax, z - az) < ar + c.keepAway)) continue;
    if (spots.some(([sx, sz]) => Math.hypot(x - sx, z - sz) < c.spacing)) continue;
    if (spots.some(([sx, sz]) => angleBetween(a, Math.atan2(sz, sx)) < (c.minAngle * Math.PI) / 180)) continue;
    spots.push([x, z]);
  }
  const out: number[] = [];
  spots.forEach(([x, z], k) => {
    const kind = k < c.conifers ? 0 : 1;
    const [hMin, hMax] = kind === 0 ? c.height.conifer : c.height.broadleaf;
    const h = hMin + (hMax - hMin) * hash2(k, 3, c.seed);
    const yaw = hash2(k, 4, c.seed) * Math.PI * 2;
    const tint = t.Tint[0] + (t.Tint[1] - t.Tint[0]) * hash2(k, 5, c.seed);
    const gx = (land.height(x + SLOPE_STEP, z) - land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
    const gz = (land.height(x, z + SLOPE_STEP) - land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
    out.push(x, land.height(x, z) - t.Sink, z, h, yaw, kind, tint, gx, gz);
  });
  return new Float32Array(out);
}
