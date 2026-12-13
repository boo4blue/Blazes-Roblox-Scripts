// Loot and treasure (40): chests, coins, jewellery, keys, scrolls, books, maps, relics, trophies and containers.
import { W, box, cyl, cone, ball, low, gem, disc, oct, frust, dodec, dome, pyr, wedge, slab, glow, leafy, seg, chain, V, around, each, mix } from './lib.js';

const L = (name, build, desc, info = {}) => W(name, 'Loot', 'item', build, desc, { category: 'loot', ...info });
const BL = (name, build, desc, info = {}) => W(name, 'Loot', 'bigItem', build, desc, { category: 'loot', ...info });
function chest({ w = 0.7, d = 0.45, h = 0.4, wood = '#8a5a32', band = '#5f666e', lock = '#e6b84a', open = false, fill = null, gl = null }) {
  const out = [box(wood, [0, h * 0.35, 0], [w, h * 0.7, d]), ...[-w * 0.36, 0, w * 0.36].map((x) => box(band, [x, h * 0.35, 0], [0.04, h * 0.72, d * 1.02])),
    box(band, [0, 0.02, 0], [w * 1.02, 0.04, d * 1.02])];
  if (open) {
    out.push({ ...box(wood, [0, h * 0.7 + d * 0.45, -d * 0.5 - 0.02], [w, d * 0.9, 0.05]), rot: [-0.25, 0, 0] });
    out.push(...(fill ?? []).map((p) => ({ ...p, at: [p.at[0], p.at[1] + h * 0.6, p.at[2]] })));
  } else out.push({ ...cyl(wood, [0, h * 0.7, 0], [d, w, d]), rot: [0, 0, Math.PI / 2] }, ...[-w * 0.36, w * 0.36].map((x) => ({ ...cyl(band, [x, h * 0.7, 0], [d * 1.02, 0.04, d * 1.02]), rot: [0, 0, Math.PI / 2] })));
  out.push(box(lock, [0, h * 0.62, d * 0.51], [0.08, 0.1, 0.03]));
  if (gl) out.push(glow(box(gl, [0, h * 0.7 + 0.002, 0], [w * 0.9, 0.012, d * 0.02 + 0.01])));
  return out;
}
const coins = (n, R, c = '#ffd84a') => each(n, (i) => { const a = i * 2.4, r = R * Math.sqrt((i + 0.5) / n); return disc(c, [Math.cos(a) * r, 0.006 + Math.max(0, (R - r) * 0.5) + (i % 4) * 0.004, Math.sin(a) * r], [0.04, 0.008, 0.04], [(i % 3) * 0.2, 0, (i % 5) * 0.15]); });
const coinMound = (R, c) => [dome(c, [0, R * 0.25, 0], [R * 2, R * 0.5, R * 2]), ...coins(18, R * 0.95, mix(c, '#ffffff', 0.15))];
const crown = (c, gemC, n = 6) => [oct(c, [0, 0.03, 0], [0.2, 0.06, 0.2]), ...around(n, (a, i) => cone(c, [Math.cos(a) * 0.09, 0.09, Math.sin(a) * 0.09], [0.04, 0.08, 0.04])), ...around(n, (a) => glow(gem(gemC, [Math.cos(a + 0.5) * 0.1, 0.03, Math.sin(a + 0.5) * 0.1], [0.025, 0.03, 0.025])))];
const ring = (c, gemC) => [...around(8, (a) => seg(c, V(0, 0.022 + Math.sin(a) * 0.02, Math.cos(a) * 0.02), V(0, 0.022 + Math.sin(a + 0.785) * 0.02, Math.cos(a + 0.785) * 0.02), 0.005)), glow(gem(gemC, [0, 0.048, 0], [0.018, 0.018, 0.018]))];
const amulet = (c, gemC) => [...around(12, (a) => seg(c, V(Math.cos(a) * 0.1, 0.003, Math.sin(a) * 0.1), V(Math.cos(a + 0.52) * 0.1, 0.003, Math.sin(a + 0.52) * 0.1), 0.003)), disc(c, [0.12, 0.006, 0], [0.06, 0.012, 0.06]), glow(gem(gemC, [0.12, 0.016, 0], [0.035, 0.02, 0.035]))];
const key = (c, gl) => [...around(8, (a) => seg(c, V(-0.07 + Math.cos(a) * 0.025, 0.006, Math.sin(a) * 0.025), V(-0.07 + Math.cos(a + 0.785) * 0.025, 0.006, Math.sin(a + 0.785) * 0.025), 0.006)), box(c, [0.02, 0.006, 0], [0.13, 0.012, 0.014]), box(c, [0.065, 0.006, 0.018], [0.015, 0.012, 0.03]), box(c, [0.04, 0.006, 0.015], [0.012, 0.012, 0.025]), ...(gl ? [glow(gem(gl, [-0.07, 0.01, 0], [0.02, 0.02, 0.02]))] : [])];
const scroll = (paper, tie, open = false) => open ? [box(paper, [0, 0.003, 0], [0.24, 0.006, 0.3]), ...[-1, 1].map((s) => ({ ...cyl(mix(paper, '#000000', 0.1), [0, 0.02, s * 0.15], [0.04, 0.26, 0.04]), rot: [0, 0, Math.PI / 2] })), ...each(5, (i) => box('#5a4a3a', [0, 0.007, -0.08 + i * 0.04], [0.16, 0.002, 0.01]))]
  : [{ ...cyl(paper, [0, 0.025, 0], [0.05, 0.26, 0.05]), rot: [0, 0, Math.PI / 2] }, { ...cyl(tie, [0, 0.025, 0], [0.054, 0.02, 0.054]), rot: [0, 0, Math.PI / 2] }];
