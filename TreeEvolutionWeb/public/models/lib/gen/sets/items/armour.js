// Shields and armour (40): shields stand on their bottom edge leaning on a small foot; helmets, boots and gloves sit
// on the ground; chest armour and cloaks hang on a wooden armour stand.
import { MAT, NAME, glint, W, turnZ, box, cyl, cone, ball, low, gem, disc, oct, frust, pyr, dome, wedge, dodec, glow, leafy, seg, chain, V, around, each, mix } from './lib.js';

const lean = 0.12; // shields lean back this far (radians) on a small foot block
const UP = (p) => ({ ...p, rot: [0, 0, -Math.PI / 2] }); // disc, dome and oct parts turned to face +X
function shieldFace(face, rim, shape, h, w) {
  const cy = h / 2 + 0.02;
  if (shape === 'round') return [UP(disc(face, [0, cy, 0], [h, 0.04, h])), UP(disc(rim, [0, cy, 0], [h * 1.04, 0.03, h * 1.04])), UP(dome(mix(face, '#000000', 0.2), [0.03, cy, 0], [h * 0.22, 0.05, h * 0.22]))];
  if (shape === 'kite') return [box(face, [0, cy + h * 0.15, 0], [0.04, h * 0.6, w]), { ...wedge(face, [0, cy - h * 0.25 + 0.001, 0], [0.04, h * 0.5, w * 0.98]), rot: [Math.PI, 0, 0] }, box(rim, [0.012, cy, 0], [0.03, h * 0.95, w * 0.12])];
  if (shape === 'tower') return [box(face, [0, cy, 0], [0.05, h, w]), box(rim, [0, cy, 0], [0.06, h * 1.02, w * 0.08]), box(rim, [0, cy + h * 0.2, 0], [0.06, w * 0.08, w * 1.02])];
  return [UP(oct(face, [0, cy, 0], [h * 0.9, 0.05, h * 0.9])), UP(dome(rim, [0.03, cy, 0], [h * 0.35, 0.07, h * 0.35]))];
}
function shield(mk, shape, h, w, emblem) {
  const m = MAT[mk], cy = h / 2 + 0.02, face = shieldFace(m.c, m.d, shape, h, w);
  if (emblem) face.push(glint(m, (c) => gem(c, [0.035, cy + 0.02, 0], [0.03, h * 0.22, h * 0.16]), emblem));
  return [box(m.d, [-0.08, 0.03, 0], [0.16, 0.06, w * 0.5]), ...turnZ(face, lean).map((p) => ({ ...p, at: [p.at[0] + 0.0, p.at[1] + 0.01, p.at[2]] }))];
}
const S = (name, mk, shape, h, w, emblem, desc) => W(name, 'Shield', 'item', () => shield(mk, shape, h, w, emblem), desc, { category: 'shield', material: mk });

function helm(m, style) {
  const out = [dome(m.c, [0, 0.12, 0], [0.26, 0.24, 0.24]), oct(m.d, [0, 0.015, 0], [0.27, 0.03, 0.25])];
  if (style === 'horned') out.push(...[-1, 1].map((s) => chain(m.d === '#5f666e' ? '#e8dcc0' : '#e8dcc0', [V(0, 0.14, s * 0.11), V(0.02, 0.22, s * 0.2), V(0.06, 0.3, s * 0.22)], 0.025, 0.008)).flat());
  if (style === 'plume') out.push(box(m.d, [0, 0.235, 0], [0.18, 0.03, 0.02]), leafy(box('#c8443a', [-0.04, 0.29, 0], [0.22, 0.1, 0.012])));
  if (style === 'visor') out.push(box(m.d, [0.11, 0.1, 0], [0.04, 0.12, 0.2]), ...each(3, (i) => box('#1a1a1a', [0.13, 0.08 + i * 0.03, 0], [0.01, 0.008, 0.14])));
  if (style === 'crown') out.push(...around(6, (a) => glint(m, (c) => cone(c, [Math.cos(a) * 0.07, 0.2, Math.sin(a) * 0.065], [0.04, 0.08, 0.04]), m.d)));
  if (style === 'skull') out.push(...[-1, 1].map((s) => box('#1a1410', [0.1, 0.13, s * 0.05], [0.04, 0.04, 0.04])), box(m.d, [0.1, 0.06, 0], [0.06, 0.04, 0.12]));
  if (style === 'hood') out.push(cone(m.c, [-0.06, 0.2, 0], [0.12, 0.16, 0.12], [0, 0, 0.9]));
  if (style === 'circlet') return [oct(m.d, [0, 0.015, 0], [0.2, 0.03, 0.2]), glint(m, (c) => gem(c, [0.1, 0.04, 0], [0.03, 0.05, 0.03]))];
  return out;
}
const H = (name, mk, style, desc) => W(name, 'Helmet', 'item', () => helm(MAT[mk], style), desc, { category: 'armour', slot: 'head', material: mk });

