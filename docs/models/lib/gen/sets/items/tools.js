// Tools (40): farming, mining, crafting, fishing, light and household tools. Long tools stand upright on their head or butt.
import { MAT, W, box, cyl, cone, ball, low, gem, disc, oct, frust, pyr, dome, wedge, ramp, stick, glow, leafy, wet, seg, chain, shaft, grip, V, around, each, mix } from './lib.js';

const wood = '#9a6a3c', dark = '#5a3a22', iron = '#9aa3ad', ironD = '#5f666e';
const T = (name, kind, cls, build, desc, gripY) => W(name, kind, cls, build, desc, { category: 'tool', ...(gripY ? { grip: [0, gripY, 0] } : {}) });
const pick = (m, h = 0.8) => [shaft(wood, 0, h, 0.018), box(m.d, [0, h - 0.05, 0], [0.05, 0.08, 0.045]),
  ...[-1, 1].map((s) => seg(m.c, V(0, h - 0.04, 0), V(s * 0.22, h - 0.1, 0), 0.02, 'taper')), ...(m.g ? [glow(gem(m.g, [0, h - 0.05, 0.025], [0.03, 0.04, 0.02]))] : [])];
const shovel = (c, h = 1.0, square = false) => [box(c, [0, 0.13, 0], [0.2, 0.26, 0.02]), ...(square ? [] : [pyr(c, [0, 0.0 + 0.03, 0], [0.2, 0.06, 0.02], [Math.PI, 0, 0])]),
  box(ironD, [0, 0.27, 0], [0.06, 0.06, 0.035]), shaft(wood, 0.28, h, 0.017), box(dark, [0, h + 0.02, 0], [0.12, 0.035, 0.035])].map((p, i) => (i === 0 && !square ? { ...p, at: [0, 0.16, 0], size: [0.2, 0.22, 0.02] } : p));
const hoe = (h = 1.2) => [shaft(wood, 0, h, 0.016), box(iron, [0.06, h - 0.02, 0], [0.14, 0.03, 0.1]), box(iron, [0.12, h - 0.08, 0], [0.02, 0.12, 0.1])];
const rake = (h = 1.3) => [shaft(wood, 0, h, 0.016), box(ironD, [0, h, 0], [0.04, 0.03, 0.36]), ...each(7, (i) => box(iron, [0.025, h - 0.04, -0.15 + i * 0.05], [0.012, 0.08, 0.012]))];
const pitchfork = (h = 1.4) => [shaft(wood, 0, h, 0.017), box(ironD, [0, h, 0], [0.03, 0.03, 0.2]), ...each(3, (i) => cone(iron, [0, h + 0.13, -0.08 + i * 0.08], [0.018, 0.26, 0.018]))];
const sickle = () => [cyl(wood, [0, 0.07, 0], [0.035, 0.14, 0.035]), ...chain(iron, [V(0, 0.13, 0), V(0.04, 0.24, 0), V(0.13, 0.29, 0), V(0.21, 0.25, 0), V(0.23, 0.17, 0)], 0.012, 0.008)];
const hammer = (h = 0.35) => [shaft(wood, 0, h, 0.014), box(ironD, [0, h, 0], [0.13, 0.045, 0.045]), ...[-1, 1].map((s) => cone(ironD, [-0.08, h + s * 0.012, 0], [0.02, 0.05, 0.015], [0, 0, Math.PI / 2 + s * 0.3]))];
const saw = () => [box(iron, [0.18, 0.06, 0], [0.42, 0.12, 0.006]), ...each(10, (i) => pyr(iron, [0.0 + i * 0.04, 0.0 + 0.012, 0], [0.03, 0.025, 0.006], [Math.PI, 0, 0])), box(wood, [-0.06, 0.09, 0], [0.1, 0.16, 0.03]), box('#2a1c12', [-0.06, 0.1, 0], [0.05, 0.07, 0.035])];
const rod = (h = 1.8, c = wood) => [shaft(c, 0, h, 0.012), ...grip(dark, '#c9a35a', 0, 0.3, 0.018, 2), disc('#7a7a7a', [0.025, 0.4, 0], [0.06, 0.03, 0.06], [0, 0, Math.PI / 2]), seg('#e8e8e8', V(0, h, 0), V(0.12, h - 0.6, 0), 0.002, 'stick'), ball('#e04a3a', [0.12, h - 0.62, 0], [0.025, 0.035, 0.025])];
const lantern = (glowC = '#ffd98a', frame = ironD, s = 1) => [box(frame, [0, 0.015 * s, 0], [0.14 * s, 0.03 * s, 0.14 * s]), wet(oct('#fff3d0', [0, 0.11 * s, 0], [0.12 * s, 0.17 * s, 0.12 * s])), glow(ball(glowC, [0, 0.1 * s, 0], [0.05 * s, 0.07 * s, 0.05 * s])),
  ...around(4, (a) => box(frame, [Math.cos(a + 0.785) * 0.062 * s, 0.11 * s, Math.sin(a + 0.785) * 0.062 * s], [0.012 * s, 0.19 * s, 0.012 * s])), pyr(frame, [0, 0.23 * s, 0], [0.15 * s, 0.07 * s, 0.15 * s]),
  ...chain(frame, [V(0, 0.24 * s, -0.025 * s), V(0, 0.3 * s, 0), V(0, 0.24 * s, 0.025 * s)], 0.006 * s)];
