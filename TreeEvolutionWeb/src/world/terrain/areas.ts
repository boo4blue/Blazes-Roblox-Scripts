// The named areas of the open world (web only): where each one is, how strongly a point belongs to it
// and how it bends the land. Each area is an ellipse (worldTuning.json Areas); `d` is the distance from
// its centre in units of its radius (0 centre, 1 edge) and the area's weight fades from 1 to 0 over its
// outer Blend. Pure: no three.js, so tests and the scatter code can use it directly.
import type { AreaTreeTuning, AreaTuning, Rgb } from '../../data/worldTypes';
import { fbm, ridged, smoothstep } from './noise2';

const NOISE_OCTAVES = 3;
const RAVINE_FLOOR = 0.55; // fraction of the half-width that is flat floor; the walls are the rest
const RAVINE_END = 0.75; // the trench fades out over the last quarter of its length
const NOISE_SEED = 911;
const RAGGED_SEED = 577;
const RAGGED_OCTAVES = 2;
const MEANDER_WAVELENGTH = 0.6; // × the ravine's half-length: one bend every ~this far
const MEANDER_WAVE = 0.75; // share of the winding that is a regular S-bend; the rest is noise
const WIDTH_WAVELENGTH = 0.25; // × the half-length, for the ravine's changing width
const WIDTH_RAGGED = 0.5; // the width changes by up to Ragged × this
const PEAK_LIP = 0.3; // a peak's flat top (Shape.Top) eases into the slope over this share of the rest of the radius
const PEAK_TOP_NOISE = 0.25; // share of the ridged noise left on the flat top

export interface Area {
  readonly t: AreaTuning;
  readonly index: number;
  readonly cx: number;
  readonly cz: number;
  readonly rx: number;
  readonly rz: number;
  readonly cos: number;
  readonly sin: number;
  /** Points farther than this from the centre are untouched (the largest radius, grown for a ragged outline). */
  readonly reach: number;
  /** Basins: the ground level of the floor (m), fixed when the land is made. */
  floor: number;
}

/** How far from its centre an area can reach: a ragged outline wanders out to radius / (1 − Ragged). */
export function outerReach(t: AreaTuning): number {
  const r = Math.max(t.Radius[0], t.Radius[1]);
  return t.Shape.Kind === 'ravine' ? r : r / (1 - t.Shape.Ragged);
}

export function compileAreas(list: AreaTuning[]): Area[] {
  return list.map((t, index) => {
    const a = (t.Angle * Math.PI) / 180;
    return {
      t,
      index,
      cx: t.Centre[0],
      cz: t.Centre[1],
      rx: t.Radius[0],
      rz: t.Radius[1],
      cos: Math.cos(a),
      sin: Math.sin(a),
      reach: outerReach(t),
      floor: 0,
    };
  });
}

/** Local coordinates (m) along the area's own x / z axes. */
export function areaLocal(a: Area, x: number, z: number): [number, number] {
  const dx = x - a.cx;
  const dz = z - a.cz;
  return [dx * a.cos + dz * a.sin, -dx * a.sin + dz * a.cos];
}

/** Elliptical distance: 0 at the centre, 1 on the edge. */
export function areaDistance(a: Area, x: number, z: number): number {
  const [lx, lz] = areaLocal(a, x, z);
  return Math.hypot(lx / a.rx, lz / a.rz);
}

/** How much (x, z) belongs to the area, 0..1. */
export function areaWeight(a: Area, x: number, z: number): number {
  const dx = x - a.cx;
  const dz = z - a.cz;
  if (dx * dx + dz * dz >= a.reach * a.reach) return 0;
  return 1 - smoothstep(1 - a.t.Blend, 1, areaDistance(a, x, z));
}

/** Every area's weight at (x, z), written to out (length = areas.length). */
export function areaWeights(areas: Area[], x: number, z: number, out: number[]): number[] {
  for (let i = 0; i < areas.length; i++) out[i] = areaWeight(areas[i], x, z);
  return out;
}

/** The area a point mostly belongs to (weight ≥ 0.5), or null for the plain forest. */
export function strongestArea(areas: Area[], x: number, z: number): Area | null {
  let best: Area | null = null;
  let bestW = 0.5;
  for (const a of areas) {
    const w = areaWeight(a, x, z);
    if (w >= bestW) {
      best = a;
      bestW = w;
    }
  }
  return best;
}

/**
 * Picks the area whose rules apply to one scattered thing, with a 0..1 random number r: area i is
 * chosen with probability weights[i] (scaled down if they add up to more than 1), the plain forest
 * otherwise (-1). Mixing by chance gives soft area borders.
 */
export function pickArea(weights: number[], r: number): number {
  let sum = 0;
  for (const w of weights) sum += w;
  const scale = sum > 1 ? 1 / sum : 1;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i] * scale;
    if (r < acc) return i;
  }
  return -1;
}

/** The tree rules of a picked area (-1 = the plain forest). */
export function treeRules(areas: Area[], greenwood: AreaTreeTuning, picked: number): AreaTreeTuning {
  return picked < 0 ? greenwood : areas[picked].t.Trees;
}

/** A ravine's middle line, as the local z (m) at local x `lx`: it winds by Ragged × Radius[1]. */
export function ravineCentre(a: Area, lx: number): number {
  const u = lx / (a.rx * MEANDER_WAVELENGTH);
  const wave = Math.sin(u * Math.PI + a.index);
  const noise = fbm(u, 0.5, RAGGED_OCTAVES, RAGGED_SEED + a.index);
  return a.t.Shape.Ragged * a.rz * (MEANDER_WAVE * wave + (1 - MEANDER_WAVE) * noise);
}

