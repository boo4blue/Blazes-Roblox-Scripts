// Shared materials and small builders for the item set. Items stand on y = 0 in a natural resting pose:
// weapons and tools stand upright on their pommel, butt or head (grip along +Y, info.grip is where a hand holds),
// everything else sits on the ground. Sizes in metres.
import { V, box, cyl, cone, ball, low, gem, disc, oct, frust, pyr, dome, wedge, ramp, dodec, slab, stick, taper, blade, glow, leafy, wet, seg, chain, mix, each, around } from '../../kit.js';
export { V, box, cyl, cone, ball, low, gem, disc, oct, frust, pyr, dome, wedge, ramp, dodec, slab, stick, taper, blade, glow, leafy, wet, seg, chain, mix, each, around };

// Material look per tier: main colour, darker trim, handle/wrap colour and an optional glow colour.
export const MAT = {
  wood: { c: '#9a6a3c', d: '#6b4426', h: '#5a3a22' },
  stone: { c: '#8f8f88', d: '#66665f', h: '#6b4426' },
  copper: { c: '#c87a4a', d: '#8f5230', h: '#5a3a22' },
  bronze: { c: '#b5873e', d: '#7d5c26', h: '#4a2e1c' },
  iron: { c: '#9aa3ad', d: '#5f666e', h: '#5a3a22' },
  steel: { c: '#cdd5dd', d: '#7d8792', h: '#2f3340' },
  gold: { c: '#e6b84a', d: '#a87a22', h: '#6a2a2a' },
  silver: { c: '#dfe3e8', d: '#9aa1aa', h: '#33405a' },
  bone: { c: '#e8dcc0', d: '#b3a37f', h: '#6b4a32' },
  crystal: { c: '#9ad9ff', d: '#4f7aa8', h: '#38445a', g: '#7fe2ff' },
  obsidian: { c: '#2d2838', d: '#16131c', h: '#4a2030', g: '#c86bff' },
  ember: { c: '#5a3a30', d: '#2e1d18', h: '#3a2420', g: '#ff8a3a' },
  frost: { c: '#cfeefc', d: '#7fb3d0', h: '#40566e', g: '#a8f0ff' },
  thorn: { c: '#5f8a3a', d: '#3a5a24', h: '#4a3420', g: '#b8ff6a' },
  spirit: { c: '#e8e2ff', d: '#9a8ad8', h: '#5a4a8a', g: '#c9a8ff' },
  sun: { c: '#ffe08a', d: '#c99a3a', h: '#8a5a2a', g: '#ffe27a' },
};
export const NAME = { wood: 'Wooden', stone: 'Stone', copper: 'Copper', bronze: 'Bronze', iron: 'Iron', steel: 'Steel', gold: 'Golden', silver: 'Silver',
  bone: 'Bone', crystal: 'Crystal', obsidian: 'Obsidian', ember: 'Ember', frost: 'Frost', thorn: 'Thornwood', spirit: 'Spirit', sun: 'Sunforged' };
// A part in the material's glow colour if it has one, else plain in colour c.
export const glint = (m, mk, c = m.c) => (m.g ? glow(mk(m.g)) : mk(c));