const torch = (c = '#ff9a55') => [cyl(dark, [0, 0.22, 0], [0.035, 0.44, 0.035]), cyl('#6a5a4a', [0, 0.43, 0], [0.05, 0.06, 0.05]), glow(cone(c, [0, 0.5, 0], [0.07, 0.14, 0.07])), glow(cone('#ffe27a', [0, 0.49, 0], [0.04, 0.09, 0.04]))];
const bucket = (c = wood, water = false) => [frust(c, [0, 0.13, 0], [0.26, 0.26, 0.26]).size && { ...frust(c, [0, 0.13, 0], [0.3, 0.26, 0.3]), rot: [Math.PI, 0, 0] }, ...[0.05, 0.2].map((y) => oct(ironD, [0, y, 0], [0.29 - (0.2 - y) * 0.25, 0.02, 0.29 - (0.2 - y) * 0.25])),
  ...chain(ironD, [V(0, 0.25, -0.14), V(0, 0.36, -0.08), V(0, 0.38, 0), V(0, 0.36, 0.08), V(0, 0.25, 0.14)], 0.006), ...(water ? [wet(oct('#4fa8d8', [0, 0.235, 0], [0.27, 0.02, 0.27]))] : [])];
const wateringCan = (c) => [oct(c, [0, 0.12, 0], [0.24, 0.24, 0.18]), seg(c, V(0.08, 0.08, 0), V(0.26, 0.24, 0), 0.018), frust(c, [0.27, 0.25, 0], [0.05, 0.04, 0.05], [0, 0, -0.6]), ...chain(c, [V(-0.12, 0.12, 0), V(-0.14, 0.26, 0), V(-0.05, 0.3, 0), V(0.04, 0.24, 0)], 0.012)];
const anvilSmall = () => [frust(ironD, [0, 0.06, 0], [0.18, 0.12, 0.12]), box(ironD, [0, 0.15, 0], [0.24, 0.08, 0.1]), cone(ironD, [0.17, 0.16, 0], [0.06, 0.12, 0.06], [0, 0, -Math.PI / 2])];
const tongs = () => [seg(ironD, V(-0.15, 0.012, -0.02), V(0.15, 0.012, 0.012), 0.01), seg(ironD, V(-0.15, 0.012, 0.02), V(0.15, 0.012, -0.012), 0.01)];
const chisel = () => [cyl(wood, [0, 0.012, 0], [0.025, 0.12, 0.025], [0, 0, Math.PI / 2]).at && { ...cyl(wood, [-0.06, 0.013, 0], [0.026, 0.12, 0.026]), rot: [0, 0, Math.PI / 2] }, { ...box(iron, [0.05, 0.008, 0], [0.012, 0.12, 0.016]), rot: [0, 0, Math.PI / 2] }];
const brush = (c) => [{ ...cyl(wood, [-0.06, 0.012, 0], [0.024, 0.16, 0.024]), rot: [0, 0, Math.PI / 2] }, box(c, [0.05, 0.02, 0], [0.08, 0.04, 0.035]), box('#c9a35a', [0.015, 0.015, 0], [0.02, 0.03, 0.03])];
const broom = () => [shaft(wood, 0.25, 1.4, 0.016), frust('#d8b860', [0, 0.14, 0], [0.18, 0.3, 0.08]), oct('#8a4a2a', [0, 0.28, 0], [0.1, 0.03, 0.06])];
const pan = () => [disc(ironD, [0, 0.025, 0], [0.26, 0.05, 0.26]), disc('#2a2a2a', [0, 0.048, 0], [0.22, 0.01, 0.22]), box(ironD, [0.22, 0.03, 0], [0.2, 0.025, 0.035])];
const pot = (c = '#3a3a3a') => [frust(c, [0, 0.12, 0], [0.32, 0.24, 0.32]).size && { ...frust(c, [0, 0.12, 0], [0.34, 0.24, 0.34]), rot: [Math.PI, 0, 0] }, ...[-1, 1].map((s) => box(c, [0, 0.2, s * 0.18], [0.06, 0.03, 0.04])), disc(c, [0, 0.245, 0], [0.3, 0.02, 0.3]), ball(c, [0, 0.27, 0], [0.04, 0.04, 0.04])];
const scales = () => [box(dark, [0, 0.02, 0], [0.2, 0.04, 0.12]), cyl('#c9a35a', [0, 0.2, 0], [0.02, 0.36, 0.02]), box('#c9a35a', [0, 0.37, 0], [0.34, 0.015, 0.015]),
  ...[-1, 1].flatMap((s) => [seg('#c9a35a', V(s * 0.16, 0.37, 0), V(s * 0.16, 0.25, 0), 0.003, 'stick'), disc('#c9a35a', [s * 0.16, 0.245, 0], [0.12, 0.012, 0.12])])];