const book = (c, page = '#f4ecd8', th = 0.05, gl = null) => [box(c, [0, th / 2, 0], [0.2, th, 0.15]), box(page, [0.006, th / 2, 0], [0.19, th * 0.8, 0.152]), box(mix(c, '#000000', 0.3), [-0.1, th / 2, 0], [0.012, th * 1.02, 0.152]), ...(gl ? [glow(gem(gl, [0, th, 0], [0.04, 0.012, 0.04]))] : [])];
const bookStack = (cs) => cs.flatMap((c, i) => book(c, '#f4ecd8', 0.045).map((p) => ({ ...p, at: [p.at[0] + (i % 2) * 0.01, p.at[1] + i * 0.045, p.at[2]], rot: [0, i * 0.2, 0] })));
const idol = (c, gl, s = 1) => [box(mix(c, '#000000', 0.2), [0, 0.03 * s, 0], [0.12 * s, 0.06 * s, 0.12 * s]), frust(c, [0, 0.14 * s, 0], [0.09 * s, 0.16 * s, 0.09 * s]), dodec(c, [0, 0.26 * s, 0], [0.11 * s, 0.11 * s, 0.11 * s]),
  ...[-1, 1].map((z) => glow(box(gl, [0.05 * s, 0.27 * s, z * 0.022 * s], [0.012 * s, 0.018 * s, 0.018 * s])))];
