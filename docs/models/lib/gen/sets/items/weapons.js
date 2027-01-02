// Weapons: twelve kinds in five materials each (60). Each stands upright on its pommel or butt, grip along +Y.
import { MAT, NAME, glint, shaft, grip, bladeUp, curvedBlade, W, box, cyl, cone, ball, low, gem, disc, oct, pyr, dodec, wedge, stick, glow, seg, chain, V, around, each, mix } from './lib.js';

const pommel = (m, y, s = 0.035) => (m.g ? glow(gem(m.g, [0, y, 0], [s, s * 1.2, s])) : ball(m.d, [0, y, 0], [s, s, s]));
const guard = (m, y, w, style = 'bar') => style === 'wing'
  ? [box(m.d, [0, y, 0], [w * 0.5, 0.03, 0.05]), ...[-1, 1].map((sd) => box(m.d, [sd * w * 0.32, y + 0.025, 0], [w * 0.4, 0.025, 0.04], [0, 0, sd * 0.45]))]
  : style === 'disc' ? [disc(m.d, [0, y, 0], [w * 0.55, 0.025, w * 0.55])] : [box(m.d, [0, y, 0], [w, 0.035, 0.05])];

function sword(m, { L = 0.75, w = 0.06, hilt = 0.18, gw = 0.2, style = 'bar', tp = 1, edge = true } = {}) {
  const g0 = 0.03, gy = g0 + hilt;
  return [pommel(m, g0 * 0.6), ...grip(m.h, m.d, g0 * 0.5, gy, 0.016, 3), ...guard(m, gy, gw, style),
    ...bladeUp(m.c, gy + 0.01, L, w, 0.012, w * 1.3, { edge: edge ? (m.g ? null : mix(m.c, '#ffffff', 0.35)) : null, taper: tp }),
    ...(m.g ? [glow(box(m.g, [0, gy + L * 0.42, 0], [w * 0.25, L * 0.62, 0.016]))] : [])];
}
function axe(m, { h = 0.75, head = 0.16, double = false } = {}) {
  const out = [shaft(m.h, 0, h, 0.02), box(m.d, [0, h - 0.07, 0], [0.06, 0.12, 0.05])];
  for (const sd of double ? [1, -1] : [1]) {
    out.push(box(m.c, [sd * head * 0.45, h - 0.07, 0], [head * 0.7, head * 0.5, 0.018]));
    out.push(box(m.c, [sd * head * 0.75, h - 0.07, 0], [head * 0.2, head * 1.1, 0.014]));
    out.push(glint(m, (c) => box(c, [sd * head * 0.86, h - 0.07, 0], [0.012, head * 1.0, 0.017])));
  }
  out.push(cone(m.d, [0, h + 0.03, 0], [0.03, 0.06, 0.03]));
  return out;
}
function mace(m, { h = 0.6, head = 0.1, spikes = 8, flanged = false } = {}) {
  const out = [...grip(m.h, m.d, 0, h * 0.45, 0.018, 2), shaft(m.d, h * 0.45, h, 0.016), (flanged ? oct : dodec)(m.c, [0, h, 0], [head, head * 1.2, head])];
  if (flanged) out.push(...around(6, (a) => box(m.c, [Math.cos(a) * head * 0.45, h, Math.sin(a) * head * 0.45], [head * 0.45, head * 1.1, 0.012], [0, -a, 0])));
  else out.push(...around(spikes, (a, i) => glint(m, (c) => cone(c, [Math.cos(a) * head * 0.55, h + (i % 2 ? 0.02 : -0.02), Math.sin(a) * head * 0.55], [0.025, 0.07, 0.025], [Math.sin(a) * 1.57, 0, -Math.cos(a) * 1.57]), m.d)));
  out.push(cone(m.d, [0, h + head * 0.6, 0], [0.025, 0.07, 0.025]));
  return out;
}
function spear(m, { h = 1.9, tip = 0.25, wing = false, tassel = '#c8443a' } = {}) {
  const out = [cone(m.d, [0, 0.03, 0], [0.03, 0.06, 0.03], [Math.PI, 0, 0]), shaft(m.h, 0.02, h, 0.017), cyl(m.d, [0, h, 0], [0.04, 0.05, 0.04]),
    ...bladeUp(m.c, h, tip, 0.05, 0.014, tip * 0.4), cyl(tassel, [0, h - 0.06, 0], [0.05, 0.08, 0.05])];
  if (wing) out.push(...[-1, 1].map((sd) => box(m.d, [sd * 0.05, h + 0.03, 0], [0.08, 0.02, 0.016], [0, 0, sd * 0.5])));
  if (m.g) out.push(glow(gem(m.g, [0, h + tip * 0.35, 0], [0.025, 0.05, 0.02])));
  return out;
}
function hammer(m, { h = 0.7, head = [0.2, 0.11, 0.11], spike = true } = {}) {
  const out = [...grip(m.h, m.d, 0, h * 0.4, 0.02, 3), shaft(m.h, h * 0.4, h + 0.03, 0.018), box(m.c, [0, h, 0], head),
    box(m.d, [head[0] * 0.48, h, 0], [0.025, head[1] * 1.15, head[2] * 1.15]), box(m.d, [-head[0] * 0.48, h, 0], [0.025, head[1] * 1.15, head[2] * 1.15])];
  if (spike) out.push(cone(m.d, [-head[0] * 0.5 - 0.04, h, 0], [0.04, 0.1, 0.04], [0, 0, Math.PI / 2]));
  if (m.g) out.push(glow(box(m.g, [0, h, head[2] * 0.5], [head[0] * 0.5, head[1] * 0.35, 0.01])));
  return out;
}
function bow(m, { h = 1.3, depth = 0.22 } = {}) {
  const pts = each(9, (i, t) => [V(depth * Math.sin(t * Math.PI) - depth * 0.2, 0.02 + t * (h - 0.04), 0)]);
  const out = [...chain(m.c, pts, 0.014, 0.014), box(m.h, [pts[4].x, h / 2, 0], [0.04, 0.14, 0.035])];
  out.push(seg(m.g ? m.g : '#efe6d0', V(pts[0].x, 0.03, 0), V(pts[8].x, h - 0.03, 0), 0.003, 'stick'));
  if (m.g) out[out.length - 1] = glow(out[out.length - 1]);
  out.push(cone(m.d, [pts[0].x, 0.03, 0], [0.03, 0.05, 0.03], [Math.PI, 0, 0]), cone(m.d, [pts[8].x, h - 0.02, 0], [0.03, 0.05, 0.03]));
  return out;
}
function staff(m, { h = 1.6, top = 'orb' } = {}) {
  const out = [cone(m.d, [0, 0.03, 0], [0.035, 0.06, 0.035], [Math.PI, 0, 0]), shaft(m.h, 0.02, h, 0.02), ...each(3, (i) => cyl(m.d, [0, h * (0.35 + i * 0.12), 0], [0.05, 0.02, 0.05]))];
  const g = m.g ?? '#bfe9ff';
  if (top === 'orb') out.push(...around(4, (a) => seg(m.d, V(0, h - 0.02, 0), V(Math.cos(a) * 0.06, h + 0.12, Math.sin(a) * 0.06), 0.008)), glow(ball(g, [0, h + 0.1, 0], [0.09, 0.09, 0.09])));
  else if (top === 'crook') out.push(...chain(m.h, [V(0, h - 0.01, 0), V(0.04, h + 0.1, 0), V(0.12, h + 0.14, 0), V(0.18, h + 0.08, 0)], 0.02, 0.016), glow(gem(g, [0.18, h + 0.05, 0], [0.04, 0.07, 0.04])));
  else if (top === 'branch') out.push(...around(3, (a) => chain(m.h, [V(0, h - 0.02, 0), V(Math.cos(a) * 0.05, h + 0.1, Math.sin(a) * 0.05), V(Math.cos(a) * 0.09, h + 0.2, Math.sin(a) * 0.09)], 0.012, 0.007)),
    glow(gem(g, [0, h + 0.045, 0], [0.06, 0.1, 0.06])), ...around(3, (a) => glow(low('#9fe36a', [Math.cos(a) * 0.09, h + 0.2, Math.sin(a) * 0.09], [0.04, 0.025, 0.04]))));
  else out.push(cyl(m.d, [0, h, 0], [0.05, 0.03, 0.05]), glow(gem(g, [0, h + 0.1, 0], [0.07, 0.18, 0.07])), ...around(3, (a) => cone(m.d, [Math.cos(a) * 0.035, h + 0.04, Math.sin(a) * 0.035], [0.02, 0.1, 0.02], [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4])));
  return out;
}
function wand(m, { h = 0.34, star = false } = {}) {
  const g = m.g ?? '#ffe27a';
  return [ball(m.d, [0, 0.012, 0], [0.024, 0.024, 0.024]), ...grip(m.h, m.d, 0.01, 0.11, 0.009, 2), seg(m.c, V(0, 0.1, 0), V(0, h, 0), 0.006, 'taper'),
    glow(star ? gem(g, [0, h + 0.015, 0], [0.04, 0.04, 0.015]) : ball(g, [0, h + 0.01, 0], [0.025, 0.025, 0.025]))];
}
function scythe(m, { h = 1.7 } = {}) {
  const out = [shaft(m.h, 0, h, 0.02), box(m.d, [0, h * 0.55, 0.06], [0.03, 0.03, 0.12]), cyl(m.h, [0, h * 0.55, 0.12], [0.03, 0.1, 0.03]), box(m.d, [0, h - 0.04, 0], [0.06, 0.07, 0.05])];
  const b = curvedBlade(m.c, 0, 0.62, 0.09, 0.012, 1.4, 7, m.g ? null : mix(m.c, '#ffffff', 0.4));
  // Lay the curved blade sideways from the top of the shaft, curling down toward +X.
  out.push(...b.map((p) => ({ ...p, at: [p.at[1] * 0.98 + 0.01, h - 0.04 - p.at[0], 0], rot: [0, 0, (p.rot?.[2] ?? 0) - Math.PI / 2] })));
  if (m.g) out.push(glow(box(m.g, [0.3, h - 0.06, 0], [0.4, 0.012, 0.016])));
  return out;
}
function saber(m) {
  const gy = 0.2;
  return [pommel(m, 0.02), ...grip(m.h, m.d, 0.015, gy, 0.016, 4), disc(m.d, [0, gy, 0], [0.09, 0.02, 0.09]),
    ...curvedBlade(m.c, gy + 0.005, 0.74, 0.045, 0.01, 0.4, 7, m.g ?? mix(m.c, '#ffffff', 0.35))];
}

