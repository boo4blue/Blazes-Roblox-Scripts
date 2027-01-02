// Restyles the base model's own hair (Hair_00_HAIR) in its bind pose, so it keeps the hand-made strands and look:
//  - longer: every strand and its spring-bone chain is stretched below a height (bones and mesh move together),
//  - messier, sharper tips: each strand gets its own length and a small sideways flick, and its tip is pinched,
//  - side-swept bangs: the fringe strands are sheared to one side and the ones on that side hang a little lower,
//  - optional hug (longer.hug): below fromY the hair is drawn in toward the head's vertical axis, so a shortened
//    cut lies against the head instead of sticking out where the strands were cut,
//  - optional still: the hair's spring-bone joints are removed (a short cut doesn't swing, and squeezed chains
//    would otherwise be pushed out of the head's collider and stick out sideways).
// Must run before outlines are built and before the head is scaled (characters.js). Numbers live in tuning.js.
import * as THREE from 'three';

const HAIR_BONE = /^J_Sec_Hair\d+_(\d+)/;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
/** longer.hug: { k (0..1 pull at full depth), depth (m below fromY to reach full pull), cz (head axis z) } */
function hugIn(L, x, y, z) {
  const H = L.hug; if (!H || y >= L.fromY) return [x, z];
  const f = 1 - H.k * smooth((L.fromY - y) / H.depth);
  return [x * f, H.cz + (z - H.cz) * f];
}
function rng(seed) { // small deterministic PRNG (mulberry32) so the "mess" is the same on every load
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Split the hair mesh into its strands (connected pieces of triangles). */
function findStrands(geo, minVerts) {
  const n = geo.attributes.position.count, ix = geo.index.array;
  const par = new Int32Array(n).map((_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let k = 0; k < ix.length; k += 3) { const a = find(ix[k]); par[find(ix[k + 1])] = a; par[find(ix[k + 2])] = a; }
  const map = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!map.has(r)) map.set(r, []); map.get(r).push(i); }
  return [...map.values()].filter((v) => v.length >= minVerts);
}

