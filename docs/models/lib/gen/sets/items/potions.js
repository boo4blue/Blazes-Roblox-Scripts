// Potions and drinks (40): flasks of six shapes with glowing liquids, plus jugs, mugs and a few special bottles.
import { W, flask, box, cyl, oct, frust, ball, gem, disc, glow, wet, around, each, chain, V } from './lib.js';

const P = (name, o, desc, effect) => W(name, 'Potion', 'item', () => flask(o), desc, { category: 'potion', effect });
const L = { heal: '#ff5a6a', mana: '#4f9bff', stamina: '#7aff6a', nature: '#b8ff3a', spirit: '#c9a8ff', fire: '#ff8a3a', frost: '#a8f0ff', poison: '#9aff3a', gold: '#ffd84a', shadow: '#7a4aff', sun: '#ffe27a', sea: '#5ff0e0', rose: '#ff8ad8', earth: '#c99a5a' };
const sizes = { minor: 0.09, normal: 0.12, greater: 0.16 };
const list = [];
for (const [eff, title, word] of [['heal', 'Healing', 'heals wounds'], ['mana', 'Mana', 'restores mana'], ['stamina', 'Stamina', 'restores stamina'], ['nature', 'Nature Energy', 'refills Nature Energy']]) {
  for (const [tier, s, shape] of [['Minor', sizes.minor, 'vial'], ['', sizes.normal, 'round'], ['Greater', sizes.greater, 'heart']])
    list.push(P(`${tier ? tier + ' ' : ''}${title} Potion`, { shape, s, liquid: L[eff], cork: tier === 'Greater' ? '#e6b84a' : '#9a6a3c' }, `A ${tier ? tier.toLowerCase() + ' ' : ''}potion that ${word}.`, eff));
}
for (const [name, shape, eff, desc] of [
  ['Fire Resistance Tonic', 'tall', 'fire', 'An orange tonic that keeps the heat away.'], ['Frost Ward Elixir', 'square', 'frost', 'A pale blue elixir that keeps out the cold.'],
  ['Spirit Draught', 'cone', 'spirit', 'A violet draught that lets you see spirits.'], ['Poison Vial', 'vial', 'poison', 'A vial of bright green poison.'],
  ['Liquid Gold', 'round', 'gold', 'A rare golden liquid worth a fortune.'], ['Shadow Elixir', 'tall', 'shadow', 'A dark purple elixir that hides you in shadow.'],
  ['Sunlight Bottle', 'round', 'sun', 'A bottle of captured sunlight.'], ['Tidewater Flask', 'square', 'sea', 'Sea-green water that lets you breathe underwater.'],
  ['Love Tonic', 'heart', 'rose', 'A pink tonic that befriends shy creatures.'], ['Root Brew', 'cone', 'earth', 'A thick brown brew that makes roots grow fast.'],
  ['Growth Serum', 'vial', 'nature', 'A serum that speeds up growing.'], ['Swiftness Potion', 'tall', 'stamina', 'A potion that makes you run faster.'],
  ['Night Sight Potion', 'square', 'sea', 'A potion that lets you see in the dark.'], ['Giant Potion', 'round', 'fire', 'A potion that makes you grow huge for a while.'],
  ['Tiny Potion', 'vial', 'mana', 'A potion that shrinks you down small.'], ['Luck Elixir', 'heart', 'gold', 'A sparkling elixir of good luck.'],
  ['Ember Flask', 'cone', 'fire', 'A flask of liquid fire for throwing.'], ['Moonlight Vial', 'vial', 'spirit', 'A vial of bottled moonlight.'],
  ['Swamp Tonic', 'square', 'poison', 'A murky tonic from Old Jaw Mire that cures poison.'], ['Crystal Essence', 'tall', 'frost', 'Melted Glowdeep crystal that sharpens the mind.'],
]) list.push(P(name, { shape, s: shape === 'vial' ? 0.1 : 0.13, liquid: L[eff], glass: eff === 'shadow' ? '#b0a0d8' : '#d8f0ff' }, desc, eff));
// Drinks and containers.
const jug = (c, liq) => [oct(c, [0, 0.12, 0], [0.2, 0.24, 0.2]), frust(c, [0, 0.27, 0], [0.09, 0.08, 0.09]), ...chain(c, [V(-0.09, 0.2, 0), V(-0.15, 0.2, 0), V(-0.15, 0.08, 0), V(-0.09, 0.07, 0)], 0.015), ...(liq ? [glow(disc(liq, [0, 0.31, 0], [0.07, 0.005, 0.07]))] : [])];
const mug = (c, foam) => [oct(c, [0, 0.07, 0], [0.11, 0.14, 0.11]), ...each(2, (i) => oct('#5f666e', [0, 0.03 + i * 0.08, 0], [0.115, 0.012, 0.115])), ...chain(c, [V(0.055, 0.11, 0), V(0.09, 0.1, 0), V(0.09, 0.04, 0), V(0.055, 0.035, 0)], 0.01), ball(foam, [0, 0.14, 0], [0.11, 0.04, 0.11])];
const W2 = (name, build, desc) => W(name, 'Drink', 'item', build, desc, { category: 'drink' });
list.push(W2('Clay Water Jug', () => jug('#c97a4a'), 'A clay jug of water.'), W2('Honey Mead Jug', () => jug('#8a6a4a', '#ffd84a'), 'A jug of golden honey mead.'),
  W2('Frothy Mug', () => mug('#9a6a3c', '#f4ecd8'), 'A wooden mug with a frothy top.'), W2('Cocoa Mug', () => mug('#c8443a', '#6a3a22'), 'A red mug of hot cocoa.'),
  W2('Milk Bottle', () => [cyl('#f4f4f4', [0, 0.1, 0], [0.08, 0.2, 0.08]), frust('#f4f4f4', [0, 0.23, 0], [0.05, 0.06, 0.05]), disc('#4f7dbb', [0, 0.27, 0], [0.045, 0.015, 0.045])], 'A glass bottle of milk.'),
  W2('Spirit Wine', () => [wet(oct('#3a6a3a', [0, 0.12, 0], [0.09, 0.24, 0.09])), wet(cyl('#3a6a3a', [0, 0.29, 0], [0.035, 0.12, 0.035])), cyl('#8a2a3a', [0, 0.355, 0], [0.04, 0.03, 0.04]), glow(oct('#c9a8ff', [0, 0.1, 0], [0.07, 0.16, 0.07]))], 'A green bottle of glowing spirit wine.'),
  W2('Potion Rack', () => [box('#7a5232', [0, 0.02, 0], [0.5, 0.04, 0.16]), ...[-0.24, 0.24].map((x) => box('#7a5232', [x, 0.14, 0], [0.03, 0.28, 0.16])), box('#7a5232', [0, 0.27, 0], [0.5, 0.03, 0.16]),
    ...each(4, (i) => flask({ shape: 'vial', s: 0.11, liquid: Object.values(L)[i * 2] }).map((p) => ({ ...p, at: [p.at[0] - 0.165 + i * 0.11, p.at[1] + 0.04, p.at[2]] })))], 'A small rack holding four potion vials.'),
  W2('Cauldron Brew', () => [{ ...frust('#2f2f35', [0, 0.18, 0], [0.5, 0.32, 0.5]), rot: [Math.PI, 0, 0] }, glow(disc('#7aff6a', [0, 0.33, 0], [0.4, 0.02, 0.4])), ...around(3, (a) => cyl('#2f2f35', [Math.cos(a) * 0.17, 0.03, Math.sin(a) * 0.17], [0.05, 0.08, 0.05])), ...[0, 1, 2].map((i) => glow(ball('#b8ff6a', [-0.08 + i * 0.08, 0.345, i * 0.03 - 0.03], [0.04, 0.04, 0.04])))], 'A small black cauldron of bubbling green brew.'));
export const group = { id: 'potions', name: 'Potions and Drinks', note: 'Glowing potions in many bottle shapes, drinks and brewing gear' };
export const models = list;
