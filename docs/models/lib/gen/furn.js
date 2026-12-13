// Furniture builders, shared by the item set (as single pieces) and the walk-in buildings (placed in rooms).
// Each returns parts standing on y = 0, front facing +X, centred on the origin. place() moves and turns a piece.
import * as THREE from '../three.js';
import { V, box, cyl, cone, ball, low, gem, disc, oct, frust, dome, pyr, wedge, ramp, slab, stick, dodec, glow, leafy, wet, seg, chain, mix, each, around } from './kit.js';

const Q = new THREE.Quaternion(), E = new THREE.Euler(), Y = new THREE.Vector3(0, 1, 0);
// Move a list of parts by (x, y, z) after turning it rotY about the vertical axis.
export function place(parts, x, y, z, rotY = 0) {
  const c = Math.cos(rotY), s = Math.sin(rotY), qy = new THREE.Quaternion().setFromAxisAngle(Y, rotY);
  return parts.flat(Infinity).filter(Boolean).map((p) => {
    const [px, py, pz] = p.at, r = p.rot ?? [0, 0, 0];
    Q.setFromEuler(E.set(r[0], r[1], r[2])).premultiply(qy); E.setFromQuaternion(Q);
    return { ...p, at: [x + px * c + pz * s, y + py, z - px * s + pz * c], rot: [E.x, E.y, E.z] };
  });
}
export const C = {
  wood: '#9a6a3c', woodD: '#6b4426', woodL: '#c9a06a', oak: '#8a5a32', iron: '#5f666e', brass: '#c9a35a', cloth: '#c8443a', linen: '#f4ecd8', stone: '#9a9890', brick: '#b8644f',
};
const legs4 = (c, w, d, h, t = 0.05, inset = 0.04) => [-1, 1].flatMap((a) => [-1, 1].map((b) => box(c, [a * (w / 2 - inset), h / 2, b * (d / 2 - inset)], [t, h, t])));
export function table(w = 1.4, d = 0.8, h = 0.76, c = C.wood, { round = false, cloth = null, items = [] } = {}) {
  const top = round ? oct(c, [0, h - 0.025, 0], [w, 0.05, w]) : box(c, [0, h - 0.025, 0], [w, 0.05, d]);
  const legs = round ? [oct(mix(c, '#000000', 0.15), [0, (h - 0.05) / 2, 0], [0.1, h - 0.04, 0.1]), oct(mix(c, '#000000', 0.15), [0, 0.03, 0], [w * 0.5, 0.06, w * 0.5])] : legs4(mix(c, '#000000', 0.12), w, d, h - 0.04);
  const out = [top, ...legs];
  if (cloth) out.push(round ? oct(cloth, [0, h + 0.002, 0], [w * 1.04, 0.01, w * 1.04]) : box(cloth, [0, h + 0.003, 0], [w * 0.98, 0.01, d * 0.45]));
  return [...out, ...place(items, 0, h + (cloth ? 0.006 : 0), 0)];
}
export function chair(c = C.wood, { arm = false, pad = null, h = 0.45, back = 0.5 } = {}) {
  const out = [box(c, [0, h - 0.02, 0], [0.45, 0.04, 0.45]), ...legs4(mix(c, '#000000', 0.12), 0.45, 0.45, h - 0.03, 0.04, 0.03),
    box(c, [-0.205, h + back / 2, 0], [0.04, back, 0.42]), box(mix(c, '#000000', 0.12), [-0.205, h + back, 0], [0.05, 0.05, 0.45])];
  if (pad) out.push(box(pad, [0.01, h + 0.01, 0], [0.4, 0.03, 0.4]));
  if (arm) out.push(...[-1, 1].flatMap((s) => [box(c, [0, h + 0.22, s * 0.21], [0.42, 0.04, 0.05]), box(c, [0.18, h + 0.11, s * 0.21], [0.04, 0.22, 0.04])]));
  return out;
}
export const stool = (c = C.wood, h = 0.6) => [oct(c, [0, h - 0.025, 0], [0.34, 0.05, 0.34]), ...around(3, (a) => box(mix(c, '#000000', 0.15), [Math.cos(a) * 0.11, (h - 0.04) / 2, Math.sin(a) * 0.11], [0.04, h - 0.04, 0.04], [Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08])), oct(mix(c, '#000000', 0.15), [0, h * 0.35, 0], [0.24, 0.02, 0.24])];
export const bench = (L = 1.6, c = C.wood, backed = false) => [box(c, [0, 0.43, 0], [0.4, 0.05, L]), ...[-1, 1].map((s) => box(mix(c, '#000000', 0.12), [0, 0.21, s * (L / 2 - 0.1)], [0.36, 0.42, 0.06])),
  ...(backed ? [box(c, [-0.18, 0.75, 0], [0.04, 0.4, L]), ...[-1, 1].map((s) => box(c, [-0.18, 0.6, s * (L / 2 - 0.1)], [0.05, 0.4, 0.05]))] : [])];