// Armour stand: base, post, shoulder bar and a torso form, with the armour on it.
function stand(fn) {
  const wood = '#7a5232';
  return [box(wood, [0, 0.03, 0], [0.4, 0.06, 0.4]), cyl(wood, [0, 0.6, 0], [0.05, 1.12, 0.05]), box(wood, [0, 1.42, 0], [0.06, 0.05, 0.5]), cyl(wood, [0, 1.5, 0], [0.04, 0.14, 0.04]), ...fn()];
}
function chest(m, style) {
  const out = [frust(m.c, [0, 1.17, 0], [0.32, 0.5, 0.48]), box(m.d, [0, 0.94, 0], [0.34, 0.06, 0.46])];
  if (style !== 'robe') out.push(...[-1, 1].map((s) => dome(m.d, [0, 1.4, s * 0.25], [0.2, 0.12, 0.2])));
  if (style === 'plate') out.push(box(mix(m.c, '#ffffff', 0.2), [0.16, 1.2, 0], [0.02, 0.32, 0.2]), ...each(3, (i) => box(m.d, [0.15, 1.0 + i * 0.05, 0], [0.04, 0.02, 0.4])));
  if (style === 'chain') out.push(...each(5, (i) => box(m.d, [0.157 - (i * 0.08 + 0.08) / 0.5 * 0.048, 1.0 + i * 0.08, 0], [0.012, 0.015, 0.4])));
  if (style === 'robe') out.push(frust(m.c, [0, 0.7, 0], [0.42, 0.5, 0.52]), box(m.d, [0.16, 1.1, 0], [0.02, 0.6, 0.06]), glint(m, (c) => gem(c, [0.17, 1.3, 0], [0.02, 0.05, 0.04]), m.d));
  if (style === 'leather') out.push(box('#4a2e1c', [0.0, 1.05, 0], [0.34, 0.04, 0.5]), box('#c9a35a', [0.17, 1.05, 0], [0.02, 0.05, 0.06]));
  if (m.g && style !== 'robe') out.push(glow(gem(m.g, [0.17, 1.25, 0], [0.03, 0.08, 0.06])));
  return out;
}
const C = (name, mk, style, desc) => W(name, 'Chest Armour', 'bigItem', () => stand(() => chest(MAT[mk], style)), desc, { category: 'armour', slot: 'chest', material: mk });
function cloak(c, trim) { return stand(() => [frust(c, [-0.05, 0.95, 0], [0.18, 0.9, 0.62]), box(trim, [-0.05, 1.42, 0], [0.12, 0.06, 0.5]), glow(ball('#ffe27a', [0.03, 1.42, 0], [0.04, 0.04, 0.04]))]); }

const pair = (fn) => [-1, 1].flatMap((s) => fn(s * 0.07));
function boots(m) { return pair((z) => [box(m.c, [0.03, 0.03, z], [0.24, 0.06, 0.09]), box(m.c, [-0.03, 0.12, z], [0.1, 0.2, 0.09]), box(m.d, [-0.03, 0.21, z], [0.12, 0.03, 0.1])]); }
function gloves(m) { return pair((z) => [box(m.c, [0, 0.02, z * 1.4], [0.16, 0.04, 0.09]), box(m.d, [-0.1, 0.025, z * 1.4], [0.06, 0.05, 0.1]), ...each(4, (i) => box(m.c, [0.1, 0.015, z * 1.4 + (i - 1.5) * 0.02], [0.05, 0.025, 0.016]))]); }

