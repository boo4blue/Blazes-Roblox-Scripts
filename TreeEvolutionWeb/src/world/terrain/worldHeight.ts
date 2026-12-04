// The land around the clearing (web only): its height and ground colour at any point. Height is the
// core's ground plus an `extra` that is exactly 0 out to the corners of the core terrain square, so the
// clearing (its props, ponds and forest wall) stays as the core built it. Outside, the land climbs out
// of the hollow (steeper on the east / west canyon walls), rolls in hills and rises into the border
// mountains. Pure: numbers from worldTuning.json (Shape, Colors, Trees.Glade*).
import type { Rgb, WorldShapeTuning, WorldTuning } from '../../data/worldTypes';
import { fbm, ridged, smoothstep } from './noise2';

const BORDER_OCTAVES = 3;
const PATCH_OCTAVES = 2;
const GLADE_OCTAVES = 3;
const MEADOW_SOFT = [0.12, -0.05] as const; // glade noise above / below GladeBelow where meadow fades in
const SNOW_SOFT_NY = 0.1;

/** Height (m) added to the core's ground at (x, z). 0 inside the hollow. */
export function landExtra(s: WorldShapeTuning, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const m = smoothstep(s.HollowStart, s.HollowEnd, r);
  if (m === 0) return 0;
  const wall = 1 + (s.WallBoost * x * x) / (r * r); // east / west (±x) rise more: the canyon walls
  const hills = fbm(x / s.HillsWavelength, z / s.HillsWavelength, s.HillsOctaves, s.Seed) * s.HillsAmplitude;
  const detail = fbm(x / s.DetailWavelength, z / s.DetailWavelength, s.DetailOctaves, s.Seed + 1) * s.DetailAmplitude;
  const b = smoothstep(s.BorderStart, s.BorderEnd, r);
  const border = b * (s.BorderHeight + ridged(x / s.BorderRidgeWavelength, z / s.BorderRidgeWavelength, BORDER_OCTAVES, s.Seed + 2) * s.BorderRidge);
  return m * (s.HollowRise * wall + hills + detail) + border;
}

export interface Land {
  /** Ground height (m) anywhere: the core's ground plus landExtra. */
  height(x: number, z: number): number;
  /** −1..1; glades (no trees, meadow grass) where it is below Trees.GladeBelow. */
  glade(x: number, z: number): number;
  /** Ground colour (linear RGB) at a point of height h whose normal points ny up; written to out. */
  color(x: number, z: number, h: number, ny: number, out: Rgb): Rgb;
}

// Safe in place (out may be a): each channel reads only its own a / b value.
const mix = (a: Rgb, b: Rgb, t: number, out: Rgb): Rgb => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

export function createLand(base: (x: number, z: number) => number, t: WorldTuning): Land {
  const s = t.Shape;
  const c = t.Colors;
  const tr = t.Trees;
  const glade = (x: number, z: number) => fbm(x / tr.GladeWavelength, z / tr.GladeWavelength, GLADE_OCTAVES, s.Seed + 3);
  return {
    height: (x, z) => base(x, z) + landExtra(s, x, z),
    glade,
    color(x, z, h, ny, out) {
      const p = fbm(x / c.PatchWavelength, z / c.PatchWavelength, PATCH_OCTAVES, s.Seed + 4);
      mix(c.Floor, c.Moss, Math.min(1, Math.max(0, p + 0.5)), out);
      const outside = smoothstep(s.HollowStart, s.HollowEnd, Math.hypot(x, z));
      if (outside > 0) {
        const meadow = smoothstep(tr.GladeBelow + MEADOW_SOFT[0], tr.GladeBelow + MEADOW_SOFT[1], glade(x, z)) * outside;
        if (meadow > 0) mix(out, c.Meadow, meadow, out);
      }
      const rock = smoothstep(c.RockFromNy, c.RockFullNy, ny);
      if (rock > 0) mix(out, c.Rock, rock, out);
      const snow = smoothstep(c.SnowFrom, c.SnowFull, h) * smoothstep(c.SnowMinNy - SNOW_SOFT_NY, c.SnowMinNy, ny);
      if (snow > 0) mix(out, c.Snow, snow, out);
      return out;
    },
  };
}