export function sofa(L = 1.9, c = '#5a7aa8', base = C.woodD) {
  return [box(base, [0, 0.11, 0], [0.85, 0.22, L]), box(c, [0.05, 0.3, 0], [0.75, 0.18, L - 0.3]), box(c, [-0.32, 0.6, 0], [0.22, 0.5, L - 0.1]),
    ...[-1, 1].map((s) => box(c, [0, 0.4, s * (L / 2 - 0.12)], [0.85, 0.36, 0.24])), ...each(3, (i) => box(mix(c, '#ffffff', 0.1), [-0.18, 0.55, -L / 3 + i * L / 3], [0.12, 0.3, L / 3 - 0.05]))];
}
export const armchair = (c = '#a84a4a') => sofa(1.0, c).map((p) => p);
export function bed(w = 1.0, L = 2.1, c = C.wood, sheet = '#e8eef4', blanket = '#4f7dbb', { canopy = false, posts = true } = {}) {
  const out = [box(c, [0, 0.22, 0], [L, 0.2, w]), box(sheet, [0.02, 0.4, 0], [L - 0.06, 0.18, w - 0.06]), box(blanket, [0.25, 0.5, 0], [L * 0.7, 0.04, w - 0.02]),
    box(c, [-L / 2 + 0.04, 0.55, 0], [0.08, 1.1, w]), box(c, [L / 2 - 0.04, 0.35, 0], [0.08, 0.7, w]),
    ...each(w > 1.2 ? 2 : 1, (i, t) => box('#ffffff', [-L / 2 + 0.28, 0.54, w > 1.2 ? (t - 0.5) * w * 0.5 : 0], [0.3, 0.12, w > 1.2 ? w * 0.42 : w * 0.7]))];
  out.push(...legs4(c, L, w, 0.14, 0.08, 0.04));
  if (posts || canopy) out.push(...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(c, [a * (L / 2 - 0.04), (canopy ? 2.0 : 1.0) / 2 + 0.05, b * (w / 2 - 0.04)], [0.07, canopy ? 2.0 : 0.9, 0.07]))));
  if (canopy) out.push(box(blanket, [0, 2.05, 0], [L, 0.06, w]), ...[-1, 1].map((b) => leafy(box(mix(blanket, '#ffffff', 0.3), [0, 1.75, b * (w / 2 - 0.02)], [L * 0.9, 0.55, 0.02]))));
  return out;
}
export function bunk(c = C.woodL) {
  const a = bed(0.9, 2.0, c, '#e8eef4', '#c8443a', { posts: false }), b = bed(0.9, 2.0, c, '#e8eef4', '#5fa36a', { posts: false }).map((p) => ({ ...p, at: [p.at[0], p.at[1] + 1.15, p.at[2]] }));
  return [...a, ...b, ...[-1, 1].flatMap((x) => [-1, 1].map((z) => box(c, [x * 0.96, 0.95, z * 0.41], [0.07, 1.9, 0.07]))), ...[-1, 1].map((z) => box(c, [1.0, 0.95, z * 0.22], [0.05, 1.9, 0.05])), ...each(5, (i) => box(c, [1.0, 0.3 + i * 0.3, 0], [0.04, 0.04, 0.48]))];
}
export function shelf(w = 1.0, h = 1.9, d = 0.35, c = C.woodD, fill = 'books') {
  const n = Math.max(2, Math.round(h / 0.4)), out = [box(c, [-d / 2 + 0.01, h / 2, 0], [0.02, h, w]), ...[-1, 1].map((s) => box(c, [0, h / 2, s * (w / 2 - 0.015)], [d, h, 0.03])), box(c, [0, h - 0.015, 0], [d, 0.03, w])];
  const cols = ['#8a2a3a', '#3a4a8a', '#4a6a3a', '#c9a35a', '#7a4a2a', '#5a3a6a'];
  for (let i = 0; i < n; i++) {
    const y = 0.04 + i * (h - 0.06) / n; out.push(box(c, [0, y, 0], [d, 0.03, w - 0.03]));
    if (i === n - 1 && h > 1.2) continue;
    if (fill === 'books') { let z = -w / 2 + 0.05; let k = i; while (z < w / 2 - 0.08) { const t = 0.065 + ((k * 7) % 3) * 0.02, bh = 0.2 + ((k * 5) % 4) * 0.03; out.push(box(cols[k % cols.length], [0.02, y + 0.015 + bh / 2, z + t / 2], [d * 0.7, bh, t])); z += t + 0.004; k++; } }
    else if (fill === 'jars') out.push(...each(Math.floor(w / 0.18), (k) => cyl(['#c97a4a', '#d8f0ff', '#5fa36a', '#e6b84a'][(i + k) % 4], [0.02, y + 0.1, -w / 2 + 0.12 + k * 0.18], [0.12, 0.17, 0.12])));
    else if (fill === 'potions') out.push(...each(Math.floor(w / 0.14), (k) => glow(low(['#ff5a6a', '#4f9bff', '#7aff6a', '#c9a8ff', '#ffd84a'][(i + k) % 5], [0.02, y + 0.06, -w / 2 + 0.1 + k * 0.14], [0.09, 0.11, 0.09]))));
    else if (fill === 'bread') out.push(...each(Math.floor(w / 0.26), (k) => ball('#c98a4a', [0.02, y + 0.06, -w / 2 + 0.16 + k * 0.26], [0.22, 0.09, 0.14])));
    else if (fill === 'goods') out.push(...each(Math.floor(w / 0.3), (k) => box(['#c9a06a', '#8a5a32', '#d8c49a'][(i + k) % 3], [0.02, y + 0.1, -w / 2 + 0.18 + k * 0.3], [0.24, 0.17, 0.22])));
  }
  return out;
}
export const wardrobe = (c = C.oak, w = 1.1) => [box(c, [0, 1.0, 0], [0.6, 2.0, w]), box(mix(c, '#000000', 0.18), [0.301, 1.0, 0], [0.01, 1.8, 0.02]), ...[-1, 1].map((s) => box(C.brass, [0.31, 1.05, s * 0.06], [0.02, 0.1, 0.02])), box(mix(c, '#000000', 0.15), [0, 2.03, 0], [0.64, 0.06, w + 0.04]), box(mix(c, '#000000', 0.15), [0, 0.04, 0], [0.62, 0.08, w + 0.02])];
export const dresser = (c = C.wood, w = 1.0, h = 0.9) => [box(c, [0, h / 2, 0], [0.5, h, w]), ...each(3, (i) => box(mix(c, '#ffffff', 0.08), [0.251, 0.15 + i * (h - 0.15) / 3, 0], [0.01, (h - 0.2) / 3 - 0.03, w - 0.08])), ...each(3, (i) => box(C.brass, [0.26, 0.15 + i * (h - 0.15) / 3, 0], [0.02, 0.03, 0.12]))];
export const counter = (L = 2.0, c = C.wood, top = '#d8c49a', d = 0.6, h = 0.95) => [box(c, [0, h / 2 - 0.02, 0], [d, h - 0.04, L]), box(top, [0.02, h - 0.02, 0], [d + 0.06, 0.04, L + 0.04]), box(mix(c, '#000000', 0.2), [d / 2 - 0.05, 0.05, 0], [0.12, 0.1, L - 0.02])];
export const stove = () => [box('#3a3a3e', [0, 0.45, 0], [0.65, 0.9, 0.75]), box('#2a2a2e', [0.33, 0.3, 0], [0.02, 0.35, 0.5]), glow(box('#ff8a3a', [0.335, 0.28, 0], [0.01, 0.14, 0.3])),
  ...[-1, 1].map((s) => disc('#1a1a1a', [0.05, 0.905, s * 0.18], [0.24, 0.02, 0.24])), cyl('#3a3a3e', [-0.25, 1.4, 0.2], [0.14, 1.0, 0.14]), ...place([oct('#5a5a5a', [0, 0.06, 0], [0.22, 0.12, 0.22])], 0.05, 0.91, -0.18)];
