// Map phase 2 landmarks: Old Jaw Mire (terrain/landmarks/mire.ts) and Mistveil Ridge (mistveil.ts, mistBanks.ts).
import { describe, expect, it } from 'vitest';
import { CORE_HALF, WORLD, validateWorldTuning, type WorldTuning } from '../../src/data/worldTypes';
import { createLand } from '../../src/world/terrain/worldHeight';
import { areaDistance } from '../../src/world/terrain/areas';
import { planLake } from '../../src/world/water/waterBodies';
import { MireLandmarks } from '../../src/world/terrain/landmarks/mire';
import { MistveilLandmarks } from '../../src/world/terrain/landmarks/mistveil';
import { valleyMist } from '../../src/world/terrain/mistBanks';

const base = (x: number, z: number) => Math.sin(x * 0.03) * 4 + Math.cos(z * 0.025) * 5;
const land = createLand(base, WORLD);
const area = (id: string) => land.areas.find((a) => a.t.Id === id)!;
const lake = planLake(WORLD.Water, land.areas, land.height);

describe('Old Jaw Mire landmarks', () => {
  const mire = new MireLandmarks(WORLD, land, lake);
  it('puts the jaw inside the mire', () => {
    expect(areaDistance(area('mire'), mire.jawAt[0], mire.jawAt[1])).toBeLessThan(1);
  });
  it('has snags, fog and fireflies, and lilies only on the lake', () => {
    expect(mire.counts.snags).toBeGreaterThan(10);
    expect(mire.counts.fog).toBe(WORLD.Landmarks.Mire.Fog.Sheets);
    expect(mire.counts.fireflies).toBe(WORLD.Landmarks.Mire.Fireflies.Count);
    expect(mire.counts.lilies).toBeGreaterThan(0);
    expect(new MireLandmarks(WORLD, land, null).counts.lilies).toBe(0);
  });
  it('is the same every time', () => {
    expect(new MireLandmarks(WORLD, land, lake).counts).toEqual(mire.counts);
  });
});

describe('Mistveil landmarks', () => {
  it('has crags, bent pines, mist and shimmer', () => {
    const m = new MistveilLandmarks(WORLD, land);
    expect(m.counts.crags).toBe(WORLD.Landmarks.Mistveil.Crags.Count);
    expect(m.counts.pines).toBeGreaterThan(0);
    expect(m.counts.mist).toBe(WORLD.Landmarks.Mistveil.Mist.Sheets);
    expect(m.counts.shimmer).toBe(WORLD.Landmarks.Mistveil.Shimmer.Count);
  });
  it('lays mist in valleys first, spread apart', () => {
    const m = WORLD.Landmarks.Mistveil.Mist;
    const spots = valleyMist(m, area('mistveil'), land, 1);
    expect(spots.length).toBe(m.Sheets);
    for (let i = 0; i < spots.length; i++)
      for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z)).toBeGreaterThanOrEqual(m.Size[0] * 0.7 - 1e-6);
  });
});

describe('landmark tuning checks', () => {
  const clone = (): WorldTuning => JSON.parse(JSON.stringify(WORLD)) as WorldTuning;
  it('accepts the shipped numbers', () => expect(() => validateWorldTuning(WORLD, CORE_HALF)).not.toThrow());
  it('rejects an unknown area and bad ranges', () => {
    const a = clone();
    a.Landmarks.Mire.Area = 'nowhere';
    expect(() => validateWorldTuning(a, CORE_HALF)).toThrow();
    const b = clone();
    b.Landmarks.Mistveil.Crags.Height = [20, 10];
    expect(() => validateWorldTuning(b, CORE_HALF)).toThrow();
    const c = clone();
    c.Landmarks.Mire.Fog.Opacity = 2;
    expect(() => validateWorldTuning(c, CORE_HALF)).toThrow();
  });
});
