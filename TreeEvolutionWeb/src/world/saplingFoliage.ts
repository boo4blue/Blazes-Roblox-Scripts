// The stylised look on the player's own tree. The WebAssembly core (tree_core.wasm) builds the bark and
// leaf meshes; this augments them in JS for render/foliageShader.ts without touching the core:
// - leaves: the core's separate leaf pieces are grouped into clumps (pieces whose centres share a grid
//   cell), every vertex gets its clump's centre (`clump`, for the spherical normals) and `leaf` = 1, and the
//   colours are graded cool / dark at the canopy bottom and inside to warm / light on top;
// - bark: darker towards the ground (dirt, occlusion), so the trunk sits in the soil.
// Numbers: SaplingFoliage in webTuning.ts.
import * as THREE from 'three';
import { SaplingFoliage as S } from '../config/webTuning';

/** Connected pieces of an indexed mesh: piece id per vertex. */
function pieces(index: ArrayLike<number>, vertices: number): Int32Array {
  const parent = new Int32Array(vertices);
  for (let i = 0; i < vertices; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    parent[find(index[t + 1])] = a;
    parent[find(index[t + 2])] = a;
  }
  const out = new Int32Array(vertices);
  for (let i = 0; i < vertices; i++) out[i] = find(i);
  return out;
}

/** Adds `leaf`, `clump` and the canopy gradient to a leaf geometry built from the core. Returns the clump count. */
export function stylizeLeaves(g: THREE.BufferGeometry): number {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color').clone(); // the core's arrays are shared (add-ons read them)
  g.setAttribute('color', col);
  const n = pos.count;
  const index = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i);
  const piece = pieces(index, n);
  const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
  const height = Math.max(box.max.y - box.min.y, 1e-3);
  const cell = height * S.clumpCell;
  // Piece centres -> cells -> clump centres.
  const sums = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < n; i++) {
    const s = sums.get(piece[i]) ?? [0, 0, 0, 0];
    s[0] += pos.getX(i);
    s[1] += pos.getY(i);
    s[2] += pos.getZ(i);
    s[3]++;
    sums.set(piece[i], s);
  }
  const cellOf = new Map<number, string>();
  const cells = new Map<string, [number, number, number, number]>();
  for (const [id, s] of sums) {
    const x = s[0] / s[3];
    const y = s[1] / s[3];
    const z = s[2] / s[3];
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
    cellOf.set(id, key);
    const c = cells.get(key) ?? [0, 0, 0, 0];
    c[0] += x;
    c[1] += y;
    c[2] += z;
    c[3]++;
    cells.set(key, c);
  }
  const centre = new THREE.Vector3();
  box.getCenter(centre);
  const clump = new Float32Array(n * 3);
  const leaf = new Float32Array(n).fill(1);
  const v = new THREE.Vector3();
  const out = new THREE.Vector3();
  const inward = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const c = cells.get(cellOf.get(piece[i])!)!;
    const cx = c[0] / c[3];
    const cy = c[1] / c[3];
    const cz = c[2] / c[3];
    clump.set([cx, cy, cz], i * 3);
    // Gradient by height, darker on the side facing into the canopy.
    v.fromBufferAttribute(pos, i);
    const t = (v.y - box.min.y) / height;
    out.set(v.x - cx, v.y - cy, v.z - cz);
    inward.set(v.x - centre.x, (v.y - centre.y) * 0.6, v.z - centre.z);
    const facing = out.lengthSq() > 1e-10 && inward.lengthSq() > 1e-10 ? out.normalize().dot(inward.normalize()) * 0.5 + 0.5 : 1;
    const shade = S.innerShade + (1 - S.innerShade) * facing;
    for (let k = 0; k < 3; k++) {
      const grade = S.gradientLow[k] + (S.gradientHigh[k] - S.gradientLow[k]) * t;
      col.setComponent(i, k, Math.min(1, col.getComponent(i, k) * grade * shade));
    }
  }
  col.needsUpdate = true;
  g.setAttribute('clump', new THREE.BufferAttribute(clump, 3));
  g.setAttribute('leaf', new THREE.BufferAttribute(leaf, 1));
  return cells.size;
}

/** Darkens bark towards the ground (y below barkBaseHeight m above the base). */
export function stylizeBark(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const col = g.getAttribute('color').clone();
  g.setAttribute('color', col);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.min(1, Math.max(0, pos.getY(i) / S.barkBaseHeight));
    const shade = S.barkBaseShade + (1 - S.barkBaseShade) * k;
    for (let c = 0; c < 3; c++) col.setComponent(i, c, col.getComponent(i, c) * shade);
  }
  col.needsUpdate = true;
}