export const oven = () => [box(C.brick, [0, 0.55, 0], [1.1, 1.1, 1.2]), dome(C.brick, [0, 1.1 + 0.25, 0], [1.1, 0.5, 1.2]), box('#2a1c18', [0.551, 0.55, 0], [0.01, 0.45, 0.55]), glow(box('#ff8a3a', [0.552, 0.45, 0], [0.01, 0.2, 0.4])),
  box(C.stone, [0.4, 0.3, 0], [0.4, 0.06, 0.7]), cyl(C.brick, [-0.3, 1.9, 0], [0.22, 0.9, 0.22])];
export const sink = () => [...counter(1.0, '#d8d8d0', '#e8e8e0'), box('#a8b8c0', [0.02, 0.92, 0], [0.45, 0.04, 0.5]), wet(box('#6fb0d8', [0.02, 0.935, 0], [0.38, 0.01, 0.42])), seg(C.iron, V(-0.22, 0.95, 0), V(-0.15, 1.15, 0), 0.015), seg(C.iron, V(-0.15, 1.15, 0), V(-0.03, 1.13, 0), 0.015)];
export const fireplace = (c = C.stone, w = 1.6) => [box(c, [0, 0.6, 0], [0.6, 1.2, w]), box('#2a1c18', [0.301, 0.4, 0], [0.01, 0.6, w * 0.55]), box(mix(c, '#000000', 0.2), [0.05, 1.22, 0], [0.75, 0.1, w + 0.2]),
  ...each(3, (i) => glow(cone(i === 1 ? '#ffe27a' : '#ff8a3a', [0.28, 0.25, (i - 1) * 0.15], [0.12, 0.3, 0.06]))), ...each(2, (i) => ({ ...cyl('#5a3a22', [0.28, 0.14, (i - 0.5) * 0.25], [0.09, 0.4, 0.09]), rot: [Math.PI / 2, 0, 0.3] })), box(c, [-0.1, 2.0, 0], [0.4, 1.6, w * 0.5])];
