// Materials and gems (50): ores, ingots, cut gems, wood, stone, cloth, creature drops and spirit essences.
import { W, box, cyl, cone, ball, low, gem, disc, oct, frust, dodec, dome, slab, glow, leafy, seg, chain, V, around, each, mix } from './lib.js';

const M = (name, build, desc, info = {}) => W(name, 'Material', 'item', build, desc, { category: 'material', ...info });
// Ore lump: grey rock with coloured flecks (glowing if g).
const ore = (vein, g = false, rock = '#7a7670') => [dodec(rock, [0, 0.08, 0], [0.22, 0.17, 0.2]), dodec(mix(rock, '#000000', 0.15), [0.05, 0.06, 0.04], [0.13, 0.1, 0.12]),
  ...each(6, (i) => { const a = i * 1.1, p = gem(vein, [Math.cos(a) * 0.085, 0.07 + (i % 3) * 0.035, Math.sin(a) * 0.075], [0.05, 0.04, 0.03], [i, a, 0]); return g ? glow(p) : p; })];
const ingot = (c, n = 1) => each(n, (i) => [box(c, [0, 0.025 + i * 0.05, (i % 2) * 0.01], [0.2, 0.05, 0.08]), box(mix(c, '#ffffff', 0.25), [0, 0.051 + i * 0.05, (i % 2) * 0.01], [0.17, 0.004, 0.06])]);
const cut = (c, shape = 'gem', s = 0.06, g = true) => {
  const P = shape === 'round' ? [gem(c, [0, s * 0.35, 0], [s, s * 0.7, s]), disc(mix(c, '#ffffff', 0.3), [0, s * 0.62, 0], [s * 0.7, s * 0.08, s * 0.7])]
    : shape === 'long' ? [gem(c, [0, s * 0.3, 0], [s * 1.6, s * 0.6, s * 0.7])] : shape === 'heart' ? [gem(c, [0, s * 0.4, -s * 0.2], [s * 0.6, s * 0.8, s * 0.5]), gem(c, [0, s * 0.4, s * 0.2], [s * 0.6, s * 0.8, s * 0.5])]
    : [gem(c, [0, s * 0.5, 0], [s, s, s])];
  return g ? P.map(glow) : P;
};
const log = (bark, core, L = 0.8, r = 0.12) => [{ ...oct(bark, [0, r, 0], [r * 2, L, r * 2]), rot: [Math.PI / 2, 0, 0] }, ...[-1, 1].map((s) => ({ ...oct(core, [0, r, s * L / 2], [r * 1.8, 0.01, r * 1.8]), rot: [Math.PI / 2, 0, 0] }))];
const planks = (c, n = 5) => each(n, (i) => box(i % 2 ? mix(c, '#000000', 0.12) : c, [0, 0.015 + i * 0.03, ((i % 3) - 1) * 0.01], [0.9, 0.03, 0.14], [0, ((i % 3) - 1) * 0.04, 0]));
const bolt = (c, stripe) => [{ ...cyl(c, [0, 0.07, 0], [0.14, 0.5, 0.14]), rot: [Math.PI / 2, 0, 0] }, ...each(3, (i) => ({ ...cyl(stripe, [0, 0.07, -0.18 + i * 0.18], [0.145, 0.03, 0.145]), rot: [Math.PI / 2, 0, 0] }))];
const pile = (c, n, s, R, shape = low) => each(n, (i) => { const a = i * 2.4, r = R * Math.sqrt((i + 0.5) / n); return shape(c, [Math.cos(a) * r, s * 0.4 + (i % 3) * s * 0.25, Math.sin(a) * r], [s, s * 0.8, s], [i, a, 0]); });
const orb = (c, s = 0.1) => [slab('#5a4a3a', [0, 0.015, 0], [s * 0.8, 0.03, s * 0.8]), glow(ball(c, [0, 0.03 + s * 0.48, 0], [s, s, s]))];
const feather = (c, tip) => [seg('#f0e6d0', V(-0.12, 0.006, 0), V(0.14, 0.006, 0), 0.003, 'stick'), leafy(box(c, [0.02, 0.006, 0], [0.2, 0.004, 0.05])), leafy(box(tip, [0.12, 0.007, 0], [0.05, 0.004, 0.04]))];
const scale = (c) => [{ ...disc(c, [0, 0.01, 0], [0.12, 0.02, 0.1]) }, box(mix(c, '#ffffff', 0.3), [0, 0.021, 0], [0.08, 0.004, 0.01])];