// Upright shaft from y0 to y1 (round), radius r.
export const shaft = (c, y0, y1, r, x = 0, z = 0) => cyl(c, [x, (y0 + y1) / 2, z], [r * 2, y1 - y0, r * 2]);
// Wrapped grip: shaft plus n bands.
export function grip(c, band, y0, y1, r, n = 3) {
  const out = [shaft(c, y0, y1, r)];
  for (let i = 0; i < n; i++) { const y = y0 + ((i + 0.5) / n) * (y1 - y0); out.push(cyl(band, [0, y, 0], [r * 2.3, (y1 - y0) * 0.08, r * 2.3])); }
  return out;
}
// A flat blade standing up from y0 with length L, width w, thickness t, ending in a point of length tip.
export function bladeUp(c, y0, L, w, t, tip, { edge = null, taper: tp = 1 } = {}) {
  const body = L - tip, out = [box(c, [0, y0 + body / 2, 0], [w, body + 0.004, t])];
  if (tp < 1) out.push(box(c, [0, y0 + body * 0.75, 0], [w * tp, body * 0.5, t * 1.01]));
  out.push(pyr(c, [0, y0 + body + tip / 2 - 0.002, 0], [w * (tp < 1 ? tp : 1), tip, t]));
  if (edge) out.push(box(edge, [0, y0 + body / 2, 0], [w * 0.22, body * 0.96, t * 1.25]));
  return out;
}
// A curved blade: n box segments bending toward +X as they go up.
export function curvedBlade(c, y0, L, w, t, bend = 0.35, n = 6, edge = null) {
  const out = []; let x = 0, y = y0, a = 0, step = L / n;
  for (let i = 0; i < n; i++) {
    const ww = w * (1 - (i / n) * 0.45), cx = x + Math.sin(a) * step / 2, cy = y + Math.cos(a) * step / 2;
    out.push(box(c, [cx, cy, 0], [ww, step * 1.12, t], [0, 0, -a]));
    if (edge && i < n - 1) out.push(box(edge, [cx + Math.cos(a) * ww * 0.38, cy - Math.sin(a) * ww * 0.38, 0], [ww * 0.2, step * 1.12, t * 1.2], [0, 0, -a]));
    x += Math.sin(a) * step; y += Math.cos(a) * step; a += bend / n;
  }
  out.push(pyr(c, [x + Math.sin(a) * w * 0.25, y + Math.cos(a) * w * 0.25, 0], [w * 0.55, w * 0.6, t], [0, 0, -a]));
  return out;
}
// A bottle or flask body: shape 'round' | 'tall' | 'square' | 'cone' | 'heart' | 'vial', liquid colour (glows if glowLiq).
export function flask({ shape = 'round', s = 0.12, glass = '#d8f0ff', liquid = '#ff5a6a', glowLiq = true, cork = '#9a6a3c', fill = 0.7, neck = 1 }) {
  const L = (p) => (glowLiq ? glow(p) : p), out = [];
  let top;
  if (shape === 'round') { out.push(wet(ball(glass, [0, s * 0.5, 0], [s, s, s])), L(ball(liquid, [0, s * 0.42, 0], [s * 0.86, s * 0.8 * fill + 0.1 * s, s * 0.86]))); top = s * 0.95; }
  else if (shape === 'tall') { out.push(wet(oct(glass, [0, s * 0.7, 0], [s * 0.6, s * 1.4, s * 0.6])), L(oct(liquid, [0, s * 0.7 * fill, 0], [s * 0.52, s * 1.4 * fill, s * 0.52]))); top = s * 1.4; }
  else if (shape === 'square') { out.push(wet(box(glass, [0, s * 0.5, 0], [s * 0.8, s, s * 0.8])), L(box(liquid, [0, s * 0.5 * fill, 0], [s * 0.72, s * fill, s * 0.72]))); top = s; }
  else if (shape === 'cone') { out.push(wet(frust(glass, [0, s * 0.5, 0], [s * 1.1, s, s * 1.1])), L(frust(liquid, [0, s * 0.42 * fill, 0], [s, s * 0.84 * fill, s]))); top = s; }
  else if (shape === 'heart') { out.push(wet(ball(glass, [0, s * 0.55, -s * 0.18], [s * 0.7, s * 0.9, s * 0.7])), wet(ball(glass, [0, s * 0.55, s * 0.18], [s * 0.7, s * 0.9, s * 0.7])), wet(gem(glass, [0, s * 0.35, 0], [s * 0.7, s * 0.7, s * 0.9])),
    L(ball(liquid, [0, s * 0.45, 0], [s * 0.6, s * 0.6 * fill + 0.1 * s, s * 0.9]))); top = s * 1.0; }
  else { out.push(wet(cyl(glass, [0, s * 0.6, 0], [s * 0.32, s * 1.2, s * 0.32])), L(cyl(liquid, [0, s * 0.55 * fill, 0], [s * 0.26, s * 1.1 * fill, s * 0.26]))); top = s * 1.2; }
  const nr = shape === 'vial' ? s * 0.13 : s * 0.16;
  out.push(wet(cyl(glass, [0, top + s * 0.1 * neck, 0], [nr * 2, s * 0.24 * neck, nr * 2])));
  out.push(cyl(cork, [0, top + s * 0.25 * neck, 0], [nr * 2.3, s * 0.12, nr * 2.3]));
  return out;
}
// Turn a whole part list about the Z axis through the origin (used to lean shields back on their foot).
import * as THREE from '../../../three.js';
export function turnZ(parts, a) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a), Q = new THREE.Quaternion(), E = new THREE.Euler(), v = new THREE.Vector3();
  return parts.flat(Infinity).map((p) => { const r = p.rot ?? [0, 0, 0]; Q.setFromEuler(E.set(...r)).premultiply(q); E.setFromQuaternion(Q); v.set(...p.at).applyQuaternion(q); return { ...p, at: [v.x, v.y, v.z], rot: [E.x, E.y, E.z] }; });
}
// Upright weapon/tool record. grip = height of the hand along the shaft.
export const W = (name, kind, cls, build, desc, info = {}) => ({ name, kind, cls, desc, build, info });
