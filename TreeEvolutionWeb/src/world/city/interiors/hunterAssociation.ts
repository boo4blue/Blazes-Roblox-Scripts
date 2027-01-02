// The Hunter Association hall (Phase D step 2): a reception desk at the back, a raised fighting ring with
// corner posts and ropes on one side, a row of training dummies on the other, guild banners on the back wall.
// Activities (training, ring fights, quests) are step 4 and wait on the user. Pure data (boxes).
import type { CityTuning, RoomTuning } from '../../../data/cityTypes';
import { box, type Prop } from './roomLayout';

export function hunterProps(t: CityTuning, room: RoomTuning): Prop[] {
  const H = t.Hunter;
  const out: Prop[] = [];
  const halfD = room.Depth / 2;
  const [dw, dh, dd] = H.Desk;
  out.push(box(0, halfD - H.DeskFromBack, [dw, dh, dd], H.DeskColor, true, 0, { name: 'desk' }));
  // Ring: a raised mat (solid: you walk round it for now), four posts, ropes on each side.
  const [rw, rh, rd] = H.Ring;
  const [rx, rz] = H.RingCentre;
  out.push(box(rx, rz, [rw, rh, rd], H.Mat, true, 0, { name: 'ring' }));
  const p = H.RingPosts;
  const postH = H.PostHeight;
  const rt = H.RopeThickness;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) out.push(box(rx + (sx * rw) / 2, rz + (sz * rd) / 2, [p, postH, p], H.PostColor, true, rh));
  for (let i = 1; i <= H.Ropes; i++) {
    const y = rh + (postH * i) / (H.Ropes + 1);
    out.push(box(rx, rz - rd / 2, [rw, rt, rt], H.Rope, false, y));
    out.push(box(rx, rz + rd / 2, [rw, rt, rt], H.Rope, false, y));
    out.push(box(rx - rw / 2, rz, [rt, rt, rd], H.Rope, false, y));
    out.push(box(rx + rw / 2, rz, [rt, rt, rd], H.Rope, false, y));
  }
  // Training dummies in a row along z.
  const [dx, dz] = H.DummySpot;
  const [dr, dhgt] = H.DummySize;
  for (let i = 0; i < H.Dummies; i++) {
    const z = dz - ((H.Dummies - 1) * H.DummySpacing) / 2 + i * H.DummySpacing;
    out.push(box(dx, z, [dr * 2, dhgt, dr * 2], H.Dummy, true, 0, { name: `dummy-${i}` }));
    out.push(box(dx, z, [H.ArmSpan, H.ArmThickness, H.ArmThickness], H.Dummy, false, dhgt * H.ArmAt)); // arms
  }
  // Banners on the back wall.
  for (const bx of [-room.Width / 4, room.Width / 4]) out.push(box(bx, halfD - H.BannerSize[2], H.BannerSize, H.Banner, false, room.Height - H.BannerBelowCeiling, { glow: true }));
  return out;
}
