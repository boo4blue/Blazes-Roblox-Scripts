// Keeps the possession follow camera out of tree crowns (visual queue 13): the scenery trees' crowns as spheres,
// and the farthest point on the line from the creature's look point out to the wanted camera spot that is outside
// all of them. Crowns that already hold the look point are ignored (the creature is in the canopy itself, so
// pulling in would not help). Numbers in webTuning.ts (CanopyCamera).
import * as THREE from 'three';
import { CanopyCamera } from '../config/webTuning';

export interface Crown {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** A tree's crown sphere, or null for dead trees (kind 2). kind: 0 conifer, 1 broadleaf. */
export function crownOf(tree: { x: number; y: number; z: number; height: number; kind: number }, c = CanopyCamera): Crown | null {
  const shape = tree.kind === 0 ? c.conifer : tree.kind === 1 ? c.broadleaf : null;
  if (!shape) return null;
  return { x: tree.x, y: tree.y + tree.height * shape.centre, z: tree.z, r: tree.height * shape.radius };
}

const inside = (cr: Crown, x: number, y: number, z: number, margin: number) => {
  const dx = x - cr.x;
  const dy = y - cr.y;
  const dz = z - cr.z;
  const r = cr.r + margin;
  return dx * dx + dy * dy + dz * dz < r * r;
};

/** Moves pos toward pivot until the line pivot → pos is clear of every crown (with margin); true if it moved. */
export function pullOutOfCrowns(pivot: THREE.Vector3, pos: THREE.Vector3, crowns: Crown[], c = CanopyCamera): boolean {
  const live = crowns.filter((cr) => !inside(cr, pivot.x, pivot.y, pivot.z, c.margin));
  if (!live.length) return false;
  const len = pivot.distanceTo(pos);
  if (len <= c.minDistance) return false;
  let free = len;
  for (let i = 1; i <= c.steps; i++) {
    const f = i / c.steps;
    const x = pivot.x + (pos.x - pivot.x) * f;
    const y = pivot.y + (pos.y - pivot.y) * f;
    const z = pivot.z + (pos.z - pivot.z) * f;
    if (live.some((cr) => inside(cr, x, y, z, c.margin))) {
      free = (len * (i - 1)) / c.steps;
      break;
    }
  }
  if (free >= len) return false;
  const keep = Math.max(free, c.minDistance);
  pos.lerpVectors(pivot, pos, keep / len);
  return true;
}
