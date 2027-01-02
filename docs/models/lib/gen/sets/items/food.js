// Food (50): fruit, vegetables, bread, meals and treats. Everything rests on the ground at its real size.
import { W, box, cyl, cone, ball, low, gem, disc, oct, frust, dome, wedge, blade, glow, leafy, seg, chain, V, around, each, mix } from './lib.js';

const F = (name, build, desc, info = {}) => W(name, 'Food', 'item', build, desc, { category: 'food', ...info });
const stem = (y, c = '#5a3a22') => cyl(c, [0, y, 0], [0.008, 0.03, 0.008]);
const fruit = (c, s, { leafC = '#5fa36a', squash = 1, stemOn = true } = {}) => [ball(c, [0, s * 0.5 * squash, 0], [s, s * squash, s]), ...(stemOn ? [stem(s * squash + 0.005), leafy(box(leafC, [0.015, s * squash + 0.012, 0], [0.03, 0.004, 0.015], [0, 0, 0.3]))] : [])];
const plate = (c = '#f4ecd8', r = 0.24) => [disc(c, [0, 0.01, 0], [r, 0.02, r]), disc(mix(c, '#000000', 0.1), [0, 0.021, 0], [r * 0.7, 0.004, r * 0.7])];
const bowl = (c = '#c97a4a', r = 0.18) => [{ ...frust(c, [0, 0.04, 0], [r, 0.08, r]), rot: [Math.PI, 0, 0] }];
const onPlate = (parts, y = 0.02) => parts.map((p) => ({ ...p, at: [p.at[0], p.at[1] + y, p.at[2]] }));
const bunch = (c, n, s, R) => each(n, (i) => { const a = i * 2.4, r = R * Math.sqrt((i + 0.5) / n); return low(c, [Math.cos(a) * r, s * 0.5 + (i % 3) * s * 0.3, Math.sin(a) * r], [s, s, s]); });
const loaf = (c, L, w, h) => [ball(c, [0, h * 0.5, 0], [L, h, w]), ...each(3, (i) => box(mix(c, '#ffffff', 0.25), [-L * 0.25 + i * L * 0.25, h * 0.95, 0], [0.01, 0.006, w * 0.6], [0, 0.4, 0]))];
const fish = (c, L) => [ball(c, [0, L * 0.12, 0], [L, L * 0.24, L * 0.14]), cone(c, [-L * 0.55, L * 0.12, 0], [L * 0.04, L * 0.25, L * 0.2], [0, 0, Math.PI / 2]), ball('#1a1a1a', [L * 0.35, L * 0.15, L * 0.065], [L * 0.04, L * 0.04, L * 0.02])];
const meat = () => [ball('#a8503a', [0.02, 0.06, 0], [0.18, 0.11, 0.13]), ball('#7a3a2a', [0.02, 0.06, 0], [0.16, 0.12, 0.12]), seg('#f0e6d0', V(-0.07, 0.04, 0), V(-0.17, 0.03, 0), 0.016), ball('#f0e6d0', [-0.18, 0.03, 0.015], [0.04, 0.04, 0.04]), ball('#f0e6d0', [-0.18, 0.03, -0.015], [0.04, 0.04, 0.04])];
const skewer = (cs) => [seg('#c9a35a', V(-0.15, 0.03, 0), V(0.15, 0.03, 0), 0.004, 'stick'), ...cs.map((c, i) => low(c, [-0.09 + i * 0.06, 0.03, 0], [0.045, 0.045, 0.045]))];
const cake = (c, top, layers = 2, r = 0.24) => [...each(layers, (i) => oct(i % 2 ? '#f4ecd8' : c, [0, 0.04 + i * 0.07, 0], [r, 0.075, r])), oct(top, [0, layers * 0.07 + 0.012, 0], [r * 1.02, 0.02, r * 1.02]),
  ...around(6, (a) => ball('#e04a5a', [Math.cos(a) * r * 0.35, layers * 0.07 + 0.03, Math.sin(a) * r * 0.35], [0.03, 0.03, 0.03]))];
