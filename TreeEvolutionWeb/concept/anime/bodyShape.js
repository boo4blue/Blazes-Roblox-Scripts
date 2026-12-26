// Reshapes the shared base body (bind pose: height 1.59, facing +Z) so one base can make many people:
// a male build (flat chest, wider waist, narrower hips) and trousers made from the leg skin itself
// (a copy of the leg triangles, pushed out a little and given a cloth material, skinned to the same bones,
// so they bend with the knees exactly like the legs). Run inside a look's garments(ctx) step.
import * as THREE from 'three';
import { smoothNormals } from './genshinShader.js';

const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
/** 0 outside [a, d], 1 inside [b, c], smooth in between. */
const bump = (y, a, b, c, d) => sstep(a, b, y) * (1 - sstep(c, d, y));

const SHELLS = ['Body_00_SKIN', 'Tops_01_CLOTH', 'Bottoms_01_CLOTH'];

/**
 * s: { chestFlat 0..1, waist (+x fraction at the waist), hips (+x fraction at the hips, negative = narrower),
 *      chest (+x fraction across the chest) }
 */
export function reshapeBody(byMat, s) {
  for (const name of SHELLS) {
    const m = byMat[name]; if (!m) continue;
    const g = m.geometry, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (Math.abs(x) > 0.24) continue; // arms (T-pose) stay as they are
      const torso = 1 - sstep(0.16, 0.24, Math.abs(x));
      // flat chest: the front of the bust is pulled back toward the ribcage
      const zc = 0.055;
      if (z > zc) z = zc + (z - zc) * (1 - (s.chestFlat ?? 0) * bump(y, 1.04, 1.12, 1.24, 1.31) * torso);
      const k = (s.waist ?? 0) * bump(y, 0.93, 1.0, 1.1, 1.18) + (s.hips ?? 0) * bump(y, 0.7, 0.8, 0.9, 0.97) + (s.chest ?? 0) * bump(y, 1.1, 1.18, 1.27, 1.33);
      x *= 1 + k * torso;
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    if (g.attributes.smoothNormal) { g.deleteAttribute('smoothNormal'); smoothNormals(g); }
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
}

/** Normals averaged over vertices that share a position (UV seams split them), so inflating leaves no gap. */
function weldedNormals(g, idx) {
  const p = g.attributes.position, n = g.attributes.normal, key = (i) => `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
  const sum = new Map();
  for (const i of idx) { const k = key(i); const v = sum.get(k) ?? [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); sum.set(k, v); }
  const out = new Map();
  for (const i of idx) { const v = sum.get(key(i)); const l = Math.hypot(v[0], v[1], v[2]) || 1; out.set(i, [v[0] / l, v[1] / l, v[2] / l]); }
  return out;
}

/**
 * A vest over the shirt: the shirt's torso triangles between `bottom` and `top` are copied into a skinned mesh,
 * pushed out by `inflate`, with the sleeves (|x| > `armX`) left off and an open front `gap` wide at the bottom
 * narrowing to `gapTop` at the neck. It follows the shirt's shape and bends with the same bones.
 */
export function vestWear(ctx, material, { top = 1.31, bottom = 0.95, inflate = 0.012, armX = 0.17, gap = 0.05, gapTop = 0.03 } = {}) {
  const shirt = ctx.byMat.Tops_01_CLOTH;
  const src = shirt.geometry, p = src.attributes.position, ix = src.index.array, keep = [];
  for (let k = 0; k < ix.length; k += 3) {
    const a = ix[k], b = ix[k + 1], c = ix[k + 2];
    const cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, cy = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, cz = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    if (cy > top || cy < bottom || Math.abs(cx) > armX) continue;
    const g = gap + (gapTop - gap) * sstep(bottom, top, cy);
    if (cz > 0.03 && Math.abs(cx) < g) continue; // open front
    keep.push(a, b, c);
  }
  const g = src.clone();
  g.setIndex(keep); g.morphAttributes = {}; g.computeVertexNormals();
  const gp = g.attributes.position, wn = weldedNormals(g, new Set(keep));
  for (const [i, [nx, ny, nz]] of wn) gp.setXYZ(i, gp.getX(i) + nx * inflate, gp.getY(i) + ny * inflate, gp.getZ(i) + nz * inflate);
  gp.needsUpdate = true; g.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.bind(shirt.skeleton, shirt.bindMatrix);
  mesh.position.copy(shirt.position); mesh.quaternion.copy(shirt.quaternion); mesh.scale.copy(shirt.scale);
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  shirt.parent.add(mesh);
  return mesh;
}

/**
 * Trousers (or leggings) over the legs: the leg triangles of the body between `bottom` and `top` (m, bind pose)
 * are copied into a new skinned mesh with `material`, pushed out by `inflate` m along their normals.
 * The body triangles under them are kept (hidden by the cloth). Returns the new mesh.
 */
export function legWear(ctx, material, { top = 0.74, bottom = 0.09, inflate = 0.008, flare = 0.004 } = {}) {
  const body = ctx.byMat.Body_00_SKIN;
  const src = body.geometry, p = src.attributes.position, ix = src.index.array, keep = [];
  for (let k = 0; k < ix.length; k += 3) {
    const a = ix[k], b = ix[k + 1], c = ix[k + 2];
    const ys = [p.getY(a), p.getY(b), p.getY(c)], xs = [p.getX(a), p.getX(b), p.getX(c)];
    if (Math.max(...ys) <= top && Math.min(...ys) >= bottom && Math.max(...xs.map(Math.abs)) < 0.25) keep.push(a, b, c);
  }
  const g = src.clone();
  g.setIndex(keep);
  g.morphAttributes = {};
  g.computeVertexNormals();
  const gp = g.attributes.position, wn = weldedNormals(g, new Set(keep));
  for (const [i, [nx, , nz]] of wn) {
    const y = gp.getY(i);
    const out = inflate + flare * (1 - sstep(bottom, top, y)); // a little looser toward the ankle
    gp.setXYZ(i, gp.getX(i) + nx * out, y, gp.getZ(i) + nz * out);
  }
  gp.needsUpdate = true;
  g.computeBoundingSphere();
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.bind(body.skeleton, body.bindMatrix);
  mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale);
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
  body.parent.add(mesh);
  return mesh;
}