export const lamp = (shade = '#f4e0a8') => [oct(C.iron, [0, 0.02, 0], [0.3, 0.04, 0.3]), cyl(C.iron, [0, 0.8, 0], [0.04, 1.55, 0.04]), { ...frust(shade, [0, 1.55, 0], [0.4, 0.3, 0.4]), rot: [Math.PI, 0, 0] }, glow(ball('#ffe8a8', [0, 1.5, 0], [0.12, 0.12, 0.12]))];
export const candleStand = (n = 3) => [oct(C.brass, [0, 0.02, 0], [0.25, 0.04, 0.25]), cyl(C.brass, [0, 0.6, 0], [0.04, 1.2, 0.04]), box(C.brass, [0, 1.2, 0], [0.04, 0.04, 0.5]),
  ...each(n, (i, t) => [cyl('#f4ecd8', [0, 1.3, (t - 0.5) * 0.46], [0.04, 0.18, 0.04]), cyl(C.brass, [0, 1.22, (t - 0.5) * 0.46], [0.08, 0.02, 0.08]), glow(cone('#ffd98a', [0, 1.43, (t - 0.5) * 0.46], [0.035, 0.08, 0.035]))])];
export const brazier = (g = '#ff8a3a') => [...around(3, (a) => box(C.iron, [Math.cos(a) * 0.2, 0.4, Math.sin(a) * 0.2], [0.05, 0.8, 0.05], [Math.sin(a) * 0.15, 0, -Math.cos(a) * 0.15])), { ...frust(C.iron, [0, 0.85, 0], [0.6, 0.2, 0.6]), rot: [Math.PI, 0, 0] }, ...each(3, (i) => glow(cone(i === 1 ? '#ffe27a' : g, [(i - 1) * 0.1, 1.05, (i % 2) * 0.05], [0.14, 0.35, 0.14])))];
export const rug = (w = 2.0, d = 1.4, c = '#a84a4a', b = '#e6b84a') => [box(b, [0, 0.008, 0], [w, 0.016, d]), box(c, [0, 0.012, 0], [w - 0.16, 0.016, d - 0.16]), box(b, [0, 0.016, 0], [w * 0.5, 0.016, d * 0.3])];
export const plant = (pot = '#c97a4a', leafC = '#5fa36a', h = 0.9) => [frust(pot, [0, 0.18, 0], [0.4, 0.36, 0.4]).at && { ...frust(pot, [0, 0.18, 0], [0.42, 0.36, 0.42]), rot: [Math.PI, 0, 0] }, disc('#4a3020', [0, 0.35, 0], [0.36, 0.02, 0.36]), seg('#5a4a2a', V(0, 0.3, 0), V(0, h * 0.7, 0), 0.025),
  ...around(7, (a, i) => leafy(seg(leafC, V(0, h * (0.5 + (i % 3) * 0.12), 0), V(Math.cos(a) * 0.35, h * (0.75 + (i % 2) * 0.2), Math.sin(a) * 0.35), 0.06, 'gem'))), leafy(ball(leafC, [0, h * 0.85, 0], [0.4, 0.35, 0.4]))];
