// What goes in each kind of room. Each entry returns the pieces to place: against the walls first, then 'centre' pieces.
// flat pieces (rugs) do not block other pieces.
import * as F from '../../furn.js';
import { box, cyl, oct, ball, glow, wet, leafy, mix, frust, disc, cone } from '../../kit.js';

const { C, place } = F;
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
// A table with chairs round it, as one piece.
export const diningSet = (w = 1.6, d = 0.9, c = C.wood, cloth = null) => [...F.table(w, d, 0.76, c, { cloth }),
  ...[-1, 1].flatMap((s) => Array.from({ length: Math.max(1, Math.round(w / 0.7)) }, (_, i) => place(F.chair(c), -w / 2 + w * (i + 0.5) / Math.max(1, Math.round(w / 0.7)), 0, s * (d / 2 + 0.25), s > 0 ? Math.PI / 2 : -Math.PI / 2)))];
export const roundSet = (c = C.oak) => [...F.table(1.0, 1.0, 0.76, c, { round: true }), ...[0, 2.1, 4.2].map((a) => place(F.stool(c, 0.5), Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75))];
export const deskSet = (c = C.woodD) => [...F.table(1.2, 0.6, 0.76, c, { items: [box('#f4ecd8', [0, 0.005, 0], [0.3, 0.01, 0.22])] }), ...place(F.chair(c), -0.6, 0, 0)];
const pews = (rows = 3) => Array.from({ length: rows }, (_, i) => place(F.bench(1.4, C.oak, true), -i * 1.0, 0, 0)).flat();
const desks = (n = 2) => Array.from({ length: n }, (_, i) => [...F.table(0.7, 1.2, 0.7, C.woodL), ...place(F.chair(C.woodL), -0.5, 0, 0)].map((p) => ({ ...p, at: [p.at[0] - i * 1.4, p.at[1], p.at[2]] }))).flat();
const bale = () => [box('#e8c860', [0, 0.25, 0], [1.0, 0.5, 0.6]), ...[-0.25, 0.25].map((x) => box('#a8803a', [x, 0.25, 0], [0.04, 0.51, 0.61]))];
const chest = (c = C.oak, band = C.iron) => [box(c, [0, 0.25, 0], [0.5, 0.5, 0.8]), ...[-0.3, 0.3].map((z) => box(band, [0, 0.25, z], [0.52, 0.52, 0.05])), box(C.brass, [0.26, 0.38, 0], [0.04, 0.1, 0.1])];
const pool = (c = '#cfe6f0') => [box(c, [0, 0.15, 0], [2.4, 0.3, 1.8]), wet(box('#6fc8e8', [0, 0.28, 0], [2.1, 0.04, 1.5]))];
const altar = (g = '#ffe27a') => [box('#e8e4dc', [0, 0.5, 0], [0.8, 1.0, 1.8]), box('#c9a35a', [0.02, 1.02, 0], [0.82, 0.04, 1.82]), glow(gem3(g)), ...[-0.6, 0.6].map((z) => cyl('#f4ecd8', [0, 1.13, z], [0.08, 0.2, 0.08]))];
function gem3(g) { return { shape: 'gem', color: F.C && hex(g), at: [0, 1.28, 0], size: [0.25, 0.5, 0.25] }; }
function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); }
const stallBox = (c) => [box(C.woodD, [0, 0.6, 0], [1.6, 1.2, 1.4]).at && box(C.woodD, [0, 0.55, 0], [1.0, 1.1, 2.2]), ...[-0.7, 0, 0.7].map((z) => box(c, [0.1, 1.12, z], [0.6, 0.05, 0.5]))];
const telescope = () => [...[0, 2.1, 4.2].map((a) => box(C.woodD, [Math.cos(a) * 0.25, 0.56, Math.sin(a) * 0.25], [0.05, 1.15, 0.05], [-Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2])), { ...cyl(C.brass, [0.15, 1.15, 0], [0.16, 1.2, 0.16]), rot: [0, 0, -1.0] }, { ...cyl('#7a5232', [-0.2, 0.92, 0], [0.12, 0.3, 0.12]), rot: [0, 0, -1.0] }];
const board = () => [box(C.woodD, [0, 0.5, 0], [0.06, 1.0, 0.06]).at && box('#2a3a2a', [0, 1.4, 0], [0.06, 1.0, 1.8]), box(C.wood, [0, 0.45, 0], [0.08, 0.9, 0.08]).at && box(C.wood, [0, 0.45, 0], [0.08, 0.9, 1.6]), box(C.wood, [0.06, 0.92, 0], [0.12, 0.04, 1.6]), box('#f4f4f4', [0.035, 1.6, -0.3], [0.012, 0.08, 0.5])];