const KINDS = [
  ['Sword', 'sword', (m) => sword(m), 0.12, 'A one-handed sword.', ['iron', 'steel', 'bronze', 'crystal', 'ember']],
  ['Dagger', 'dagger', (m) => sword(m, { L: 0.3, w: 0.045, hilt: 0.11, gw: 0.11, tp: 0.7 }), 0.07, 'A short dagger for quick stabs.', ['iron', 'bone', 'obsidian', 'silver', 'frost']],
  ['Greatsword', 'greatsword', (m) => sword(m, { L: 1.15, w: 0.1, hilt: 0.32, gw: 0.36, style: 'wing' }), 0.18, 'A heavy two-handed greatsword.', ['steel', 'obsidian', 'gold', 'sun', 'iron']],
  ['Axe', 'axe', (m) => axe(m), 0.25, 'A one-handed axe.', ['wood', 'stone', 'iron', 'copper', 'frost']],
  ['Battleaxe', 'battleaxe', (m) => axe(m, { h: 1.1, head: 0.24, double: true }), 0.4, 'A double-bladed battleaxe.', ['steel', 'bronze', 'obsidian', 'ember', 'bone']],
  ['Mace', 'mace', (m) => mace(m), 0.15, 'A spiked mace.', ['iron', 'stone', 'gold', 'crystal', 'thorn']],
  ['Spear', 'spear', (m) => spear(m), 0.9, 'A long spear with a tassel under the head.', ['wood', 'bronze', 'steel', 'frost', 'spirit']],
  ['Warhammer', 'hammer', (m) => hammer(m), 0.15, 'A warhammer with a spike on the back.', ['iron', 'stone', 'steel', 'ember', 'crystal']],
  ['Bow', 'bow', (m) => bow(m), 0.65, 'A curved bow with a strung cord.', ['wood', 'bone', 'thorn', 'spirit', 'gold']],
  ['Staff', 'staff', (m, i) => staff(m, { top: ['orb', 'crook', 'branch', 'gem', 'orb'][i] }), 0.8, 'A magic staff topped with a glowing focus.', ['wood', 'thorn', 'crystal', 'obsidian', 'sun']],
  ['Wand', 'wand', (m, i) => wand(m, { star: i % 2 === 1 }), 0.06, 'A short wand with a glowing tip.', ['wood', 'silver', 'crystal', 'spirit', 'bone']],
  ['Scythe', 'scythe', (m) => scythe(m), 0.5, 'A reaping scythe with a curved blade.', ['iron', 'bone', 'obsidian', 'spirit', 'thorn']],
];
const extra = [['Curved Saber', 'saber', saber, 0.1, 'A slim curved saber.', ['steel', 'gold', 'frost', 'ember', 'silver']]];
export const group = { id: 'weapons', name: 'Weapons', note: 'Swords, axes, maces, spears, bows, staffs and more, standing upright with the grip along +Y' };
export const models = [...KINDS, ...extra].flatMap(([kind, id, make, gy, desc, mats]) => mats.map((mk, i) => {
  const m = MAT[mk], name = `${NAME[mk]} ${kind}`;
  return W(name, kind, kind === 'Spear' || kind === 'Staff' || kind === 'Scythe' || kind === 'Greatsword' || kind === 'Battleaxe' || kind === 'Bow' ? 'bigItem' : 'item',
    () => make(m, i), `${desc} ${m.g ? 'Its ' + NAME[mk].toLowerCase() + ' parts glow.' : `Made of ${NAME[mk].toLowerCase()}.`}`, { category: 'weapon', material: mk, grip: [0, gy, 0] });
}));