export const barrel = (c = C.oak, h = 0.9, r = 0.3) => [oct(c, [0, h / 2, 0], [r * 2, h, r * 2]), oct(c, [0, h / 2, 0], [r * 2.12, h * 0.6, r * 2.12]), ...[0.12, 0.88].map((t) => oct(C.iron, [0, h * t, 0], [r * 2.1, 0.04, r * 2.1]))];
export const crate = (s = 0.6, c = C.woodL) => [box(c, [0, s / 2, 0], [s, s, s]), box(mix(c, '#000000', 0.3), [0, s / 2, 0], [s * 1.02, s * 0.12, s * 1.02]), box(mix(c, '#000000', 0.3), [0, s / 2, 0], [s * 0.12, s * 1.02, s * 1.02])];
export const clock = (c = C.oak) => [box(c, [0, 0.9, 0], [0.4, 1.8, 0.5]), pyr(c, [0, 1.92, 0], [0.42, 0.25, 0.52]), disc('#f4ecd8', [0.205, 1.5, 0], [0.32, 0.01, 0.32], [0, 0, Math.PI / 2]), box('#2a2a2a', [0.212, 1.52, 0], [0.005, 0.12, 0.012]),
  wet(box('#d8f0ff', [0.201, 0.8, 0], [0.01, 0.7, 0.3])), disc(C.brass, [0.19, 0.65, 0], [0.12, 0.01, 0.12], [0, 0, Math.PI / 2]), cyl(C.brass, [0.19, 0.85, 0], [0.01, 0.4, 0.01])];
export const anvil = () => [frust(C.iron, [0, 0.2, 0], [0.4, 0.4, 0.3]), box('#3a3f48', [0, 0.47, 0], [0.7, 0.16, 0.24]), cone('#3a3f48', [0.43, 0.48, 0], [0.12, 0.25, 0.12], [0, 0, -Math.PI / 2])];
export const forge = () => [box(C.stone, [0, 0.45, 0], [1.2, 0.9, 1.2]), box('#2a2a2e', [0, 0.91, 0], [0.9, 0.04, 0.9]), ...each(5, (i) => glow(low(i % 2 ? '#ff6a2a' : '#ffb84a', [-0.25 + i * 0.12, 0.95, (i % 3 - 1) * 0.15], [0.14, 0.08, 0.14]))),
  pyr(C.stone, [0, 1.6, 0], [1.1, 0.9, 1.1]), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(C.stone, [a * 0.45, 1.05, b * 0.45], [0.15, 0.4, 0.15]))), box(C.stone, [0, 2.4, 0], [0.4, 1.0, 0.4])];