// Each type: (room, r) => list of { fn, wall?: 'centre', n?, flat?, gap? }.
export const FURN = {
  hall: () => [],
  living: (rm, r) => [{ fn: () => F.fireplace(pick(r, [C.stone, C.brick]), 1.4) }, { fn: () => F.sofa(1.9, pick(r, ['#5a7aa8', '#5fa36a', '#a84a4a', '#8a6a9a'])) }, { fn: () => F.sofa(1.0, '#a84a4a') },
    { fn: () => F.shelf(1.0, 1.9) }, { fn: () => F.plant() }, { fn: () => F.lamp() }, { fn: () => F.rug(2.0, 1.4, pick(r, ['#a84a4a', '#3a5a8a', '#5a7a3a'])), wall: 'centre', flat: true }, { fn: () => F.table(1.0, 0.6, 0.45, C.woodL), wall: 'centre' }],
  kitchen: (rm, r) => [{ fn: () => F.stove() }, { fn: () => F.counter(1.6) }, { fn: () => F.sink() }, { fn: () => F.shelf(1.2, 1.8, 0.4, C.woodL, 'jars') }, { fn: () => F.barrel() }, { fn: () => diningSet(1.2, 0.8), wall: 'centre' }],
  bedroom: (rm, r) => [{ fn: () => (r() < 0.5 ? F.bed(1.6, 2.1, C.oak, '#f4f4f4', pick(r, ['#a84a4a', '#4f7dbb', '#5fa36a', '#8a6a9a'])) : F.bed()) }, { fn: () => F.wardrobe() }, { fn: () => F.dresser() }, { fn: () => F.table(0.5, 0.5, 0.6) }, { fn: () => F.lamp() }, { fn: () => F.rug(1.6, 1.2, pick(r, ['#c8a86a', '#a84a4a'])), wall: 'centre', flat: true }],
  guest: (rm, r) => [{ fn: () => F.bed() }, { fn: () => F.dresser(C.woodL, 0.8) }, { fn: () => F.table(0.5, 0.5, 0.6) }, { fn: () => F.chair() }],
  dorm: (rm, r) => [{ fn: () => F.bunk() }, { fn: () => F.bunk() }, { fn: () => F.wardrobe(C.woodL) }, { fn: () => F.crate(0.6) }],
  bath: (rm, r) => [{ fn: () => F.bathtub() }, { fn: () => F.washbasin() }, { fn: () => F.toilet() }, { fn: () => F.plant('#f4f4f4', '#5fa36a', 0.7) }],
  dining: (rm, r) => [{ fn: () => F.dresser(C.oak, 1.4) }, { fn: () => F.plant() }, { fn: () => F.candleStand() }, { fn: () => diningSet(2.0, 0.9, C.oak, '#f4ecd8'), wall: 'centre' }],
  library: (rm, r) => [{ fn: () => F.shelf(1.2, 2.0), n: 4 }, { fn: () => F.globe() }, { fn: () => F.lamp() }, { fn: () => deskSet(), wall: 'centre' }],
  study: (rm, r) => [{ fn: () => F.shelf(1.0, 1.9), n: 2 }, { fn: () => F.sofa(1.0, '#6a4a3a') }, { fn: () => F.globe() }, { fn: () => deskSet(), wall: 'centre' }],
  shop: (rm, r) => [{ fn: () => F.till() }, { fn: () => F.shelf(1.4, 2.0, 0.45, C.woodD, 'goods'), n: 3 }, { fn: () => F.displayCase(1.2, pick(r, ['#7fe2ff', '#ff6a8a', '#86ff98'])) }, { fn: () => F.barrel() }, { fn: () => F.crate(0.6) }],
  bakery: (rm, r) => [{ fn: () => F.oven() }, { fn: () => F.shelf(1.2, 1.6, 0.4, C.woodL, 'bread'), n: 2 }, { fn: () => F.till() }, { fn: () => F.crate(0.5) }],
  smithy: (rm, r) => [{ fn: () => F.forge() }, { fn: () => F.weaponRack() }, { fn: () => F.workbench() }, { fn: () => F.barrel(C.oak, 0.7, 0.28) }, { fn: () => F.anvil(), wall: 'centre', gap: 0.9 }],
  tavern: (rm, r) => [{ fn: () => F.counter(2.6, C.oak, '#6b4426') }, { fn: () => F.barrel(), n: 2 }, { fn: () => F.fireplace(C.stone, 1.4) }, { fn: () => F.shelf(1.2, 1.8, 0.4, C.woodD, 'jars') }, { fn: () => roundSet(), wall: 'centre', n: 2, gap: 0.7 }],
  storage: (rm, r) => [{ fn: () => [...F.crate(0.6), ...place(F.crate(0.5), 0.05, 0.6, 0, 0.3)], n: 2 }, { fn: () => F.barrel(), n: 2 }, { fn: () => F.shelf(1.4, 2.0, 0.45, C.woodD, 'goods') }, { fn: () => F.crate(0.7) }],
  temple: (rm, r) => [{ fn: () => altar(pick(r, ['#ffe27a', '#c9a8ff', '#86ff98'])) }, { fn: () => F.candleStand(5), n: 2 }, { fn: () => F.brazier(), n: 2 }, { fn: () => F.plant('#e8e4dc', '#5fa36a', 1.2) }, { fn: () => pews(3), wall: 'centre', gap: 0.7 }],
  classroom: (rm, r) => [{ fn: () => board() }, { fn: () => F.shelf(1.0, 1.9) }, { fn: () => F.globe() }, { fn: () => F.desk ?? F.table(1.2, 0.6, 0.76, C.woodD) }, { fn: () => desks(2), wall: 'centre', gap: 0.7 }],
  office: (rm, r) => [{ fn: () => F.shelf(1.0, 1.9, 0.35, C.woodD, 'goods') }, { fn: () => F.dresser(C.woodD) }, { fn: () => F.plant() }, { fn: () => F.clock() }, { fn: () => deskSet(), wall: 'centre' }],
  ward: (rm, r) => [{ fn: () => F.bed(0.9, 2.0, '#e8e8e8', '#ffffff', '#9ad0e8', { posts: false }), n: 3 }, { fn: () => F.washbasin() }, { fn: () => F.shelf(1.2, 1.8, 0.35, '#e8e8e8', 'potions') }],
  lab: (rm, r) => [{ fn: () => F.alchemy() }, { fn: () => F.shelf(1.2, 1.8, 0.35, '#4a3a5a', 'potions'), n: 2 }, { fn: () => F.cauldron(pick(r, ['#7aff6a', '#c9a8ff', '#ff8a3a'])), wall: 'centre' }],
  workshop: (rm, r) => [{ fn: () => F.workbench() }, { fn: () => F.loom() }, { fn: () => F.spinningWheel() }, { fn: () => F.shelf(1.2, 1.8, 0.4, C.woodL, 'goods') }, { fn: () => F.potteryWheel(), wall: 'centre' }],
  council: (rm, r) => [{ fn: () => F.throne(pick(r, ['#e6b84a', '#dfe3e8'])) }, { fn: () => F.candleStand(5), n: 2 }, { fn: () => F.plant(), n: 2 }, { fn: () => diningSet(2.4, 1.0, C.oak, '#8a2a3a'), wall: 'centre' }],
  vault: (rm, r) => [{ fn: () => chest('#e6b84a', '#a87a22'), n: 2 }, { fn: () => chest(), n: 2 }, { fn: () => F.displayCase(1.2, '#ffd84a') }, { fn: () => F.shelf(1.2, 1.8, 0.4, C.woodD, 'goods') }],
  market: (rm, r) => [{ fn: () => F.stall(pick(r, ['#c8443a', '#4f7dbb']), pick(r, ['#ff8a2a', '#d8403a'])) }, { fn: () => F.stall('#5fa36a', '#ffd84a') }, { fn: () => F.crate(0.6), n: 2 }, { fn: () => F.barrel(), n: 2 }, { fn: () => stallBox('#d8403a'), wall: 'centre' }],
  baths: (rm, r) => [{ fn: () => F.bathtub(), n: 2 }, { fn: () => F.washbasin() }, { fn: () => F.plant('#f4f4f4', '#5fa36a', 1.2), n: 2 }, { fn: () => pool(), wall: 'centre', gap: 0.8 }],
  barn: (rm, r) => [{ fn: () => bale(), n: 3 }, { fn: () => [...bale(), ...place(bale(), 0, 0.5, 0, 0.1)] }, { fn: () => F.barrel(), n: 2 }, { fn: () => F.crate(0.6) }],
  cafe: (rm, r) => [{ fn: () => F.counter(2.0, '#c97a4a', '#f4ecd8') }, { fn: () => F.shelf(1.2, 1.8, 0.4, C.woodL, 'jars') }, { fn: () => F.plant(), n: 2 }, { fn: () => roundSet(C.woodL), wall: 'centre', n: 2, gap: 0.7 }],
  post: (rm, r) => [{ fn: () => F.till() }, { fn: () => F.shelf(1.4, 2.0, 0.45, C.woodL, 'goods'), n: 2 }, { fn: () => F.crate(0.5), n: 3 }, { fn: () => F.clock() }],
  observatory: (rm, r) => [{ fn: () => F.globe() }, { fn: () => F.shelf(1.0, 1.9), n: 2 }, { fn: () => F.easel() }, { fn: () => telescope(), wall: 'centre' }],
  armory: (rm, r) => [{ fn: () => F.weaponRack(), n: 2 }, { fn: () => F.barrel(C.oak, 0.8, 0.28) }, { fn: () => chest() }, { fn: () => F.crate(0.6) }, { fn: () => F.anvil(), wall: 'centre' }],
  clockroom: (rm, r) => [{ fn: () => F.clock(), n: 2 }, { fn: () => F.workbench() }, { fn: () => F.crate(0.5) }],
};