const compass = () => [disc('#b5873e', [0, 0.01, 0], [0.1, 0.02, 0.1]), disc('#f4ecd8', [0, 0.021, 0], [0.085, 0.004, 0.085]), glow(box('#e04a3a', [0.015, 0.025, 0], [0.04, 0.003, 0.008])), box('#3a3a3a', [-0.015, 0.025, 0], [0.03, 0.003, 0.008])];
const spyglass = () => [{ ...cyl('#b5873e', [0, 0.025, 0], [0.05, 0.25, 0.05]), rot: [0, 0, Math.PI / 2] }, { ...cyl('#7a5232', [0.17, 0.022, 0], [0.04, 0.12, 0.04]), rot: [0, 0, Math.PI / 2] }, { ...cyl('#b5873e', [0.24, 0.02, 0], [0.032, 0.06, 0.032]), rot: [0, 0, Math.PI / 2] }];
const keyring = () => [...around(8, (a) => seg('#b5873e', V(Math.cos(a) * 0.04, 0.005, Math.sin(a) * 0.04), V(Math.cos(a + 0.785) * 0.04, 0.005, Math.sin(a + 0.785) * 0.04), 0.004)),
  ...[0, 1, 2].flatMap((i) => { const a = i * 0.7; return [seg('#c9a35a', V(Math.cos(a) * 0.04, 0.006, Math.sin(a) * 0.04), V(Math.cos(a) * 0.12, 0.006, Math.sin(a) * 0.12), 0.006), box('#c9a35a', [Math.cos(a) * 0.12, 0.006, Math.sin(a) * 0.12], [0.02, 0.012, 0.03], [0, -a, 0])]; })];
const needle = () => [ball('#e8d6b0', [0, 0.04, 0], [0.08, 0.08, 0.08]), ...each(3, (i) => box('#c8443a', [0, 0.04, 0], [0.081, 0.012, 0.081], [0, i, 0])), { ...cyl('#dfe3e8', [0.04, 0.07, 0], [0.004, 0.12, 0.004]), rot: [0, 0, -0.8] }];
const shears = () => [seg(iron, V(-0.08, 0.01, -0.02), V(0.12, 0.01, 0.01), 0.008), seg(iron, V(-0.08, 0.01, 0.02), V(0.12, 0.01, -0.01), 0.008), ...[-1, 1].map((s) => disc(dark, [-0.1, 0.01, s * 0.03], [0.05, 0.02, 0.05]))];

