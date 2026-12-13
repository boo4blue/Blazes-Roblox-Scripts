// Furniture (75): the same pieces the walk-in buildings furnish their rooms with, as single models.
import * as F from '../../furn.js';
import { W } from './lib.js';
import { box, ball, glow, mix } from '../../kit.js';

const U = (name, kind, build, desc, cls = 'furniture') => W(name, kind, cls, build, desc, { category: 'furniture' });
const { C } = F;
export const group = { id: 'furniture', name: 'Furniture', note: 'Beds, tables, seats, storage, kitchen, lights, bath, decor, shop and workshop pieces' };
export const models = [
  U('Single Bed', 'Bed', () => F.bed(), 'A wooden single bed with a blue blanket.'), U('Double Bed', 'Bed', () => F.bed(1.6, 2.1, C.oak, '#f4f4f4', '#a84a4a'), 'A double bed with a red quilt.'),
  U('Bunk Bed', 'Bed', () => F.bunk(), 'Two beds stacked with a ladder.'), U('Canopy Bed', 'Bed', () => F.bed(1.6, 2.2, '#5a3a22', '#f4f4f4', '#5a3a8a', { canopy: true }), 'A grand bed with a purple canopy.'),
  U('Straw Cot', 'Bed', () => F.bed(0.8, 1.9, C.woodL, '#e8d090', '#c9a06a', { posts: false }), 'A simple cot with a straw mattress.'), U('Spirit Bed', 'Bed', () => [...F.bed(1.4, 2.1, '#e8e2ff', '#f4f0ff', '#c9a8ff'), glow(ball('#c9a8ff', [-1.02, 1.15, 0], [0.12, 0.12, 0.12]))], 'A pale bed with a glowing spirit lamp on the headboard.'),
  U('Dining Table', 'Table', () => F.table(1.8, 0.9), 'A long wooden dining table.'), U('Round Table', 'Table', () => F.table(1.1, 1.1, 0.76, C.oak, { round: true, cloth: '#f4ecd8' }), 'A round table with a cloth.'),
  U('Side Table', 'Table', () => F.table(0.5, 0.5, 0.6), 'A small side table.'), U('Writing Desk', 'Table', () => F.table(1.2, 0.6, 0.76, C.woodD, { items: [box('#f4ecd8', [0, 0.005, 0], [0.3, 0.01, 0.22]), box('#1a1a2a', [0.1, 0.04, 0.3], [0.06, 0.08, 0.06])] }), 'A dark desk with paper and an ink pot.'),
  U('Coffee Table', 'Table', () => F.table(1.0, 0.6, 0.45, C.woodL), 'A low coffee table.'), U('Feast Table', 'Table', () => F.table(3.0, 1.0, 0.78, C.oak, { cloth: '#8a2a3a' }), 'A long feast table with a red runner.'),
  U('Workbench', 'Table', () => F.workbench(), 'A sturdy workbench with tools.'), U('Kitchen Island', 'Table', () => F.counter(1.8, '#f4ecd8', '#b88a5a', 0.9), 'A kitchen island with a butcher block top.'),
  U('Wooden Chair', 'Seat', () => F.chair(), 'A plain wooden chair.'), U('Padded Chair', 'Seat', () => F.chair(C.oak, { pad: '#a84a4a' }), 'A chair with a red cushion.'),
  U('Armchair', 'Seat', () => F.sofa(1.0, '#a84a4a'), 'A deep red armchair.'), U('Wooden Stool', 'Seat', () => F.stool(), 'A three-legged stool.'),
  U('Bar Stool', 'Seat', () => F.stool(C.woodD, 0.8), 'A tall bar stool.'), U('Garden Bench', 'Seat', () => F.bench(1.6, C.wood, true), 'A bench with a backrest.'),
  U('Plain Bench', 'Seat', () => F.bench(1.6), 'A plain wooden bench.'), U('Blue Sofa', 'Seat', () => F.sofa(), 'A comfy blue sofa.'),
  U('Green Sofa', 'Seat', () => F.sofa(2.2, '#5fa36a'), 'A long green sofa.'), U('Golden Throne', 'Seat', () => F.throne(), 'A golden throne with a ruby.'),
  U('Spirit Throne', 'Seat', () => F.throne('#e8e2ff', '#5a3a8a'), 'A pale throne with a violet seat.'),
  U('Bookshelf', 'Storage', () => F.shelf(1.2, 2.0), 'A tall shelf full of books.'), U('Low Bookshelf', 'Storage', () => F.shelf(1.0, 1.0), 'A low shelf of books.'),
  U('Pantry Shelf', 'Storage', () => F.shelf(1.2, 1.8, 0.4, C.woodL, 'jars'), 'A shelf of storage jars.'), U('Potion Shelf', 'Storage', () => F.shelf(1.2, 1.8, 0.35, '#4a3a5a', 'potions'), 'A shelf of glowing potions.'),
  U('Bread Rack', 'Storage', () => F.shelf(1.2, 1.6, 0.4, C.woodL, 'bread'), 'A rack of fresh loaves.'), U('Goods Shelf', 'Storage', () => F.shelf(1.4, 2.0, 0.45, C.woodD, 'goods'), 'A shelf of boxes and goods.'),
  U('Wardrobe', 'Storage', () => F.wardrobe(), 'A tall double-door wardrobe.'), U('Dresser', 'Storage', () => F.dresser(), 'A three-drawer dresser.'),
  U('Barrel', 'Storage', () => F.barrel(), 'An oak barrel.'), U('Crate', 'Storage', () => F.crate(), 'A wooden crate.'),
  U('Crate Stack', 'Storage', () => [...F.crate(0.6), ...F.place(F.crate(0.5), 0.6, 0, 0.1, 0.3), ...F.place(F.crate(0.45), 0.05, 0.6, 0, 0.2)], 'Three crates stacked up.'),
  U('Barrel Rack', 'Storage', () => [box(C.woodD, [0, 0.1, 0], [0.8, 0.2, 2.0]), ...[-0.6, 0, 0.6].flatMap((z) => F.place(F.barrel(C.oak, 0.8, 0.3).map((p) => ({ ...p, rot: [0, 0, Math.PI / 2], at: [p.at[1] - 0.4, p.at[0] + 0.5, p.at[2]] })), 0, 0, z))], 'Three barrels lying on a rack.'),
  U('Iron Stove', 'Kitchen', () => F.stove(), 'A black iron stove with a pot.'), U('Brick Oven', 'Kitchen', () => F.oven(), 'A domed brick oven with a fire inside.'),
  U('Kitchen Sink', 'Kitchen', () => F.sink(), 'A sink with a tap.'), U('Kitchen Counter', 'Kitchen', () => F.counter(2.0), 'A long counter.'),
  U('Hearth Cauldron', 'Kitchen', () => F.hearthPot(), 'A stone hearth with a bubbling pot.'), U('Witch Cauldron', 'Kitchen', () => F.cauldron(), 'A large cauldron of glowing brew.'),
  U('Floor Lamp', 'Light', () => F.lamp(), 'A tall lamp with a cream shade.'), U('Green Floor Lamp', 'Light', () => F.lamp('#9ad09a'), 'A tall lamp with a green shade.'),
  U('Candle Stand', 'Light', () => F.candleStand(), 'A brass stand with three candles.'), U('Five Candle Stand', 'Light', () => F.candleStand(5), 'A wide stand with five candles.'),
  U('Fire Brazier', 'Light', () => F.brazier(), 'An iron brazier full of fire.'), U('Spirit Brazier', 'Light', () => F.brazier('#c9a8ff'), 'A brazier of violet spirit fire.'),
  U('Bathtub', 'Bath', () => F.bathtub(), 'A white tub on brass feet.'), U('Washbasin', 'Bath', () => F.washbasin(), 'A washbasin with a mirror.'),
  U('Privy', 'Bath', () => F.toilet(), 'A simple white toilet.'), U('Red Rug', 'Decor', () => F.rug(), 'A red rug with a gold border.'),
  U('Blue Rug', 'Decor', () => F.rug(2.4, 1.6, '#3a5a8a', '#f4ecd8'), 'A large blue rug.'), U('Potted Fern', 'Decor', () => F.plant(), 'A fern in a clay pot.'),
  U('Potted Palm', 'Decor', () => F.plant('#4f7dbb', '#4f9a3a', 1.6), 'A tall palm in a blue pot.'), U('Glow Plant', 'Decor', () => F.plant('#5a4a8a', '#86ff98', 0.8).map((p, i) => (i > 2 ? glow(p) : p)), 'A potted plant with glowing leaves.'),
  U('Grandfather Clock', 'Decor', () => F.clock(), 'A tall clock with a brass pendulum.'), U('Stone Fireplace', 'Decor', () => F.fireplace(), 'A stone fireplace with a log fire.'),
  U('Brick Fireplace', 'Decor', () => F.fireplace(C.brick, 1.4), 'A brick fireplace.'), U('Painting Easel', 'Decor', () => F.easel(), 'An easel with a half-painted landscape.'),
  U('Globe', 'Decor', () => F.globe(), 'A world globe on a stand.'), U('Marble Bust', 'Decor', () => F.bust(), 'A marble bust on a plinth.'),
  U('Piano', 'Decor', () => F.piano(), 'An upright piano with a stool.'), U('Shop Counter', 'Shop', () => F.till(), 'A counter with a cash box and coins.'),
  U('Gem Display Case', 'Shop', () => F.displayCase(), 'A glass case of glowing gems.'), U('Weapon Rack', 'Shop', () => F.weaponRack(), 'A rack holding four weapons.'),
  U('Fruit Stall', 'Shop', () => F.stall(), 'A market stall with a striped awning and oranges.'), U('Apple Stall', 'Shop', () => F.stall('#5fa36a', '#d8403a'), 'A green-awning stall of apples.'),
  U('Anvil', 'Workshop', () => F.anvil(), 'A blacksmith\'s anvil.'), U('Forge', 'Workshop', () => F.forge(), 'A stone forge with glowing coals and a hood.'),
  U('Loom', 'Workshop', () => F.loom(), 'A weaving loom with red cloth.'), U('Spinning Wheel', 'Workshop', () => F.spinningWheel(), 'A spinning wheel with wool.'),
  U('Pottery Wheel', 'Workshop', () => F.potteryWheel(), 'A potter\'s wheel with a pot and stool.'), U('Alchemy Table', 'Workshop', () => F.alchemy(), 'A table of bubbling potions.'),
];