export function restyleHair(vrm, byMat, cfg) {
  const mesh = byMat.Hair_00_HAIR; if (!mesh) return;
  vrm.scene.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position;
  const L = cfg.longer, M = cfg.messy, B = cfg.bangs;

  // ---- strands: measure each one (height range, root and tip centres) ----
  const strands = findStrands(mesh.geometry, cfg.minStrandVerts).map((v) => {
    let ymin = Infinity, ymax = -Infinity;
    for (const i of v) { const y = pos.getY(i); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    const centre = (lo, hi) => { const c = new THREE.Vector3(); let k = 0; for (const i of v) { const y = pos.getY(i); if (y >= lo && y <= hi) { c.x += pos.getX(i); c.y += y; c.z += pos.getZ(i); k++; } } return c.multiplyScalar(1 / Math.max(k, 1)); };
    return { v, ymin, ymax, root: centre(ymax - 0.02, ymax), tip: centre(ymin, ymin + 0.02) };
  });
  const isBang = (s) => s.ymin > B.minY && s.root.z > B.minZ;
  const isLong = (s) => s.ymin < L.fromY;

  // ---- long strands: the hair is built from layered copies of each strand, so strands whose tips sit together
  //      share one random draw (otherwise the layers would split apart) ----
  const long = strands.filter(isLong);
  const groups = [];
  for (const s of long) {
    const g = groups.find((q) => q.tip.distanceTo(s.tip) < M.pairDist);
    if (g) g.members.push(s); else groups.push({ tip: s.tip.clone(), members: [s] });
  }
  groups.sort((a, b) => Math.atan2(a.tip.x, a.tip.z) - Math.atan2(b.tip.x, b.tip.z));
  const rand = rng(M.seed);
  for (const g of groups) {
    const k = L.stretch * (1 + M.lengthJitter * (rand() * 2 - 1));
    const ang = rand() * Math.PI * 2, flick = M.flick * rand();
    const fx = Math.cos(ang) * flick, fz = Math.sin(ang) * flick * 0.5; // flick less toward/away from the body
    for (const s of g.members) {
      // centre line of this strand, per height slice, for pinching the tip
      const bins = new Map(), bin = (y) => Math.round(y / M.binSize);
      for (const i of s.v) { const b = bin(pos.getY(i)); const c = bins.get(b) ?? { x: 0, z: 0, n: 0 }; c.x += pos.getX(i); c.z += pos.getZ(i); c.n++; bins.set(b, c); }
      for (const i of s.v) {
        let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const t = clamp01(1 - (y - s.ymin) / M.tipLength); // 1 at the tip, 0 above the tip zone
        if (t > 0) {
          const c = bins.get(bin(y)), cx = c.x / c.n, cz = c.z / c.n, pinch = 1 - M.taper * t * t;
          x = cx + (x - cx) * pinch + fx * t * t; z = cz + (z - cz) * pinch + fz * t * t;
        }
        if (y < L.fromY) y = L.fromY - (L.fromY - y) * k;
        [x, z] = hugIn(L, x, y, z);
        pos.setXYZ(i, x, y, z);
      }
    }
  }

  // ---- bangs: shear sideways (more toward the tip), the ones on the swept side hang lower ----
  const bangMove = (x, y, z, ymax, ymin, rootX) => {
    const u = clamp01((ymax - y) / Math.max(ymax - ymin, 1e-3));
    const side = smooth((rootX * B.dir + B.sideWidth) / (2 * B.sideWidth)); // 0 on the far side, 1 on the swept side
    return [x + B.sweep * B.dir * Math.pow(u, B.curve), y - B.extraLength * side * u, z + B.forward * u];
  };
  for (const s of strands.filter(isBang)) {
    for (const i of s.v) { const [x, y, z] = bangMove(pos.getX(i), pos.getY(i), pos.getZ(i), s.ymax, s.ymin, s.root.x); pos.setXYZ(i, x, y, z); }
  }
  pos.needsUpdate = true;
  mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();

  // ---- the spring-bone chains move the same way, so the mesh stays on its bones and the physics fits ----
  const bones = [];
  vrm.scene.traverse((o) => { if (o.isBone && HAIR_BONE.test(o.name)) bones.push(o); });
  const depth = (o) => { let d = 0; while (o.parent) { d++; o = o.parent; } return d; };
  bones.sort((a, b) => depth(a) - depth(b));
  const chainRoot = {};
  for (const b of bones) { const id = HAIR_BONE.exec(b.name)[1]; if (!chainRoot[id]) chainRoot[id] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld); }
  const oldW = new Map(bones.map((b) => [b, b.matrixWorld.clone()]));
  const p = new THREE.Vector3();
  for (const b of bones) {
    p.setFromMatrixPosition(oldW.get(b));
    const r = chainRoot[HAIR_BONE.exec(b.name)[1]];
    if (r.y > B.boneMinY) p.fromArray(bangMove(p.x, p.y, p.z, B.boneTop, B.boneBottom, r.x));
    else if (p.y < L.fromY) { p.y = L.fromY - (L.fromY - p.y) * L.stretch; const [hx, hz] = hugIn(L, p.x, p.y, p.z); p.x = hx; p.z = hz; }
    b.parent.updateWorldMatrix(true, false);
    b.position.copy(b.parent.worldToLocal(p.clone()));
    b.updateMatrix(); b.updateMatrixWorld(true); // spring bones turn matrixAutoUpdate off, so compose the local matrix by hand
  }
  // keep each skin's bind relation: new inverse = inverse(new world) * old world * old inverse
  const done = new Set(), inv = new THREE.Matrix4();
  vrm.scene.traverse((o) => {
    const sk = o.isSkinnedMesh && o.skeleton; if (!sk || done.has(sk)) return; done.add(sk);
    sk.bones.forEach((b, i) => { if (!oldW.has(b)) return; inv.copy(b.matrixWorld).invert().multiply(oldW.get(b)); sk.boneInverses[i].premultiply(inv); });
  });
  const sbm = vrm.springBoneManager;
  if (cfg.still && sbm) for (const j of [...sbm.joints]) if (HAIR_BONE.test(j.bone.name)) sbm.deleteJoint(j);
  sbm?.setInitState();
}