const trophy = (c) => [box('#5a3a22', [0, 0.03, 0], [0.14, 0.06, 0.14]), cyl(c, [0, 0.1, 0], [0.03, 0.1, 0.03]), { ...frust(c, [0, 0.2, 0], [0.14, 0.12, 0.14]), rot: [Math.PI, 0, 0] }, ...[-1, 1].map((s) => chain(c, [V(0, 0.24, s * 0.06), V(0, 0.24, s * 0.11), V(0, 0.18, s * 0.1), V(0, 0.16, s * 0.05)], 0.008)).flat()];
const sack = (c, tie, fill) => [dome(c, [0, 0.16, 0], [0.36, 0.32, 0.32]), frust(c, [0, 0.34, 0], [0.12, 0.08, 0.12]), cyl(tie, [0, 0.31, 0], [0.13, 0.02, 0.13]), ...(fill ?? [])];
const urn = (c, band, gl) => [frust(c, [0, 0.04, 0], [0.16, 0.08, 0.16]), ball(c, [0, 0.2, 0], [0.3, 0.32, 0.3]), frust(c, [0, 0.38, 0], [0.13, 0.08, 0.13]), oct(band, [0, 0.2, 0], [0.305, 0.04, 0.305]), ...(gl ? [glow(oct(gl, [0, 0.42, 0], [0.11, 0.01, 0.11]))] : [])];

