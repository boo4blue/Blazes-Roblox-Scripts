// MeshArrays (from the WebAssembly core) -> three.js meshes.
import * as THREE from 'three';
import type { MeshArrays } from '../wasm/coreBridge';
import { SLOT } from '../wasm/coreBridge';
import { createMaterial, sharedMaterial, type MaterialKind, type TreeMaterial } from './materials';
import { markPondEdges } from './waterLook';

export function toGeometry(m: MeshArrays, withWind: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3));
  if (withWind) g.setAttribute('wind', new THREE.BufferAttribute(m.windWeight, 1));
  g.setIndex(new THREE.BufferAttribute(m.indices, 1));
  g.computeBoundingSphere();
  return g;
}

export const SLOT_MATERIAL: Record<number, MaterialKind> = {
  [SLOT.surface]: 'surface',
  [SLOT.foliage]: 'foliage',
  [SLOT.emissive]: 'emissive',
  [SLOT.water]: 'water',
  [SLOT.wingLeft]: 'emissive',
  [SLOT.wingRight]: 'emissive',
};

/** Static scenery: shared materials. */
export function staticMesh(m: MeshArrays, kind: MaterialKind): THREE.Mesh {
  return new THREE.Mesh(waterEdges(toGeometry(m, kind === 'foliage'), kind), sharedMaterial(kind));
}

/** Interactive objects: own material instances so highlight / depletion are per object. `stylisedWind`: use
 *  the stylised foliage look (render/foliageShader.ts) with its wind × this. */
export function dynamicMesh(m: MeshArrays, kind: MaterialKind, out: TreeMaterial[], stylisedWind?: number): THREE.Mesh {
  const mat = stylisedWind === undefined ? createMaterial(kind) : createMaterial(kind, false, true, stylisedWind);
  out.push(mat);
  return new THREE.Mesh(waterEdges(toGeometry(m, kind === 'foliage'), kind), mat.material);
}

/** Water meshes from the core (ponds) foam round their rim (render/waterLook.ts). */
function waterEdges(g: THREE.BufferGeometry, kind: MaterialKind): THREE.BufferGeometry {
  if (kind === 'water') markPondEdges(g);
  return g;
}