export const workbench = (c = C.wood) => [...table(1.8, 0.8, 0.9, c), box(C.iron, [0.2, 0.92, -0.25], [0.2, 0.05, 0.1]), box(C.woodL, [-0.3, 0.91, 0.1], [0.5, 0.03, 0.12]), seg(C.iron, V(0.3, 0.91, 0.2), V(0.5, 0.91, 0.25), 0.015), box(mix(c, '#000000', 0.2), [-0.38, 1.3, 0], [0.04, 0.8, 1.7])];
export const loom = (c = C.woodL) => [...[-1, 1].flatMap((s) => [box(c, [0, 0.7, s * 0.55], [1.0, 0.06, 0.06]), box(c, [-0.45, 0.8, s * 0.55], [0.06, 1.6, 0.06]), box(c, [0.45, 0.45, s * 0.55], [0.06, 0.9, 0.06])]),
  box(c, [-0.45, 1.55, 0], [0.06, 0.06, 1.16]), box(c, [0.45, 0.85, 0], [0.06, 0.06, 1.16]), leafy(box('#c8443a', [0, 1.2, 0], [1.16, 0.02, 1.0], [0, 0, -Math.atan2(0.7, 0.9)]))];
export const spinningWheel = (c = C.wood) => [box(c, [0, 0.3, 0], [0.8, 0.06, 0.15]), ...[-0.3, 0.3].map((x) => box(c, [x, 0.15, 0], [0.05, 0.3, 0.3])), box(c, [0.15, 0.55, 0], [0.05, 0.5, 0.05]),
  ...around(12, (a) => seg(c, V(0.15 + Math.cos(a) * 0.3, 0.78 + Math.sin(a) * 0.3, 0), V(0.15 + Math.cos(a + 0.524) * 0.3, 0.78 + Math.sin(a + 0.524) * 0.3, 0), 0.015)), ...around(4, (a) => seg(c, V(0.15, 0.78, 0), V(0.15 + Math.cos(a) * 0.3, 0.78 + Math.sin(a) * 0.3, 0), 0.008)), box(c, [-0.3, 0.6, 0], [0.04, 0.6, 0.04]), ball('#f4f0e8', [-0.3, 0.92, 0], [0.1, 0.12, 0.1])];
export const alchemy = () => [...table(1.4, 0.7, 0.85, '#5a4a3a'), ...place([...each(4, (i) => glow(ball(['#ff5a6a', '#4f9bff', '#7aff6a', '#c9a8ff'][i], [-0.45 + i * 0.25, 0.055, -0.1], [0.1, 0.13, 0.1]))),
  cyl(C.iron, [0.45, 0.12, 0.15], [0.02, 0.24, 0.02]), glow(ball('#ffd84a', [0.45, 0.27, 0.15], [0.12, 0.12, 0.12]))], 0, 0.85, 0)];
export const displayCase = (w = 1.2, gl = '#7fe2ff') => [box(C.woodD, [0, 0.4, 0], [0.6, 0.8, w]), wet(box('#d8f0ff', [0, 0.98, 0], [0.56, 0.36, w - 0.04])), box(C.woodD, [0, 1.17, 0], [0.6, 0.03, w]), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(C.woodD, [a * 0.28, 0.98, b * (w / 2 - 0.02)], [0.03, 0.38, 0.03]))),
  ...each(3, (i) => glow(gem(gl, [0, 0.86, -w / 3 + i * w / 3], [0.08, 0.1, 0.08])))];