export const group = { id: 'loot', name: 'Loot and Treasure', note: 'Chests, coins, jewellery, keys, scrolls, books, relics, trophies and sacks' };
export const models = [
  BL('Wooden Chest', () => chest({}), 'A sturdy wooden chest with iron bands.'), BL('Open Treasure Chest', () => chest({ open: true, fill: coinMound(0.25, '#ffd84a') }), 'An open chest heaped with gold coins.'),
  BL('Golden Chest', () => chest({ wood: '#e6b84a', band: '#a87a22', lock: '#ff3a5a' }), 'A golden chest with a ruby lock.'), BL('Spirit Chest', () => chest({ wood: '#5a4a8a', band: '#e8e2ff', lock: '#c9a8ff', gl: '#c9a8ff' }), 'A violet chest sealed with spirit light.'),
  BL('Frost Chest', () => chest({ wood: '#cfeefc', band: '#7fb3d0', lock: '#a8f0ff', gl: '#a8f0ff' }), 'An icy chest that glows pale blue.'), L('Small Lockbox', () => chest({ w: 0.3, d: 0.2, h: 0.18, wood: '#5f666e', band: '#3a3f48' }), 'A small iron lockbox.'),
  BL('Pirate Chest', () => chest({ w: 0.8, d: 0.5, h: 0.45, wood: '#5a3a22', band: '#c9a35a', open: true, fill: [...coinMound(0.28, '#ffd84a'), glow(gem('#ff3a5a', [0.1, 0.11, 0.05], [0.06, 0.06, 0.06]))] }), 'An open sea chest of coins and gems.'),
  L('Gold Coin', () => [disc('#ffd84a', [0, 0.005, 0], [0.04, 0.01, 0.04])], 'A single gold coin.'), L('Coin Stack', () => each(8, (i) => disc('#ffd84a', [(i % 2) * 0.003, 0.005 + i * 0.01, 0], [0.04, 0.01, 0.04])), 'A short stack of gold coins.'),
  L('Coin Pile', () => coinMound(0.15, '#ffd84a'), 'A heap of gold coins.'), L('Silver Coin Pile', () => coinMound(0.13, '#dfe3e8'), 'A heap of silver coins.'),
  L('Coin Pouch', () => sack('#8a5a32', '#c9a35a', coins(5, 0.05).map((p) => ({ ...p, at: [p.at[0] + 0.22, p.at[1], p.at[2]] }))).map((p, i) => (i < 3 ? { ...p, at: [p.at[0], p.at[1] * 0.5, p.at[2]], size: [p.size[0] * 0.5, p.size[1] * 0.5, p.size[2] * 0.5] } : p)), 'A leather pouch with coins spilling out.'),
  L('Golden Crown', () => crown('#e6b84a', '#ff3a5a'), 'A golden crown set with rubies.'), L('Silver Crown', () => crown('#dfe3e8', '#3a6aff', 5), 'A silver crown with sapphires.'),
  L('Spirit Crown', () => crown('#e8e2ff', '#c9a8ff', 8), 'A pale crown with glowing spirit gems.'), L('Ruby Ring', () => ring('#e6b84a', '#ff3a5a'), 'A gold ring with a ruby.'),
  L('Emerald Ring', () => ring('#dfe3e8', '#3aff8a'), 'A silver ring with an emerald.'), L('Moon Amulet', () => amulet('#dfe3e8', '#c8e0ff'), 'A silver amulet with a moonstone.'),
  L('Sun Amulet', () => amulet('#e6b84a', '#ffe27a'), 'A gold amulet with a glowing sun stone.'), L('Brass Key', () => key('#c9a35a'), 'A plain brass key.'),
  L('Skeleton Key', () => key('#5f666e'), 'An old iron skeleton key.'), L('Spirit Key', () => key('#e8e2ff', '#c9a8ff'), 'A key that glows violet.'),
  L('Rolled Scroll', () => scroll('#f4e8c8', '#c8443a'), 'A rolled scroll tied with red ribbon.'), L('Open Scroll', () => scroll('#f4e8c8', '#c8443a', true), 'An open scroll covered in writing.'),
  L('Spell Scroll', () => [...scroll('#e8e2ff', '#5a4a8a'), glow({ ...cyl('#c9a8ff', [0, 0.025, 0], [0.051, 0.12, 0.051]), rot: [0, 0, Math.PI / 2] })], 'A glowing spell scroll.'), L('Treasure Map', () => [box('#e8d0a0', [0, 0.003, 0], [0.4, 0.006, 0.3]), ...each(4, (i) => box('#8a6a4a', [-0.12 + i * 0.07, 0.007, -0.05 + (i % 2) * 0.06], [0.06, 0.002, 0.01], [0, i, 0])), box('#c8203a', [0.1, 0.007, 0.06], [0.04, 0.002, 0.008], [0, 0.785, 0]), box('#c8203a', [0.1, 0.007, 0.06], [0.04, 0.002, 0.008], [0, -0.785, 0])], 'An old map with a red X.'),
  L('Leather Book', () => book('#7a4a2a'), 'A leather-bound book.'), L('Spell Book', () => book('#4a2a6a', '#f4ecd8', 0.07, '#c9a8ff'), 'A thick spell book with a glowing gem.'),
  L('Nature Tome', () => book('#3a6a3a', '#f4ecd8', 0.08, '#86ff98'), 'A green tome of nature magic.'), L('Book Stack', () => bookStack(['#8a2a3a', '#3a4a8a', '#4a6a3a', '#7a4a2a']), 'A stack of four books.'),
  L('Stone Idol', () => idol('#8a8a80', '#86ff98'), 'A small stone idol with glowing eyes.'), L('Golden Idol', () => idol('#e6b84a', '#ff3a5a', 1.2), 'A golden idol with ruby eyes.'),
  L('Obsidian Idol', () => idol('#2d2838', '#c86bff'), 'A black glass idol with violet eyes.'), L('Gold Trophy', () => trophy('#e6b84a'), 'A gold trophy cup.'),
  L('Silver Trophy', () => trophy('#dfe3e8'), 'A silver trophy cup.'), BL('Loot Sack', () => sack('#c9a06a', '#6a4a2a'), 'A bulging cloth sack.'),
  BL('Gem Sack', () => sack('#5a3a6a', '#e6b84a', [glow(gem('#3aff8a', [0.18, 0.04, 0.05], [0.06, 0.06, 0.06])), glow(gem('#ff3a5a', [0.2, 0.03, -0.06], [0.05, 0.05, 0.05]))]), 'A purple sack with gems spilling out.'),
  BL('Ancient Urn', () => urn('#c97a4a', '#4a2a1c'), 'A clay urn with a dark band.'), BL('Spirit Urn', () => urn('#e8e2ff', '#5a4a8a', '#c9a8ff'), 'A pale urn holding spirit light.'),
  BL('Golden Urn', () => urn('#e6b84a', '#a87a22'), 'A tall golden urn.'),
];
