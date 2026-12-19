// MeshArrays (from the WebAssembly core) -> three.js meshes.
import * as THREE from 'three';
import type { MeshArrays } from '../wasm/coreBridge';
import { SLOT } from '../wasm/coreBridge';
import { createMaterial, sharedMaterial, type MaterialKind, type TreeMaterial } from './materials';
import { markPondEdges } from './waterLook';
import { FoliageWind, GroundCoverLook } from '../config/webTuning';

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

/** Static scenery: shared materials. The core's low plants (grass, ferns, bushes) get the stylised foliage look
 *  like the open-world ground cover (stylised look step 4): see stylisedStatic. */
export function staticMesh(m: MeshArrays, kind: MaterialKind): THREE.Mesh {
  if (kind === 'foliage') return new THREE.Mesh(stylisedStatic(toGeometry(m, true)), staticFoliage());
  return new THREE.Mesh(waterEdges(toGeometry(m, false), kind), sharedMaterial(kind));
}

let staticFoliageMat: THREE.Material | null = null;
function staticFoliage(): THREE.Material {
  staticFoliageMat ??= createMaterial('foliage', false, true, FoliageWind.groundCoverScale, true).material;
  return staticFoliageMat;
}

/** Leaf everywhere, each vertex's sphere centre GroundCoverLook.domeDepthM straight below it (world-space
 *  chunk meshes have no per-plant origin, so the normals simply lean up: top-lit), colours × colourScale. */
function stylisedStatic(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const n = pos.count;
  g.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  const clump = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    clump[i * 3] = pos.getX(i);
    clump[i * 3 + 1] = pos.getY(i) - GroundCoverLook.domeDepthM;
    clump[i * 3 + 2] = pos.getZ(i);
  }
  g.setAttribute('clump', new THREE.BufferAttribute(clump, 3));
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  const scaled = new Float32Array(col.array as Float32Array);
  for (let i = 0; i < scaled.length; i++) scaled[i] *= GroundCoverLook.colourScale;
  g.setAttribute('color', new THREE.BufferAttribute(scaled, 3));
  return g;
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
