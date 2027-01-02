// Lumen Mart, the 24-hour convenience store (Phase D step 2): rows of colourful shelves down the middle, a
// glowing drinks-fridge wall at the back, the till counter by the door. Pure data (boxes); roomScene.ts draws it.
import type { CityTuning, RoomTuning } from '../../../data/cityTypes';
import { box, type Prop } from './roomLayout';

export function konbiniProps(t: CityTuning, room: RoomTuning): Prop[] {
  const K = t.Konbini;
  const out: Prop[] = [];
  const [sw, sh, sd] = K.ShelfSize;
  const halfW = room.Width / 2;
  const halfD = room.Depth / 2;
  // Shelf rows run along x, spaced along z through the middle of the shop; each row is a shelf body plus a band
  // of goods on each long side.
  const rows = K.ShelfRows;
  const span = (rows - 1) * (sd + K.ShelfGap);
  const cx = halfW - sw / 2 - K.ShelfGap; // the right-hand part of the shop; the counter is on the left
  for (let i = 0; i < rows; i++) {
    const z = -span / 2 + i * (sd + K.ShelfGap) + K.ShelfShiftZ;
    out.push(box(cx, z, [sw, sh, sd], K.Shelf, true, 0, { name: `shelf-${i}` }));
    const G = K.Goods;
    for (let j = 0; j < G.Bands; j++) {
      const c = K.ShelfColors[(i * G.Bands + j) % K.ShelfColors.length];
      out.push(box(cx, z, [sw - 2 * G.Height, G.Height, sd + G.Height], c, false, G.First + j * G.Step));
    }
  }
  // Fridge wall along the back.
  const [fw, fh, fd] = K.FridgeWall;
  out.push(box(0, halfD - fd / 2, [fw, fh, fd], K.Fridge, true, 0, { glow: true, name: 'fridges' }));
  // Till counter on the left, near the door, facing the aisle.
  const [cw, ch, cd] = K.Counter;
  out.push(box(-halfW + cd / 2 + K.CounterFromWall, -halfD + cw / 2 + K.CounterFromDoor, [cd, ch, cw], room.Trim, true, 0, { name: 'counter' }));
  return out;
}