const pie = (c, crust = '#d8a05a') => [frust(crust, [0, 0.03, 0], [0.26, 0.06, 0.26]), disc(c, [0, 0.055, 0], [0.22, 0.012, 0.22]), ...each(4, (i) => box(crust, [0, 0.062, -0.09 + i * 0.06], [0.22, 0.008, 0.015])), ...each(4, (i) => box(crust, [-0.09 + i * 0.06, 0.066, 0], [0.015, 0.008, 0.22]))];
const jar = (c, lid = '#c8443a') => [cyl('#d8f0ff', [0, 0.07, 0], [0.1, 0.14, 0.1]).shape && { ...cyl(c, [0, 0.07, 0], [0.1, 0.14, 0.1]) }, oct(lid, [0, 0.15, 0], [0.11, 0.025, 0.11]), box('#f4ecd8', [0.051, 0.07, 0], [0.005, 0.05, 0.05])];
const mushroom = (cap, s = 0.06) => [cyl('#f0e6d0', [0, s * 0.4, 0], [s * 0.35, s * 0.8, s * 0.35]), dome(cap, [0, s * 0.85, 0], [s * 1.1, s * 0.5, s * 1.1])];
const basketOf = (fill) => [{ ...frust('#b5873e', [0, 0.08, 0], [0.3, 0.16, 0.3]), rot: [Math.PI, 0, 0] }, ...each(3, (i) => oct('#8a6a3a', [0, 0.03 + i * 0.05, 0], [0.27 + i * 0.02, 0.012, 0.27 + i * 0.02])),
  ...chain('#8a6a3a', [V(0, 0.15, -0.14), V(0, 0.28, -0.08), V(0, 0.31, 0), V(0, 0.28, 0.08), V(0, 0.15, 0.14)], 0.01), ...fill.map((p) => ({ ...p, at: [p.at[0], p.at[1] + 0.11, p.at[2]] }))];

