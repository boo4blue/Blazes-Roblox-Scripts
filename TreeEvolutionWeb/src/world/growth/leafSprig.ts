// One branch leaf as a small sprig of leaf-picture cards (user, 2026-12-20: every tree in "the new leaf style"),
// replacing the old flat pointed blade. Built once and drawn instanced along every branch by limbDecor.ts, in the
// blade's frame: base at the origin, pointing along +Y. Numbers: BranchLeafCards in webTuning.ts.
import * as THREE from 'three';
import { BranchLeafCards as B, GrowthLook, SaplingFoliage, TreeShape } from '../../config/webTuning';
import { leafCardCrown } from '../terrain/treeShapes';

/** Leaf-card sprig of about `size` metres (uv, colour, leaf, clump, crown, wind for the leaf-picture material). */
export function leafSprigGeometry(size: number, seed = 1): THREE.BufferGeometry {
  if (!(size > 0)) throw new Error(`leaf sprig: size must be > 0 (got ${size})`);
  const c = new THREE.Color(GrowthLook.leafColor);
  const rgb: [number, number, number] = [c.r, c.g, c.b];
  const centre = new THREE.Vector3(0, size * B.lift, 0);
  // Shade as part of a rounded volume behind the leaf, like the old blade did.
  const crown = new THREE.Vector3(0, size * B.lift, -size * SaplingFoliage.branchLeafClumpOffset);
  const metres = TreeShape.leafCardMetres / (size * B.cardScale);
  const g = leafCardCrown(centre, size * B.radiusScale, 1, { trunk: rgb, low: rgb, high: rgb }, B.clusters, 0, seed, metres, crown);
  const pos = g.getAttribute('position');
  const wind = g.getAttribute('wind') as THREE.BufferAttribute;
  const top = size * (B.lift + B.radiusScale);
  for (let i = 0; i < pos.count; i++) wind.setX(i, Math.min(1, Math.max(0, pos.getY(i) / top)));
  g.computeBoundingSphere();
  return g;
}
