// Where roots break through the ground (user 2026-12-06): every place a root's path goes from under the soil to
// above it, or back in. Each crossing gets a dirt mound (world/growth/dirtMounds.ts) sized by the root's thickness
// there, so pulling a root back out of a crossing removes its mound, and a thinner / thicker root changes it.
import * as THREE from 'three';
import type { Limb } from './limb';

export interface RootCrossing {
  limbId: number;
  /** Point on the ground where the path crosses it. */
  point: THREE.Vector3;
  /** Root radius (m) at the crossing. */
  radius: number;
  /** true: coming out of the soil (going up); false: going back in. */
  out: boolean;
}

/**
 * Every ground crossing of every living root. Crossings within keepOut metres (flat) of the trunk centre are left
 * out: a root always starts at the trunk flare, which already shows where it enters the soil.
 */
export function findRootCrossings(limbs: readonly Limb[], ground: (x: number, z: number) => number, trunk: THREE.Vector3, keepOut: number): RootCrossing[] {
  const out: RootCrossing[] = [];
  for (const l of limbs) {
    if (l.kind !== 'root') continue;
    const pts = l.points;
    const n = pts.length;
    if (n < 2) continue;
    const len = l.length;
    let along = 0;
    let prevH = pts[0].y - ground(pts[0].x, pts[0].z);
    for (let i = 1; i < n; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = a.distanceTo(b);
      const h = b.y - ground(b.x, b.z);
      if ((prevH < 0) !== (h < 0) && seg > 1e-9) {
        const f = prevH / (prevH - h); // where the height above ground is 0
        const p = a.clone().lerp(b, f);
        p.y = ground(p.x, p.z);
        if (Math.hypot(p.x - trunk.x, p.z - trunk.z) > keepOut) {
          out.push({ limbId: l.id, point: p, radius: l.radiusAt(len > 0 ? (along + f * seg) / len : 0), out: h >= 0 });
        }
      }
      along += seg;
      prevH = h;
    }
  }
  return out;
}