/** A ravine's half-width (m) at local x `lx`. */
export function ravineHalfWidth(a: Area, lx: number): number {
  const s = a.t.Shape;
  return s.Sharpness * (1 + s.Ragged * WIDTH_RAGGED * fbm(lx / (a.rx * WIDTH_WAVELENGTH), 1.5, RAGGED_OCTAVES, RAGGED_SEED + a.index + 50));
}

/** Height (m) at (x, z) after this area bends `h`, the height before it. */
export function bendHeight(a: Area, x: number, z: number, h: number): number {
  const dx = x - a.cx;
  const dz = z - a.cz;
  if (dx * dx + dz * dz >= a.reach * a.reach) return h;
  const s = a.t.Shape;
  const [lx, lz] = areaLocal(a, x, z);
  const nx = x / s.NoiseWavelength;
  const nz0 = z / s.NoiseWavelength;
  // A ravine winds inside its ellipse; other outlines wander from a clean ellipse.
  const ragged = s.Kind === 'ravine' ? 1 : 1 + s.Ragged * fbm(nx * 0.5, nz0 * 0.5, RAGGED_OCTAVES, RAGGED_SEED + a.index);
  const d = Math.hypot(lx / a.rx, lz / a.rz) * ragged;
  if (d >= 1) return h;
  const nz = z / s.NoiseWavelength;
  const seed = NOISE_SEED + a.index * 7;
  switch (s.Kind) {
    case 'dome': {
      const p = Math.pow(smoothstep(1, 0, d), s.Sharpness);
      return h + p * (s.Height + ridged(nx, nz, NOISE_OCTAVES, seed) * s.Noise);
    }
    case 'peak': {
      // Optional flat summit out to Top, easing into the cone (no crease at its edge either).
      const top = s.Top ?? 0;
      const e = top > 0 ? (d <= top ? 0 : (d - top) / (1 - top)) : d;
      const lip = top > 0 ? smoothstep(top, top + PEAK_LIP * (1 - top), d) : 1;
      const p = (1 - (1 - Math.pow(1 - e, s.Sharpness)) * lip) * smoothstep(1, 0.85, d); // soft foot, no crease at the edge
      const rough = top > 0 ? PEAK_TOP_NOISE + (1 - PEAK_TOP_NOISE) * lip : 1;
      return h + p * (s.Height + ridged(nx, nz, NOISE_OCTAVES, seed) * s.Noise * rough);
    }
    case 'mesa': {
      const p = smoothstep(1, 1 - s.Sharpness, d);
      return h + p * (s.Height + fbm(nx, nz, NOISE_OCTAVES, seed) * s.Noise);
    }
    case 'basin': {
      const p = smoothstep(1, 1 - s.Sharpness, d);
      return h + (a.floor + fbm(nx, nz, NOISE_OCTAVES, seed) * s.Noise - h) * p;
    }
    case 'ravine': {
      const w = ravineHalfWidth(a, lx);
      const across = 1 - smoothstep(w * RAVINE_FLOOR, w, Math.abs(lz - ravineCentre(a, lx)));
      const along = smoothstep(a.rx, a.rx * RAVINE_END, Math.abs(lx));
      return h - (s.Height + fbm(nx, nz, NOISE_OCTAVES, seed) * s.Noise) * across * along;
    }
  }
}

/** Applies every area in order (later ones bend the result of earlier ones). */
export function bendAll(areas: Area[], x: number, z: number, h: number): number {
  for (const a of areas) h = bendHeight(a, x, z, h);
  return h;
}

/**
 * Fixes each basin's floor level: Height m below the land at its centre as the areas before it left
 * it. `natural` is the height before any area.
 */
export function settleBasins(areas: Area[], natural: (x: number, z: number) => number): void {
  areas.forEach((a, i) => {
    if (a.t.Shape.Kind !== 'basin') return;
    const before = bendAll(areas.slice(0, i), a.cx, a.cz, natural(a.cx, a.cz));
    a.floor = before + a.t.Shape.Height;
  });
}

// Safe in place (out may be a): each channel reads only its own a / b value.
export const mixRgb = (a: Rgb, b: Rgb, t: number, out: Rgb): Rgb => {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
};

/** Rock colour at a point: the world's rock with each area's own mixed in by weight × RockMix. */
export function rockColor(base: Rgb, areas: Area[], weights: number[], out: Rgb): Rgb {
  out[0] = base[0];
  out[1] = base[1];
  out[2] = base[2];
  for (let i = 0; i < areas.length; i++) if (weights[i] > 0) mixRgb(out, areas[i].t.Rock, weights[i] * areas[i].t.RockMix, out);
  return out;
}

/**
 * Area fog seen from (weights at the camera): returns the fog-end factor (≤ 1) and writes the fog
 * colour target into out, starting from `fog` (the sky's fog colour this moment). `light` (0..1) dims
 * the areas' fog colours with the time of day so mist does not glow at night.
 */
export function areaFog(areas: Area[], weights: number[], fog: Rgb, light: number, out: Rgb): number {
  out[0] = fog[0];
  out[1] = fog[1];
  out[2] = fog[2];
  let far = 1;
  const c: Rgb = [0, 0, 0];
  for (let i = 0; i < areas.length; i++) {
    const w = weights[i];
    if (w <= 0) continue;
    const t = areas[i].t;
    c[0] = t.FogColor[0] * light;
    c[1] = t.FogColor[1] * light;
    c[2] = t.FogColor[2] * light;
    mixRgb(out, c, w * t.FogMix, out);
    far *= 1 + (t.FogFar - 1) * w;
  }
  return far;
}