export const group = { id: 'materials', name: 'Materials and Gems', note: 'Ores, ingots, gems, wood, stone, cloth, creature drops and essences' };
export const models = [
  M('Iron Ore', () => ore('#c9a088'), 'A lump of rock with rusty iron veins.'), M('Copper Ore', () => ore('#e08a4a'), 'Rock with bright copper veins.'),
  M('Gold Ore', () => ore('#ffd84a'), 'Rock speckled with gold.'), M('Silver Ore', () => ore('#e8eef4'), 'Rock with silver streaks.'),
  M('Crystal Ore', () => ore('#7fe2ff', true), 'Rock studded with glowing crystals.'), M('Ember Ore', () => ore('#ff8a3a', true, '#4a3a34'), 'Dark rock with glowing ember veins.'),
  M('Coal Lump', () => pile('#2a2a2e', 5, 0.08, 0.06, dodec), 'A few lumps of coal.'), M('Iron Ingot', () => ingot('#9aa3ad'), 'A bar of iron.'),
  M('Copper Ingot', () => ingot('#c87a4a'), 'A bar of copper.'), M('Gold Ingot', () => ingot('#e6b84a'), 'A heavy gold bar.'),
  M('Silver Ingot Stack', () => ingot('#dfe3e8', 3), 'A stack of three silver bars.'), M('Steel Ingot Stack', () => ingot('#cdd5dd', 4), 'A stack of four steel bars.'),
  M('Ruby', () => cut('#ff3a5a'), 'A deep red ruby.'), M('Sapphire', () => cut('#3a6aff', 'round'), 'A round blue sapphire.'),
  M('Emerald', () => cut('#3aff8a', 'long'), 'A long green emerald.'), M('Amethyst', () => cut('#b06aff'), 'A purple amethyst.'),
  M('Topaz', () => cut('#ffb83a', 'round'), 'A warm orange topaz.'), M('Diamond', () => cut('#e8f8ff', 'round', 0.05), 'A sparkling diamond.'),
  M('Heart Gem', () => cut('#ff6ab8', 'heart'), 'A pink gem shaped like a heart.'), M('Moonstone', () => cut('#c8e0ff', 'long', 0.07), 'A pale glowing moonstone.'),
  M('Spirit Shard', () => [gem('#c9a8ff', [0, 0.08, 0], [0.05, 0.16, 0.05]).at && glow(gem('#c9a8ff', [0, 0.08, 0], [0.05, 0.16, 0.05])), glow(gem('#e8e2ff', [0.03, 0.04, 0.02], [0.03, 0.09, 0.03], [0, 0, -0.5]))], 'A shard of solid spirit light.'),
  M('Oak Log', () => log('#6b4426', '#d8b880'), 'A cut oak log.'), M('Birch Log', () => log('#e8e2d8', '#e8d0a0', 0.7, 0.1), 'A white birch log.'),
  M('Spirit Log', () => [...log('#5a4a8a', '#e8e2ff'), glow(box('#c9a8ff', [0, 0.24, 0], [0.03, 0.005, 0.6]))], 'A log from a spirit tree, glowing along its grain.'),
  M('Plank Stack', () => planks('#b88a5a'), 'A stack of sawn planks.'), M('Dark Plank Stack', () => planks('#6b4426', 6), 'A stack of dark planks.'),
  M('Stone Block', () => [box('#9a9890', [0, 0.15, 0], [0.3, 0.3, 0.3]), box('#8a8880', [0, 0.15, 0], [0.31, 0.02, 0.31])], 'A cut stone block.'),
  M('Brick Stack', () => each(3, (r) => each(2, (c) => box(r % 2 ? '#b8644f' : '#cc6a52', [(c - 0.5) * 0.11, 0.035 + r * 0.068, 0], [0.105, 0.07, 0.22], [0, r * 0.05, 0]))), 'A small stack of red bricks.'),
  M('Clay Lump', () => [dome('#c97a4a', [0, 0.06, 0], [0.22, 0.12, 0.18])], 'A wet lump of clay.'), M('Sand Sack', () => [dome('#d8c49a', [0, 0.14, 0], [0.32, 0.28, 0.26]), cyl('#8a6a3a', [0, 0.3, 0], [0.06, 0.06, 0.06])], 'A sack of sand.'),
  M('Cloth Bolt', () => bolt('#c8443a', '#e6b84a'), 'A roll of red cloth.'), M('Blue Cloth Bolt', () => bolt('#4f7dbb', '#f4ecd8'), 'A roll of blue cloth.'),
  M('Silk Bolt', () => bolt('#f4f0ff', '#c9a8ff'), 'A roll of fine spider silk.'), M('Leather Hide', () => [slab('#a8703a', [0, 0.01, 0], [0.6, 0.02, 0.45]), slab('#8a5a2a', [0, 0.015, 0], [0.4, 0.02, 0.3])], 'A tanned leather hide.'),
  M('Rope Coil', () => each(3, (i) => around(10, (a) => seg('#c9a35a', V(Math.cos(a) * (0.12 - i * 0.02), 0.015 + i * 0.012, Math.sin(a) * (0.12 - i * 0.02)), V(Math.cos(a + 0.63) * (0.12 - i * 0.02), 0.015 + i * 0.012, Math.sin(a + 0.63) * (0.12 - i * 0.02)), 0.014))), 'A coil of rope.'),
  M('Wool Bundle', () => pile('#f4f0e8', 6, 0.1, 0.07, ball), 'A fluffy bundle of wool.'), M('Bone Pile', () => each(4, (i) => { const a = i * 1.3; return [seg('#f0e6d0', V(Math.cos(a) * -0.1, 0.02 + i * 0.02, Math.sin(a) * -0.1), V(Math.cos(a) * 0.1, 0.02 + i * 0.02, Math.sin(a) * 0.1), 0.016), ball('#f0e6d0', [Math.cos(a) * 0.11, 0.02 + i * 0.02, Math.sin(a) * 0.11], [0.04, 0.04, 0.04]), ball('#f0e6d0', [Math.cos(a) * -0.11, 0.02 + i * 0.02, Math.sin(a) * -0.11], [0.04, 0.04, 0.04])]; }), 'A pile of bones.'),
  M('Beast Fang', () => [{ ...cone('#f0e6d0', [0, 0.03, 0], [0.05, 0.16, 0.05]), rot: [0, 0, -1.4] }], 'A curved fang.'), M('Horn', () => chain('#d8c8a8', [V(-0.1, 0.03, 0), V(0, 0.05, 0), V(0.08, 0.1, 0), V(0.11, 0.17, 0)], 0.03, 0.008), 'A curved beast horn.'),
  M('Hawk Feather', () => feather('#8a6a4a', '#f4ecd8'), 'A brown hawk feather.'), M('Phoenix Feather', () => feather('#ff6a2a', '#ffe27a').map((p, i) => (i > 0 ? glow(p) : p)), 'A glowing fiery feather.'),
  M('Toad Slime', () => [glow(dome('#b8ff3a', [0, 0.03, 0], [0.16, 0.06, 0.14])), glow(dome('#b8ff3a', [0.08, 0.02, 0.03], [0.07, 0.04, 0.07]))], 'A glob of glowing slime.'),
  M('Beetle Shell', () => scale('#3a6a8a'), 'A shiny beetle shell plate.'), M('Dragon Scale', () => scale('#c8443a'), 'A large red scale.'),
  M('Spider Silk Ball', () => [ball('#f4f0ff', [0, 0.06, 0], [0.12, 0.12, 0.12]), ...each(3, (i) => ball('#ffffff', [0, 0.06, 0], [0.121, 0.03, 0.121], [i, 0, 0]))], 'A ball of spider silk.'),
  M('Life Essence Orb', () => orb('#86ff98'), 'An orb of glowing Life Essence.'), M('Mana Orb', () => orb('#6fd8ff'), 'An orb of pure mana.'),
  M('Spirit Essence Orb', () => orb('#c9a8ff', 0.12), 'An orb of spirit essence.'), M('Seed Pouch', () => [dome('#a8703a', [0, 0.05, 0], [0.14, 0.1, 0.12]), cyl('#6a4a2a', [0, 0.1, 0], [0.05, 0.03, 0.05]), ...pile('#c8a85a', 4, 0.02, 0.04).map((p) => ({ ...p, at: [p.at[0] + 0.09, p.at[1], p.at[2]] }))], 'A pouch of seeds with a few spilled out.'),
  M('Golden Seed', () => [glow(ball('#ffd84a', [0, 0.03, 0], [0.04, 0.06, 0.04])), leafy(cone('#86ff98', [0, 0.07, 0], [0.015, 0.03, 0.015]))], 'A rare glowing golden seed.'),
];