export const weaponRack = () => [box(C.woodD, [0, 0.04, 0], [0.4, 0.08, 1.3]), box(C.woodD, [-0.15, 0.8, 0], [0.05, 1.5, 1.3]), box(C.woodD, [0, 1.3, 0], [0.3, 0.04, 1.3]),
  ...each(4, (i) => [seg(['#cdd5dd', '#9aa3ad', '#b5873e', '#cdd5dd'][i], V(0.05, 0.08, -0.45 + i * 0.3), V(0.05, 1.5, -0.45 + i * 0.3), 0.02), box(C.iron, [0.05, 1.25, -0.45 + i * 0.3], [0.04, 0.2, 0.15])])];
export const bathtub = () => [{ ...frust('#f4f4f4', [0, 0.3, 0], [0.75, 0.6, 1.6]), rot: [Math.PI, 0, 0] }, wet(box('#9fd8f0', [0, 0.52, 0], [0.55, 0.02, 1.3])), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => ball(C.brass, [a * 0.25, 0.05, b * 0.6], [0.1, 0.1, 0.1]))), seg(C.brass, V(0, 0.58, 0.74), V(0, 0.85, 0.74), 0.02)];
export const washbasin = () => [box(C.woodD, [0, 0.4, 0], [0.45, 0.8, 0.6]), { ...frust('#f4f4f4', [0, 0.86, 0], [0.4, 0.14, 0.45]), rot: [Math.PI, 0, 0] }, wet(oct('#9fd8f0', [0, 0.9, 0], [0.3, 0.02, 0.34])), box('#c8e0f0', [-0.2, 1.15, 0], [0.04, 0.8, 0.45])];
export const piano = () => [box('#1a1a1e', [0, 0.75, 0], [0.6, 1.3, 1.5]), box('#1a1a1e', [0.4, 0.72, 0], [0.4, 0.06, 1.4]), box('#f4f4f4', [0.45, 0.765, 0], [0.28, 0.03, 1.35]), ...each(10, (i) => box('#1a1a1a', [0.4, 0.785, -0.6 + i * 0.13], [0.16, 0.02, 0.04])),
  ...[-1, 1].map((s) => box('#1a1a1e', [0.5, 0.36, s * 0.65], [0.08, 0.72, 0.08])), ...place(stool('#1a1a1e', 0.5), 1.0, 0, 0)];
export const bust = (c = '#e8e4dc') => [box(c, [0, 0.55, 0], [0.4, 1.1, 0.4]), box(mix(c, '#000000', 0.1), [0, 1.13, 0], [0.48, 0.06, 0.48]), dome(c, [0, 1.3, 0], [0.4, 0.3, 0.5]), ball(c, [0, 1.55, 0], [0.24, 0.3, 0.22])];
export const globe = () => [oct(C.woodD, [0, 0.03, 0], [0.4, 0.06, 0.4]), cyl(C.woodD, [0, 0.4, 0], [0.05, 0.75, 0.05]), ball('#4f7dbb', [0, 0.95, 0], [0.45, 0.45, 0.45]), ...each(3, (i) => low('#5fa36a', [Math.cos(i * 2) * 0.17, 0.95 + (i - 1) * 0.12, Math.sin(i * 2) * 0.17], [0.15, 0.12, 0.1])),
  ...around(10, (a) => seg(C.brass, V(Math.cos(a) * 0.26, 0.95 + Math.sin(a) * 0.26, 0), V(Math.cos(a + 0.628) * 0.26, 0.95 + Math.sin(a + 0.628) * 0.26, 0), 0.012))];
export const easel = () => { const bx = (y) => 0.08 - (y - 1.1) * Math.sin(0.1); return [...[-1, 1].map((s) => box(C.wood, [0, 0.85, s * 0.3], [0.04, 1.82, 0.04], [0, 0, 0.1])), box(C.wood, [-0.25, 0.75, 0], [0.04, 1.56, 0.04], [0, 0, -0.25]), box(C.wood, [0.075, 0.75, 0], [0.16, 0.04, 0.6]),
  box('#f4ecd8', [0.08, 1.1, 0], [0.03, 0.7, 0.6], [0, 0, 0.1]), box('#5fa36a', [bx(0.95) + 0.018, 0.95, 0], [0.01, 0.25, 0.5], [0, 0, 0.1]), box('#7fc8f0', [bx(1.25) + 0.018, 1.25, 0], [0.01, 0.25, 0.5], [0, 0, 0.1]), glow(ball('#ffe27a', [bx(1.3) + 0.025, 1.3, 0.12], [0.02, 0.1, 0.1]))]; };
