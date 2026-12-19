// Hoshi Ramen (Phase D step 2): a long wooden bar with stools facing an open kitchen at the back, red lanterns
// hanging over the bar. Pure data (boxes); roomScene.ts draws it.
import type { CityTuning, RoomTuning } from '../../../data/cityTypes';
import { box, type Prop } from './roomLayout';

export function ramenProps(t: CityTuning, room: RoomTuning): Prop[] {
  const R = t.Ramen;
  const out: Prop[] = [];
  const halfD = room.Depth / 2;
  const [bw, bh, bd] = R.Bar;
  const barZ = halfD - R.BarFromBack;
  out.push(box(0, barZ, [bw, bh, bd], R.Wood, true, 0, { name: 'bar' }));
  // Kitchen counter behind the bar, against the back wall.
  const [kw, kh, kd] = R.Kitchen;
  out.push(box(0, halfD - kd / 2, [kw, kh, kd], R.KitchenColor, true, 0, { name: 'kitchen' }));
  // Stools in front of the bar (on the door side), evenly spaced.
  const s = R.StoolRadius * 2;
  for (let i = 0; i < R.Stools; i++) {
    const x = -bw / 2 + (bw / R.Stools) * (i + 0.5);
    out.push(box(x, barZ - bd / 2 - R.StoolRadius - R.StoolGap, [s, R.StoolHeight, s], R.StoolColor, true, 0, { name: `stool-${i}` }));
  }
  // Lanterns over the bar.
  for (let i = 0; i < R.Lanterns; i++) {
    const x = -bw / 2 + (bw / R.Lanterns) * (i + 0.5);
    out.push(box(x, barZ, [R.LanternSize, R.LanternLength, R.LanternSize], R.Lantern, false, room.Height - R.LanternDrop, { glow: true }));
  }
  return out;
}