export const group = { id: 'armour', name: 'Shields and Armour', note: 'Shields, helmets, chest armour on stands, cloaks, boots and gloves' };
export const models = [
  S('Wooden Round Shield', 'wood', 'round', 0.6, 0.6, '#c9a35a', 'A plank round shield with a brass centre.'),
  S('Iron Round Shield', 'iron', 'round', 0.6, 0.6, null, 'A plain iron round shield with a raised boss.'),
  S('Golden Round Shield', 'gold', 'round', 0.62, 0.62, '#ffffff', 'A polished golden round shield.'),
  S('Spirit Round Shield', 'spirit', 'round', 0.6, 0.6, '#c9a8ff', 'A pale round shield with a glowing spirit mark.'),
  S('Steel Kite Shield', 'steel', 'kite', 0.9, 0.5, '#33405a', 'A tall steel kite shield with a centre ridge.'),
  S('Bronze Kite Shield', 'bronze', 'kite', 0.85, 0.48, null, 'A bronze kite shield with a dark rim.'),
  S('Frost Kite Shield', 'frost', 'kite', 0.88, 0.5, '#a8f0ff', 'An icy kite shield with a glowing crystal.'),
  S('Oak Tower Shield', 'wood', 'tower', 1.2, 0.6, null, 'A huge oak tower shield banded with iron.'),
  S('Iron Tower Shield', 'iron', 'tower', 1.2, 0.62, '#9aa3ad', 'A full-height iron tower shield.'),
  S('Obsidian Tower Shield', 'obsidian', 'tower', 1.25, 0.62, '#c86bff', 'A black glass tower shield that glows violet.'),
  S('Copper Buckler', 'copper', 'buckler', 0.36, 0.36, null, 'A small copper buckler for parrying.'),
  S('Steel Buckler', 'steel', 'buckler', 0.34, 0.34, null, 'A small steel buckler.'),
  S('Leafguard Shield', 'thorn', 'round', 0.62, 0.62, '#b8ff6a', 'A shield of woven living leaves with a glowing seed.'),
  S('Shellback Shield', 'bone', 'round', 0.64, 0.64, '#e8a070', 'A shield cut from a great shell.'),
  S('Ember Kite Shield', 'ember', 'kite', 0.9, 0.5, '#ff8a3a', 'A charred kite shield with an ember heart.'),
  H('Leather Cap', 'wood', 'plain', 'A simple leather cap.'), H('Iron Helm', 'iron', 'visor', 'A closed iron helm with a slotted visor.'),
  H('Horned Helm', 'bronze', 'horned', 'A bronze helm with two curling horns.'), H('Plumed Helm', 'steel', 'plume', 'A steel helm with a red plume.'),
  H('Crown Helm', 'gold', 'crown', 'A golden helm ringed with crown points.'), H('Skull Helm', 'bone', 'skull', 'A helm carved from a beast skull.'),
  H('Crystal Circlet', 'crystal', 'circlet', 'A thin circlet with a glowing crystal.'), H('Spirit Hood', 'spirit', 'hood', 'A soft hood that glows faintly.'),
  C('Leather Jerkin', 'wood', 'leather', 'A leather jerkin with a belt, on an armour stand.'), C('Chainmail Shirt', 'iron', 'chain', 'A chainmail shirt on an armour stand.'),
  C('Steel Breastplate', 'steel', 'plate', 'A steel breastplate with shoulder plates, on a stand.'), C('Golden Breastplate', 'gold', 'plate', 'A gleaming golden breastplate, on a stand.'),
  C('Obsidian Plate', 'obsidian', 'plate', 'Black glass plate armour with a violet heart.'), C('Mage Robe', 'spirit', 'robe', 'A long mage robe with a glowing clasp.'),
  C('Forest Robe', 'thorn', 'robe', 'A green robe of woven leaves.'), C('Frost Plate', 'frost', 'plate', 'Pale blue plate armour with a frost crystal.'),
  W('Travel Cloak', 'Cloak', 'bigItem', () => cloak('#6a4a3a', '#4a3020'), 'A brown travel cloak with a brass clasp, on a stand.', { category: 'armour', slot: 'back' }),
  W('Royal Cloak', 'Cloak', 'bigItem', () => cloak('#8a2a3a', '#e6b84a'), 'A deep red cloak with gold trim, on a stand.', { category: 'armour', slot: 'back' }),
  W('Leather Boots', 'Boots', 'item', () => boots(MAT.wood), 'A pair of leather boots.', { category: 'armour', slot: 'feet' }),
  W('Iron Greaves', 'Boots', 'item', () => boots(MAT.iron), 'A pair of iron boots.', { category: 'armour', slot: 'feet' }),
  W('Spirit Treads', 'Boots', 'item', () => [...boots(MAT.spirit), ...[-1, 1].map((s) => glow(gem('#c9a8ff', [-0.03, 0.22, s * 0.07], [0.03, 0.03, 0.03])))], 'Light boots with glowing charms.', { category: 'armour', slot: 'feet' }),
  W('Frost Boots', 'Boots', 'item', () => boots(MAT.frost), 'Pale fur-lined frost boots.', { category: 'armour', slot: 'feet' }),
  W('Leather Gloves', 'Gloves', 'item', () => gloves(MAT.wood), 'A pair of leather gloves.', { category: 'armour', slot: 'hands' }),
  W('Steel Gauntlets', 'Gloves', 'item', () => gloves(MAT.steel), 'A pair of steel gauntlets.', { category: 'armour', slot: 'hands' }),
  W('Ember Gauntlets', 'Gloves', 'item', () => [...gloves(MAT.ember), ...[-1, 1].map((s) => glow(box('#ff8a3a', [0, 0.042, s * 0.098], [0.08, 0.006, 0.05])))], 'Charred gauntlets with glowing seams.', { category: 'armour', slot: 'hands' }),
];