export const group = { id: 'tools', name: 'Tools', note: 'Farming, mining, crafting, fishing, light and kitchen tools' };
export const models = [
  T('Stone Pickaxe', 'Pickaxe', 'bigItem', () => pick(MAT.stone), 'A rough stone pickaxe.', 0.3), T('Iron Pickaxe', 'Pickaxe', 'bigItem', () => pick(MAT.iron), 'An iron pickaxe for ore.', 0.3),
  T('Golden Pickaxe', 'Pickaxe', 'bigItem', () => pick(MAT.gold), 'A shiny golden pickaxe.', 0.3), T('Crystal Pickaxe', 'Pickaxe', 'bigItem', () => pick(MAT.crystal), 'A pickaxe with a glowing crystal head.', 0.3),
  T('Garden Shovel', 'Shovel', 'bigItem', () => shovel(iron), 'A pointed garden shovel.', 0.8), T('Coal Spade', 'Shovel', 'bigItem', () => shovel(ironD, 0.95, true), 'A square spade for coal and snow.', 0.8),
  T('Farm Hoe', 'Hoe', 'bigItem', () => hoe(), 'A long-handled hoe.', 0.8), T('Garden Rake', 'Rake', 'bigItem', () => rake(), 'A garden rake with iron teeth.', 0.8),
  T('Pitchfork', 'Pitchfork', 'bigItem', () => pitchfork(), 'A three-pronged hay fork.', 0.8), T('Harvest Sickle', 'Sickle', 'item', () => sickle(), 'A curved harvest sickle.', 0.07),
  T('Claw Hammer', 'Hammer', 'item', () => hammer(), 'A carpenter\'s claw hammer.', 0.1), T('Smithing Hammer', 'Hammer', 'item', () => hammer(0.4).map((p, i) => (i === 1 ? { ...p, size: [0.16, 0.07, 0.07] } : p)), 'A heavy smith\'s hammer.', 0.1),
  T('Hand Saw', 'Saw', 'item', () => saw(), 'A toothed hand saw lying flat.'), T('Fishing Rod', 'Fishing Rod', 'bigItem', () => rod(), 'A bamboo-style fishing rod with a red float.', 0.15),
  T('Spirit Fishing Rod', 'Fishing Rod', 'bigItem', () => [...rod(1.9, '#e8e2ff'), glow(ball('#c9a8ff', [0, 1.9, 0], [0.04, 0.04, 0.04]))], 'A pale rod that glows at the tip.', 0.15),
  T('Iron Lantern', 'Lantern', 'item', () => lantern(), 'An iron lantern with a warm flame.'), T('Brass Lantern', 'Lantern', 'item', () => lantern('#ffe27a', '#b5873e'), 'A brass lantern.'),
  T('Spirit Lantern', 'Lantern', 'item', () => lantern('#c9a8ff', '#5a4a8a'), 'A lantern holding a violet spirit light.'), T('Glowcap Lantern', 'Lantern', 'item', () => lantern('#86ff98', '#4a3a2a', 1.2), 'A big lantern lit by glowing mushrooms.'),
  T('Torch', 'Torch', 'item', () => torch(), 'A wooden torch with a burning head.', 0.15), T('Frost Torch', 'Torch', 'item', () => torch('#a8f0ff'), 'A torch burning with cold blue fire.', 0.15),
  T('Wooden Bucket', 'Bucket', 'item', () => bucket(), 'A banded wooden bucket.'), T('Water Bucket', 'Bucket', 'item', () => bucket('#8a6a4a', true), 'A wooden bucket full of water.'),
  T('Watering Can', 'Watering Can', 'item', () => wateringCan('#5fa36a'), 'A green watering can.'), T('Tin Watering Can', 'Watering Can', 'item', () => wateringCan('#aab3bd'), 'A tin watering can.'),
  T('Small Anvil', 'Anvil', 'item', () => anvilSmall(), 'A small iron anvil for fine work.'), T('Smith Tongs', 'Tongs', 'item', () => tongs(), 'A pair of iron tongs.'),
  T('Wood Chisel', 'Chisel', 'item', () => chisel(), 'A wood chisel lying on its side.'), T('Paint Brush', 'Brush', 'item', () => brush('#4f7dbb'), 'A brush dipped in blue paint.'),
  T('Straw Broom', 'Broom', 'bigItem', () => broom(), 'A straw broom standing on its bristles.', 1.0), T('Frying Pan', 'Pan', 'item', () => pan(), 'A cast-iron frying pan.'),
  T('Cooking Pot', 'Pot', 'item', () => pot(), 'A black cooking pot with a lid.'), T('Copper Pot', 'Pot', 'item', () => pot('#c87a4a'), 'A shiny copper pot.'),
  T('Merchant Scales', 'Scales', 'item', () => scales(), 'Brass weighing scales on a wooden base.'), T('Brass Compass', 'Compass', 'item', () => compass(), 'A brass compass with a red needle.'),
  T('Spyglass', 'Spyglass', 'item', () => spyglass(), 'A brass spyglass.'), T('Key Ring', 'Keys', 'item', () => keyring(), 'A ring of three brass keys.'),
  T('Sewing Kit', 'Sewing', 'item', () => needle(), 'A ball of yarn with a needle stuck in it.'), T('Garden Shears', 'Shears', 'item', () => shears(), 'A pair of garden shears.'),
  T('Obsidian Pickaxe', 'Pickaxe', 'bigItem', () => pick(MAT.obsidian), 'A pickaxe of black glass with a violet glow.', 0.3),
];
