// Geometry helpers: lofted shells through elliptical sections, ribbons/tubes along curves, canvas textures.
import * as THREE from 'three';

export const v3 = (p) => (p.isVector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2]));
function catmull(arr, t) {
  const n = arr.length; if (n === 1) return arr[0];
  const i = Math.min(Math.max(Math.floor(t), 0), n - 2); const f = t - i;
  const p0 = arr[Math.max(i - 1, 0)], p1 = arr[i], p2 = arr[i + 1], p3 = arr[Math.min(i + 2, n - 1)];
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
}
const sampler = (arr) => (t) => catmull(arr, Math.min(Math.max(t, 0), 1) * (arr.length - 1));

function gridGeo(pos, uv, rows, R, probe, dir) {
  const idx = [];
  for (let r = 0; r < rows - 1; r++) for (let j = 0; j < R; j++) { const a = r * (R + 1) + j, b = a + R + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, probe);
  if (n.dot(dir) < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; } g.computeVertexNormals(); }
  const nn = g.attributes.normal, A = new THREE.Vector3(), B = new THREE.Vector3();
  for (let r = 0; r < rows; r++) { const i0 = r * (R + 1), i1 = i0 + R; A.fromBufferAttribute(nn, i0); B.fromBufferAttribute(nn, i1); A.add(B).normalize(); nn.setXYZ(i0, A.x, A.y, A.z); nn.setXYZ(i1, A.x, A.y, A.z); }
  return g;
}

/** Smooth shell through elliptical sections [{y, rx, rz, z, x}] (bottom → top). uv.y runs 0 at the first section → 1 at the last. */
export function loft(secs, { R = 48, sub = 4, fold = null } = {}) {
  const K = ['y', 'rx', 'rz', 'z', 'x']; const cols = {};
  for (const k of K) cols[k] = secs.map((s) => s[k] ?? 0);
  const rows = (secs.length - 1) * sub + 1; const S = [];
  for (let r = 0; r < rows; r++) { const s = {}; for (const k of K) s[k] = catmull(cols[k], r / sub); S.push(s); }
  const L = [0];
  for (let r = 1; r < rows; r++) L.push(L[r - 1] + Math.hypot(S[r].y - S[r - 1].y, S[r].rx - S[r - 1].rx, S[r].z - S[r - 1].z));
  const tot = L[rows - 1] || 1; const pos = [], uv = [];
  for (let r = 0; r < rows; r++) {
    const s = S[r], v = L[r] / tot;
    for (let j = 0; j <= R; j++) {
      const th = -Math.PI + (j / R) * Math.PI * 2;
      const f = fold ? 1 + fold.amp(v) * Math.sin(fold.n * th + (fold.ph ?? 0)) : 1;
      pos.push(s.x + s.rx * Math.sin(th) * f, s.y, s.z + s.rz * Math.cos(th) * f); uv.push(j / R, v);
    }
  }
  const mr = Math.floor(rows / 2);
  return gridGeo(pos, uv, rows, R, mr * (R + 1) + Math.floor(R / 2), new THREE.Vector3(0, 0, 1));
}

/** A lock / ribbon / limb along a curve: width wf(t) across, thickness tf(t) facing `out` (or away from `center`). */
export function lock(pts, wf, tf, { center = null, out = null, tub = 20, rad = 8, curl = 0 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(v3), false, 'centripetal');
  const pos = [], uv = []; const prev = new THREE.Vector3(0, 0, 1);
  const P = new THREE.Vector3(), Tn = new THREE.Vector3(), O = new THREE.Vector3(), W = new THREE.Vector3(); let midO = null;
  for (let i = 0; i <= tub; i++) {
    const t = i / tub; curve.getPointAt(t, P); curve.getTangentAt(t, Tn);
    if (center) O.copy(P).sub(center); else if (out) O.copy(out); else O.copy(prev);
    O.addScaledVector(Tn, -O.dot(Tn)); if (O.lengthSq() < 1e-10) O.copy(prev); O.normalize(); prev.copy(O);
    W.crossVectors(Tn, O).normalize();
    if (i === Math.floor(tub / 2)) midO = O.clone();
    const w = Math.max(wf(t), 0.0005), th = Math.max(tf(t), 0.0005);
    for (let j = 0; j <= rad; j++) {
      const a = (j / rad) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const ow = c * w, oo = s * th - curl * c * c * w;
      pos.push(P.x + W.x * ow + O.x * oo, P.y + W.y * ow + O.y * oo, P.z + W.z * ow + O.z * oo); uv.push(t, j / rad);
    }
  }
  return gridGeo(pos, uv, tub + 1, rad, Math.floor(tub / 2) * (rad + 1) + Math.floor(rad / 4), midO);
}
export const tube = (pts, radii, o = {}) => { const f = sampler(radii); return lock(pts, f, f, { rad: 12, ...o }); };
export const taper = (w0, w1 = 0, bulge = 0, pw = 1) => (t) => (w0 + (w1 - w0) * Math.pow(t, pw)) * (1 + bulge * Math.sin(Math.PI * t));

/** Interpolated section of a section list at height y. */
export function secAt(secs, y) {
  if (y <= secs[0].y) return { ...secs[0] };
  for (let i = 1; i < secs.length; i++) if (y <= secs[i].y) {
    const a = secs[i - 1], b = secs[i], k = (y - a.y) / (b.y - a.y);
    return { y, rx: a.rx + (b.rx - a.rx) * k, rz: a.rz + (b.rz - a.rz) * k, z: (a.z ?? 0) + ((b.z ?? 0) - (a.z ?? 0)) * k, x: (a.x ?? 0) + ((b.x ?? 0) - (a.x ?? 0)) * k };
  }
  return { ...secs[secs.length - 1] };
}
export const around = (secs, ys, d) => ys.map((y) => { const s = secAt(secs, y); return { y, rx: s.rx + d, rz: s.rz + d, z: s.z, x: s.x }; });
export const frontZ = (secs, x, y, lift = 0) => { const s = secAt(secs, y); const k = 1 - ((x - (s.x ?? 0)) / s.rx) ** 2; return (s.z ?? 0) + (k > 0 ? Math.sqrt(k) * s.rz : 0) + lift; };

export function canvasTex(w, h, draw, { srgb = true, repeat = false, flipY = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flipY; t.anisotropy = 4; if (repeat) t.wrapS = THREE.RepeatWrapping; return t;
}
export const hex = (c) => '#' + new THREE.Color(c).getHexString();
export const radialTex = (stops) => canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); for (const [o, c] of stops) gr.addColorStop(o, c); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
