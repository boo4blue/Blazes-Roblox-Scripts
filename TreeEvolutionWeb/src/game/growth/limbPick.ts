// Which root / branch / vine a tap in the tree view means (user 2026-12-06: "make it so i can click the sub
// branches and roots"). A limb counts as hit when the tap ray passes within its radius plus a pad that grows
// with distance. The nearest hit wins, except that a live sub-limb hit just behind it (within childWithin)
// wins over a split limb or over its own parent: sub-limbs are thinner and start right where the parent ends.
import * as THREE from 'three';

export interface PickableLimb {
  points: THREE.Vector3[];
  parent: PickableLimb | null;
  sealed: boolean;
  radiusAt(u: number): number;
}

export interface LimbPickTuning {
  pad: number;
  padPerMetre: number;
  maxDistance: number;
  childWithin: number;
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const onRay = new THREE.Vector3();
const onSeg = new THREE.Vector3();

/** Distance along the ray to where it passes `l` (null if it misses). */
export function hitDistance(l: PickableLimb, ray: THREE.Ray, t: LimbPickTuning): number | null {
  const n = l.points.length;
  let best: number | null = null;
  for (let i = 1; i < n; i++) {
    a.copy(l.points[i - 1]);
    b.copy(l.points[i]);
    const d2 = ray.distanceSqToSegment(a, b, onRay, onSeg);
    const along = onRay.distanceTo(ray.origin);
    if (along > t.maxDistance) continue;
    const r = l.radiusAt(i / (n - 1)) + Math.max(t.pad, along * t.padPerMetre);
    if (d2 > r * r) continue;
    if (best === null || along < best) best = along;
  }
  return best;
}

function isAncestor(a: PickableLimb, of: PickableLimb): boolean {
  for (let p = of.parent; p; p = p.parent) if (p === a) return true;
  return false;
}

export function pickLimb<T extends PickableLimb>(limbs: readonly T[], ray: THREE.Ray, t: LimbPickTuning): { limb: T; distance: number } | null {
  const hits: { limb: T; distance: number }[] = [];
  for (const l of limbs) {
    const d = hitDistance(l, ray, t);
    if (d !== null) hits.push({ limb: l, distance: d });
  }
  if (hits.length === 0) return null;
  let best = hits[0];
  for (const h of hits) if (h.distance < best.distance) best = h;
  // A live sub-limb just behind the nearest hit takes the tap from a split limb or from its own parent.
  let pick = best;
  for (const h of hits) {
    if (h === pick || h.limb.sealed || h.distance > best.distance + t.childWithin) continue;
    if (pick.limb.sealed || isAncestor(pick.limb, h.limb)) pick = h;
  }
  return pick;
}