export const group = { id: 'food', name: 'Food', note: 'Fruit, vegetables, bread, meals, sweets and baskets of produce' };
export const models = [
  F('Red Apple', () => fruit('#d8403a', 0.08), 'A shiny red apple.'), F('Green Apple', () => fruit('#8ad04a', 0.08), 'A crisp green apple.'),
  F('Pear', () => [ball('#c8d84a', [0, 0.035, 0], [0.07, 0.07, 0.07]), ball('#c8d84a', [0, 0.075, 0], [0.045, 0.06, 0.045]), stem(0.11)], 'A ripe pear.'),
  F('Orange', () => fruit('#ff9a2a', 0.08, { squash: 0.95 }), 'A round orange.'), F('Peach', () => fruit('#ffb08a', 0.075), 'A soft peach.'),
  F('Plum', () => fruit('#7a3a8a', 0.06), 'A purple plum.'), F('Lemon', () => [ball('#ffe24a', [0, 0.035, 0], [0.09, 0.065, 0.065]), cone('#ffe24a', [0.05, 0.035, 0], [0.02, 0.02, 0.02], [0, 0, -Math.PI / 2])], 'A bright lemon.'),
  F('Banana Bunch', () => each(4, (i) => chain('#ffe04a', [V(-0.1, 0.02 + i * 0.012, (i - 1.5) * 0.025), V(0, 0.035 + i * 0.012, (i - 1.5) * 0.03), V(0.1, 0.06 + i * 0.01, (i - 1.5) * 0.035)], 0.018, 0.012)), 'A bunch of four bananas.'),
  F('Grape Bunch', () => [...bunch('#7a4aa8', 14, 0.025, 0.04), stem(0.05)], 'A bunch of purple grapes.'), F('Strawberry', () => [cone('#e0303a', [0, 0.025, 0], [0.04, 0.05, 0.04], [Math.PI, 0, 0]), leafy(box('#4f9a3a', [0, 0.05, 0], [0.04, 0.006, 0.04]))], 'A juicy strawberry.'),
  F('Blueberry Pile', () => bunch('#3a4ab8', 18, 0.015, 0.06), 'A little pile of blueberries.'), F('Glowberry Cluster', () => bunch('#86ff98', 12, 0.02, 0.05).map(glow), 'Glowing berries that restore Nature Energy.', { effect: 'nature' }),
  F('Watermelon', () => [ball('#3a8a3a', [0, 0.13, 0], [0.34, 0.26, 0.26]), ...each(5, (i) => box('#2a6a2a', [0, 0.13, 0], [0.34, 0.262, 0.03], [i * 0.6, 0, 0]))], 'A big striped watermelon.'),
  F('Melon Slice', () => [wedge('#3a8a3a', [0, 0.05, 0], [0.2, 0.1, 0.05]), wedge('#ff5a5a', [0, 0.06, 0], [0.19, 0.09, 0.042])], 'A slice of watermelon.'),
  F('Pumpkin', () => [ball('#ff8a2a', [0, 0.11, 0], [0.2, 0.22, 0.2]), ...around(6, (a) => ball('#ff8a2a', [Math.cos(a) * 0.07, 0.11, Math.sin(a) * 0.07], [0.15, 0.22, 0.15])), cyl('#5a7a2a', [0, 0.23, 0], [0.03, 0.06, 0.03])], 'A round orange pumpkin.'),
  F('Carrot Bunch', () => [...each(3, (i) => cone('#ff8a2a', [0, 0.02, (i - 1) * 0.04], [0.035, 0.16, 0.035], [0, 0, -Math.PI / 2 + 0.1])), ...each(3, (i) => leafy(blade('#5fa36a', [-0.11, 0.04, (i - 1) * 0.04], [0.02, 0.1, 0.02], [0, 0, Math.PI / 2 - 0.4])))], 'Three carrots with their tops.'),
  F('Potato Pile', () => bunch('#c9a06a', 6, 0.06, 0.06).map((p) => ({ ...p, shape: 'low' })), 'A pile of potatoes.'), F('Turnip', () => [ball('#f0e0f0', [0, 0.04, 0], [0.08, 0.08, 0.08]), ball('#a84ac8', [0, 0.065, 0], [0.07, 0.04, 0.07]), ...each(3, (i) => leafy(blade('#5fa36a', [0, 0.12, 0], [0.02, 0.1, 0.02], [(i - 1) * 0.4, 0, 0.2])))], 'A purple-topped turnip.'),
  F('Corn Cob', () => [{ ...oct('#ffd84a', [0, 0.03, 0], [0.06, 0.2, 0.06]), rot: [0, 0, Math.PI / 2] }, ...[-1, 1].map((s) => leafy({ ...box('#9ad04a', [-0.04, 0.03, s * 0.025], [0.006, 0.2, 0.05]), rot: [0, s * 0.3, Math.PI / 2] }))], 'An ear of yellow corn.'),
  F('Cabbage', () => [ball('#8ad06a', [0, 0.08, 0], [0.16, 0.15, 0.16]), ...around(5, (a) => leafy(ball('#6ab04a', [Math.cos(a) * 0.05, 0.06, Math.sin(a) * 0.05], [0.12, 0.08, 0.12])))], 'A leafy green cabbage.'),
  F('Red Mushroom', () => mushroom('#e0403a'), 'A red-capped mushroom.'), F('Glowcap Mushroom', () => [cyl('#f0e6d0', [0, 0.025, 0], [0.02, 0.05, 0.02]), glow(dome('#86ff98', [0, 0.05, 0], [0.07, 0.03, 0.07]))], 'A glowing glowcap mushroom.', { effect: 'nature' }),
  F('Bread Loaf', () => loaf('#c98a4a', 0.28, 0.13, 0.1), 'A crusty loaf of bread.'), F('Baguette', () => loaf('#d8a05a', 0.5, 0.07, 0.065), 'A long thin loaf.'),
  F('Round Bread', () => [dome('#b8783a', [0, 0.05, 0], [0.2, 0.1, 0.2]), box('#e8c890', [0, 0.098, 0], [0.12, 0.006, 0.012]), box('#e8c890', [0, 0.098, 0], [0.012, 0.006, 0.12])], 'A round country loaf.'),
  F('Cheese Wheel', () => [oct('#ffd86a', [0, 0.05, 0], [0.3, 0.1, 0.3]), oct('#e8b84a', [0, 0.05, 0], [0.305, 0.06, 0.305])], 'A whole wheel of cheese.'),
  F('Cheese Wedge', () => [wedge('#ffd86a', [0, 0.04, 0], [0.14, 0.08, 0.1]), ...[[0.02, 0.02], [0.02, -0.02], [0.045, 0]].map(([y, z]) => ball('#e8b84a', [0.071, y, z], [0.008, 0.018, 0.018]))], 'A wedge of holey cheese.'),
  F('Roast Drumstick', () => meat(), 'A roasted meat drumstick.'), F('Ham', () => [ball('#e07a6a', [0, 0.09, 0], [0.3, 0.18, 0.2]), ball('#b8503a', [0, 0.09, 0], [0.28, 0.19, 0.19]), seg('#f0e6d0', V(-0.14, 0.09, 0), V(-0.24, 0.12, 0), 0.02)], 'A whole glazed ham.'),
  F('Raw Fish', () => fish('#7ab0c8', 0.3), 'A fresh silver fish.'), F('Grilled Fish', () => [...plate(), ...onPlate(fish('#b8783a', 0.28))], 'A grilled fish on a plate.'),
  F('Golden Carp', () => fish('#ffb84a', 0.34), 'A rare golden carp.'), F('Fried Egg', () => [disc('#ffffff', [0, 0.005, 0], [0.12, 0.01, 0.1]), dome('#ffc83a', [0.01, 0.012, 0], [0.04, 0.02, 0.04])], 'A fried egg.'),
  F('Egg Basket', () => basketOf(bunch('#f4ecd8', 6, 0.05, 0.06)), 'A basket of eggs.'), F('Apple Basket', () => basketOf(bunch('#d8403a', 7, 0.07, 0.07)), 'A basket full of red apples.'),
  F('Berry Basket', () => basketOf(bunch('#5a3ab8', 16, 0.03, 0.09)), 'A basket of mixed berries.'), F('Vegetable Basket', () => basketOf([...bunch('#ff8a2a', 4, 0.05, 0.05), ...bunch('#8ad06a', 3, 0.07, 0.05).map((p) => ({ ...p, at: [p.at[0] + 0.03, p.at[1], p.at[2] - 0.03] }))]), 'A basket of carrots and greens.'),
  F('Soup Bowl', () => [...bowl(), glow(disc('#e8a050', [0, 0.075, 0], [0.16, 0.006, 0.16])).slot && disc('#e8a050', [0, 0.075, 0], [0.16, 0.006, 0.16]), seg('#b5873e', V(0.03, 0.07, 0), V(0.12, 0.13, 0.02), 0.008)], 'A bowl of warm soup with a spoon.'),
  F('Rice Bowl', () => [...bowl('#f4f4f4'), dome('#ffffff', [0, 0.08, 0], [0.15, 0.05, 0.15]), ...[0, 1].map((i) => seg('#7a5232', V(-0.02 + i * 0.03, 0.09, -0.05), V(0.0 + i * 0.03, 0.12, 0.12), 0.005))], 'A bowl of rice with chopsticks.'),
  F('Stew Pot', () => [{ ...frust('#3a3a3a', [0, 0.1, 0], [0.3, 0.2, 0.3]), rot: [Math.PI, 0, 0] }, disc('#8a4a2a', [0, 0.19, 0], [0.26, 0.01, 0.26]), ...bunch('#ff8a2a', 4, 0.04, 0.06).map((p) => ({ ...p, at: [p.at[0], 0.19, p.at[2]] }))], 'A pot of meaty stew.'),
  F('Meat Skewer', () => skewer(['#a8503a', '#ff8a2a', '#a8503a', '#5fa36a']), 'Grilled meat and vegetables on a stick.'), F('Mushroom Skewer', () => skewer(['#e8d6b0', '#c88a5a', '#e8d6b0', '#c88a5a']), 'Roasted mushrooms on a stick.'),
  F('Berry Pie', () => pie('#6a2a6a'), 'A lattice pie full of berries.'), F('Apple Pie', () => pie('#d8a04a'), 'A golden apple pie.'),
  F('Strawberry Cake', () => cake('#ff9ab8', '#ffffff'), 'A two-layer strawberry cake.'), F('Chocolate Cake', () => cake('#6a3a22', '#4a2a18', 3, 0.22), 'A tall chocolate cake.'),
  F('Honey Jar', () => [cyl('#ffb82a', [0, 0.07, 0], [0.1, 0.14, 0.1]), oct('#e8c890', [0, 0.15, 0], [0.11, 0.025, 0.11]), box('#f4ecd8', [0.045, 0.07, 0], [0.006, 0.05, 0.05])], 'A jar of golden honey.'),
  F('Jam Jar', () => [cyl('#c8203a', [0, 0.06, 0], [0.09, 0.12, 0.09]), oct('#f4ecd8', [0, 0.13, 0], [0.1, 0.025, 0.1]), oct('#c8443a', [0, 0.143, 0], [0.07, 0.01, 0.07])], 'A jar of red jam.'),
  F('Cookie Plate', () => [...plate(), ...onPlate(each(5, (i) => disc('#c9904a', [Math.cos(i * 1.26) * 0.06, 0.01, Math.sin(i * 1.26) * 0.06], [0.06, 0.012, 0.06])))], 'A plate of cookies.'),
  F('Candy Swirl', () => [seg('#f4f4f4', V(0, 0, 0), V(0, 0.18, 0), 0.006, 'stick'), disc('#ff6ab8', [0, 0.22, 0], [0.1, 0.02, 0.1], [Math.PI / 2, 0, 0]), disc('#ffffff', [0, 0.22, 0.002], [0.06, 0.021, 0.06], [Math.PI / 2, 0, 0])], 'A swirly lollipop on a stick.'),
];
