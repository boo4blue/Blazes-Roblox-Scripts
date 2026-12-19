// Building blocks for models (shared with the plant builder). A plant is a list of parts {shape, color, at, size, rot, slot}.
// Layout: +X forward, +Y up, ground at y = 0, sizes in metres. Every helper keeps parts overlapping
// so nothing floats (the check in check.js proves it for every model).
import * as THREE from '../three.js';
import { T } from './tuning.js';

export const lin = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
};
const col = (c) => (typeof c === 'string' ? lin(c) : c);
export const mix = (a, b, t) => { const A = col(a), B = col(b); return A.map((v, i) => v + (B[i] - v) * t); };
const P = (shape) => (c, at, size, rot) => ({ shape, color: col(c), at, size, rot });
export const ball = P('ball'), low = P('low'), cone = P('cone'), cyl = P('cyl'), taper = P('taper'), gem = P('gem'), disc = P('disc'), blade = P('blade'), stick = P('stick');
// World shapes (see shapes.js): box, wedge (roof prism, length on X, peak up), ramp (slope rising to +Z), dome (closed half
// ellipsoid, flat base), dodec (boulder), pyr (square pyramid), oct (8-sided cylinder), frust (tapered 8-sided), slab (bevelled hex).
export const box = P('box'), wedge = P('wedge'), ramp = P('ramp'), dome = P('dome'), dodec = P('dodec'), pyr = P('pyr'), oct = P('oct'), frust = P('frust'), slab = P('slab');
export const glow = (p) => (Array.isArray(p) ? p.map(glow) : { ...p, slot: 'emissive' });
export const leafy = (p) => (Array.isArray(p) ? p.map(leafy) : { ...p, slot: 'foliage' });
// Water, ice and lava surfaces go in their own see-through mesh.
export const wet = (p) => (Array.isArray(p) ? p.map(wet) : { ...p, slot: 'water' });
export const waterC = (k) => col(T.water[k] ?? k);
export const glowC = (k) => col(T.glow[k] ?? k);

// Seeded random numbers, so every build gives the same plant.
export function rng(seed) {
  let a = typeof seed === 'string' ? [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703) : seed >>> 0;
  const r = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (lo, hi) => lo + r() * (hi - lo);
  r.jit = (x, f = 0.15) => x * (1 + (r() * 2 - 1) * f);
  r.pick = (arr) => arr[Math.floor(r() * arr.length) % arr.length];
  return r;
}
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// Rotation that turns +Y to dir, with the part's X axis kept level where it can (so leaves lie flat).
export function aim(dir, roll = 0) {
  const y = dir.clone().normalize();
  let x = new THREE.Vector3().crossVectors(UP, y);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  const q = new THREE.Quaternion().setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromAxisAngle(UP, roll));
  const e = new THREE.Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
}
const arr = (v) => [v.x, v.y, v.z];
// A stem or branch from a to b. Each end pokes in by its radius, so joints stay closed.
export function seg(c, a, b, r, shp = 'cyl', r2 = null) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const mid = a.clone().add(b).multiplyScalar(0.5), w = (r2 ?? r) * 2;
  const s = shp === 'taper' ? [r * 2, len + r, r * 2] : [w, len + r * 1.2, w];
  return { shape: shp, color: col(c), at: arr(mid), size: s, rot: aim(d) };
}
// A chain of segments through points (curved stems, trunks, vines). Radius goes from r0 to r1.
export function chain(c, pts, r0, r1 = r0, shp = 'cyl') {
  return pts.slice(1).map((p, i) => seg(c, pts[i], p, r0 + (r1 - r0) * (i / Math.max(1, pts.length - 2)), shp));
}
// Points along a curve: start, direction, length, bend (vector added per step), steps.
export function curve(start, dir, len, bend = V(0, 0, 0), steps = 4, floor = null) {
  const pts = [start.clone()], d = dir.clone().normalize().multiplyScalar(len / steps), b = bend.clone().multiplyScalar(len / steps);
  for (let i = 0; i < steps; i++) { d.add(b); const p = pts[i].clone().add(d); if (floor !== null && p.y < floor) { p.y = floor; d.y = Math.max(d.y, 0); } pts.push(p); }
  return pts;
}
// A leaf: base at `at`, pointing along dir. Overlaps its base by 15% so it stays attached.
export function leaf(c, at, dir, len, wid, thick = null, shp = 'gem', roll = 0) {
  const d = dir.clone().normalize(), centre = at.clone().addScaledVector(d, len * 0.35);
  return { shape: shp, color: col(c), at: arr(centre), size: [wid, len, thick ?? wid * 0.25], rot: aim(d, roll), slot: 'foliage' };
}
// Direction from a heading angle (around Y, 0 = +X) and a lift angle (0 = flat, PI/2 = straight up).
export const dirOf = (heading, lift) => V(Math.cos(heading) * Math.cos(lift), Math.sin(lift), Math.sin(heading) * Math.cos(lift));
export const each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i, n > 1 ? i / (n - 1) : 0)).flat();
export const around = (n, fn, off = 0) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2 + off, i)).flat();
// Golden-angle scatter on a disc: n points with radius up to R.
export const scatter = (n, R, seed = 0) => Array.from({ length: n }, (_, i) => { const a = i * 2.39996 + seed, r = R * Math.sqrt((i + 0.5) / n); return [Math.cos(a) * r, Math.sin(a) * r]; });
// A soil mound or root flare under a plant, so clumps sit on something solid.
export const mound = (c, r, h = null, at = [0, 0, 0]) => low(c, [at[0], -(h ?? r * 0.6) * 0.45, at[2]], [r * 1.6, (h ?? r * 0.6) * 2, r * 1.6]);
