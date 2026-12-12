// A thin coloured rim around underground things a root can use (user 2026-12-06: the underground was hard to read):
// blue for water, amber for Nutrients, violet for Mana, green for seeds and living roots, pale for a cracked rock.
// Plain rocks get none. Each mesh of the model gets a back-face copy pushed out along its normals (an "inverted
// hull"), in the scene fog, so far things fade with the soil. Shared materials, one per colour.
import * as THREE from 'three';
import { BuriedOutlineLook as L } from '../../config/webTuning';
import type { BuriedObject } from './undergroundField';

const cache = new Map<number, THREE.Material>();

function outlineMaterial(colour: number): THREE.Material {
  let m = cache.get(colour);
  if (m) return m;
  const mat = new THREE.MeshBasicMaterial({ color: colour, side: THREE.BackSide, transparent: true, opacity: L.opacity, depthWrite: false });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed += normalize(normal) * ${L.thickness.toFixed(4)};`);
  };
  m = mat;
  cache.set(colour, m);
  return m;
}

/** The rim colour for a usable thing, or null (plain rock, or nothing to take). */
export function outlineColour(o: BuriedObject): number | null {
  switch (o.kind) {
    case 'water':
    case 'aquifer':
      return L.water;
    case 'mineral':
    case 'bone':
    case 'deadroot':
      return L.nutrients;
    case 'crystal':
      return L.mana;
    case 'seed':
    case 'treeroots':
    case 'plantroots':
      return L.living;
    case 'rock':
      return o.cracked ? L.cracked : null;
    default:
      return null;
  }
}

/** Adds rims to every mesh under `node` (call once, after the model is built). Returns the rim meshes. */
export function addOutline(node: THREE.Object3D, colour: number): THREE.Mesh[] {
  const mat = outlineMaterial(colour);
  const meshes: THREE.Mesh[] = [];
  node.traverse((c) => {
    // Not through see-through water: its rim would show inside the lens.
    if ((c as THREE.Mesh).isMesh && !((c as THREE.Mesh).material as THREE.Material).transparent) meshes.push(c as THREE.Mesh);
  });
  return meshes.map((mesh) => {
    const rim = new THREE.Mesh(mesh.geometry, mat);
    rim.renderOrder = -1;
    mesh.add(rim);
    return rim;
  });
}
