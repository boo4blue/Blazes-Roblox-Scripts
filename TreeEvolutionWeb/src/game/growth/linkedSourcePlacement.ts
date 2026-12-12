// Places the underground sources tied to surface things (linkedSources.ts) into the UndergroundField, once, in a
// fixed order (ponds, plants, trees) so their ids are the same every visit:
//  - an aquifer: a flat lens of water under each pond's floor (reach points spread over the lens);
//  - plant roots: a small tuft under each plant and mushroom;
//  - tree roots: a clump under every map tree inside the root area, spreading out in arms (reach points along them).
import * as THREE from 'three';
import type { LinkedSourceTuning } from '../../data/growthTypes';
import type { UndergroundField } from '../../world/underground/undergroundField';
import type { SurfaceItem } from './limbActions';

export interface PondPlace {
  x: number;
  z: number;
  radius: number;
  name: string;
}

export interface TreePlace {
  x: number;
  z: number;
  height: number;
  kind: number; // 0 conifer, 1 broadleaf, 2 dead
}

/** Arms of a tree's root clump (also drawn by world/underground/sourceModels.ts). */
export const TREE_ROOT_ARMS = 5;
const PLANT_CATEGORIES = new Set(['Plant', 'Mushroom']);
const TREE_NAMES = ['pine', 'oak', 'dead tree'];

export function placeLinkedSources(field: UndergroundField, t: LinkedSourceTuning, ground: (x: number, z: number) => number, ponds: PondPlace[], items: SurfaceItem[], trees: TreePlace[]): void {
  const floor = field.areaFloorY;
  ponds.forEach((p, i) => {
    const r = Math.min(t.AquiferMaxRadius, p.radius * t.AquiferRadiusScale);
    const y = Math.max(floor + t.AquiferThickness, ground(p.x, p.z) - t.AquiferDepth - t.AquiferThickness);
    const path: THREE.Vector3[] = [];
    for (let ring = 0; ring * t.AquiferThickness <= r; ring++) {
      const rr = ring * t.AquiferThickness;
      const n = ring === 0 ? 1 : Math.ceil((2 * Math.PI * rr) / t.AquiferThickness);
      for (let k = 0; k < n; k++) path.push(new THREE.Vector3(p.x + Math.cos((k / n) * Math.PI * 2) * rr, y, p.z + Math.sin((k / n) * Math.PI * 2) * rr));
    }
    field.addLinked('aquifer', new THREE.Vector3(p.x, y, p.z), t.AquiferThickness, `${p.name.toLowerCase()} aquifer`, { type: 'pond', pond: i }, path, r);
  });
  for (const s of items) {
    const it = s.interactable;
    if (!PLANT_CATEGORIES.has(it.definition?.Category ?? '')) continue;
    const pos = s.home;
    const y = ground(pos.x, pos.z) - t.PlantRootDepth - t.PlantRootRadius;
    field.addLinked('plantroots', new THREE.Vector3(pos.x, y, pos.z), t.PlantRootRadius, `${(it.definition?.DisplayName ?? 'plant').toLowerCase()} roots`, { type: 'plant', item: it.index });
  }
  for (const tr of trees) {
    const scale = Math.min(1.6, Math.max(0.6, tr.height / 8));
    const top = Math.max(floor + t.TreeRootRadius + 0.6, ground(tr.x, tr.z) - t.TreeRootDepth);
    const centre = new THREE.Vector3(tr.x, top - t.TreeRootRadius * 0.5, tr.z);
    const path = [centre.clone()];
    const spin = (Math.abs(Math.sin(tr.x * 12.9898 + tr.z * 78.233)) * 43758.5453) % 1;
    for (let a = 0; a < TREE_ROOT_ARMS; a++) {
      const ang = (a / TREE_ROOT_ARMS + spin) * Math.PI * 2;
      for (let k = 1; k <= 3; k++) {
        const d = (k / 3) * t.TreeRootSpread * scale;
        path.push(new THREE.Vector3(tr.x + Math.cos(ang) * d, top - 0.15 * k - (k === 3 ? 0.2 : 0), tr.z + Math.sin(ang) * d));
      }
    }
    field.addLinked('treeroots', centre, t.TreeRootRadius * 0.6 * scale, `${TREE_NAMES[tr.kind] ?? 'tree'} roots`, { type: 'tree', dead: tr.kind === 2 }, path, scale);
  }
}
