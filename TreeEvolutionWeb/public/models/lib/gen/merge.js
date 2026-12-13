// Turns a part list into one mesh per slot: surface (stone, wood, walls, bark), foliage (leaves, grass, cloth: double-sided),
// emissive (glow) and water (see-through water, ice and lava surfaces). Each vertex also gets a wind weight from its height;
// it is zero everywhere unless the model is built with { wind: true }.
import * as THREE from '../three.js';
import { shape } from './shapes.js';
import { T } from './tuning.js';

const target = (T.viewer.bloomThreshold * T.redGlowMargin) / T.viewer.emissiveStrength;
export function liftRed([r, g, b]) {
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (!(r > g && r > b) || L >= target) return [r, g, b];
  const t = (target - L) / (1 - L);
  return [r + t * (1 - r), g + t * (1 - g), b + t * (1 - b)];
}
export const SLOTS = ['surface', 'foliage', 'emissive', 'water'];
export const matrixOf = (p) => new THREE.Matrix4().compose(new THREE.Vector3(...p.at),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))), new THREE.Vector3(...p.size));

export function buildSlots(parts, { wind: windOn = false } = {}) {
  let top = 0.001;
  const placed = parts.map((p) => {
    const g = shape(p.shape), m = matrixOf(p), v = new THREE.Vector3(), pos = [];
    for (let i = 0; i < g.pos.length; i += 3) { v.fromArray(g.pos, i).applyMatrix4(m); pos.push(v.x, v.y, v.z); top = Math.max(top, v.y); }
    return { p, g, pos, flip: m.determinant() < 0 };
  });
  const out = {};
  for (const slot of SLOTS) {
    const list = placed.filter((q) => (q.p.slot ?? 'surface') === slot);
    if (!list.length) continue;
    const pos = [], col = [], wind = [], idx = [];
    for (const { p, g, pos: pp, flip } of list) {
      const base = pos.length / 3, c = slot === 'emissive' ? liftRed(p.color) : p.color;
      const sway = !windOn || slot === 'water' ? 0 : slot === 'surface' ? T.wind.surface : T.wind.foliage;
      for (let i = 0; i < pp.length; i += 3) {
        pos.push(pp[i], pp[i + 1], pp[i + 2]); col.push(...c);
        wind.push(sway * Math.max(0, Math.min(1, pp[i + 1] / top)) ** T.wind.power);
      }
      for (let i = 0; i < g.idx.length; i += 3) {
        const a = g.idx[i] + base, b = g.idx[i + 1] + base, d = g.idx[i + 2] + base;
        flip ? idx.push(a, d, b) : idx.push(a, b, d);
      }
    }
    out[slot] = { pos: new Float32Array(pos), col: new Float32Array(col), wind: new Float32Array(wind),
      idx: pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
  }
  return out;
}
export const triCount = (slots) => Object.values(slots).reduce((n, s) => n + s.idx.length / 3, 0);