export const cauldron = (g = '#7aff6a') => [{ ...frust('#2f2f35', [0, 0.35, 0], [0.9, 0.55, 0.9]), rot: [Math.PI, 0, 0] }, glow(disc(g, [0, 0.6, 0], [0.75, 0.02, 0.75])), ...around(3, (a) => cyl('#2f2f35', [Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3], [0.08, 0.14, 0.08])), ...each(3, (i) => glow(ball(mix(g, '#ffffff', 0.3), [(i - 1) * 0.15, 0.64, (i % 2) * 0.1], [0.08, 0.08, 0.08])))];
export const potteryWheel = () => [box(C.wood, [0, 0.3, 0], [0.7, 0.6, 0.7]), disc('#8a8a8a', [0, 0.62, 0], [0.5, 0.04, 0.5]), frust('#c97a4a', [0, 0.72, 0], [0.22, 0.16, 0.22]), ...place(stool(C.wood, 0.45), -0.65, 0, 0)];
export const throne = (c = '#e6b84a', pad = '#8a2a3a') => [box(c, [0, 0.12, 0], [1.0, 0.24, 1.0]), box(c, [0, 0.38, 0], [0.7, 0.3, 0.8]), box(pad, [0.03, 0.56, 0], [0.62, 0.08, 0.7]), box(c, [-0.32, 1.2, 0], [0.12, 1.6, 0.85]), box(pad, [-0.25, 1.15, 0], [0.03, 1.2, 0.6]),
  ...[-1, 1].map((s) => box(c, [0, 0.85, s * 0.42], [0.65, 0.12, 0.1])), ...each(3, (i) => cone(c, [-0.32, 2.05 + (i === 1 ? 0.1 : 0), (i - 1) * 0.3], [0.12, 0.25 + (i === 1 ? 0.15 : 0), 0.12])), glow(gem('#ff3a5a', [-0.25, 1.85, 0], [0.06, 0.12, 0.1]))];
export const till = () => [...counter(1.6), box('#b5873e', [0.05, 1.03, 0.5], [0.3, 0.16, 0.3]), box('#8a6a3a', [0.12, 1.13, 0.5], [0.18, 0.06, 0.28], [0, 0, 0.5]), ...place(Array.from({ length: 4 }, (_, i) => disc('#ffd84a', [0, 0.006 + i * 0.01, 0], [0.04, 0.01, 0.04])), 0.1, 0.95, -0.3)];
export const toilet = () => [frust('#f4f4f4', [0.05, 0.2, 0], [0.4, 0.4, 0.36]), oct('#f4f4f4', [0.1, 0.42, 0], [0.45, 0.05, 0.38]), box('#f4f4f4', [-0.18, 0.6, 0], [0.18, 0.45, 0.42])];
export const hearthPot = () => [...fireplace(C.stone, 1.4), ...place(cauldron('#e8a050').map((p) => ({ ...p, at: [p.at[0] * 0.5, p.at[1] * 0.5, p.at[2] * 0.5], size: p.size.map((v) => v * 0.5) })), 0.28, 0.4, 0)];
export const stall = (awn = '#c8443a', goods = '#ff8a2a') => [...counter(1.8, C.wood, C.woodL, 0.8, 0.9), ...[-1, 1].flatMap((a) => [-1, 1].map((b) => box(C.woodD, [a * 0.38, 1.1, b * 0.88], [0.06, 2.2, 0.06]))),
  ...each(4, (i) => box(i % 2 ? '#ffffff' : awn, [0.1, 2.25, -0.7 + i * 0.47], [1.2, 0.06, 0.47], [0, 0, -0.18])), ...place(each(6, (i) => ball(goods, [((i % 2) - 0.5) * 0.2, 0.07, -0.6 + i * 0.24], [0.14, 0.14, 0.14])), 0, 0.9, 0)];
