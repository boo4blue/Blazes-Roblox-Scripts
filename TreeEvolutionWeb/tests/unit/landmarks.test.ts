// Map landmarks: Old Jaw Mire (terrain/landmarks/mire.ts), Mistveil Ridge (mistveil.ts, mistBanks.ts) and
// Glowdeep (glowdeep.ts, water/spiritRiver.ts), Monkey Crown (monkeycrown.ts) and Hawk Cliffs (hawkcliffs.ts).
import { describe, expect, it } from 'vitest';
import { CORE_HALF, WORLD, validateWorldTuning, type WorldTuning } from '../../src/data/worldTypes';
import { createLand } from '../../src/world/terrain/worldHeight';
import { areaDistance } from '../../src/world/terrain/areas';
import { planLake, planStream, streamDistance } from '../../src/world/water/waterBodies';
import { spiritRiverPath } from '../../src/world/water/spiritRiver';
import { caveMouthSpot } from '../../src/world/terrain/areaDecor';
import { GlowdeepLandmarks } from '../../src/world/terrain/landmarks/glowdeep';
import { HawkCliffsLandmarks } from '../../src/world/terrain/landmarks/hawkcliffs';
import { MonkeyCrownLandmarks } from '../../src/world/terrain/landmarks/monkeycrown';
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

describe('Glowdeep landmarks', () => {
  const cave = caveMouthSpot(WORLD, land.areas)!;
  const stream = planStream(WORLD.Water, cave, land.height, WORLD.Shape.HollowEnd);
  const g = new GlowdeepLandmarks(WORLD, land, stream, cave);
  const se = WORLD.Landmarks.Glowdeep.Seams;
  it('puts spirit-stone outcrops in Glowdeep, off the stream and the cave mouth', () => {
    expect(g.counts.seams).toBeGreaterThan(5);
    for (const [x, z] of g.seamAt) {
      expect(areaDistance(area('glowdeep'), x, z)).toBeLessThan(1);
      expect(streamDistance(stream, x, z)).toBeGreaterThanOrEqual(se.KeepOff);
      expect(Math.hypot(x - cave.x, z - cave.z)).toBeGreaterThanOrEqual(WORLD.Decor.CaveMouth.KeepClear);
    }
    expect(g.counts.crystals).toBeGreaterThanOrEqual(g.counts.seams * Math.round(se.Crystals[0]));
  });
  it('runs the spirit river from inside the cave down the stream, with wisps', () => {
    const r = WORLD.Landmarks.Glowdeep.River;
    const path = spiritRiverPath(stream, r, land.height);
    // A point every Step m (or closer), ending where the stream ends.
    for (let i = 1; i < path.length; i++) expect(Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2])).toBeLessThanOrEqual(r.Step + 1e-6);
    expect(path.length).toBeGreaterThanOrEqual(Math.floor((stream.length + r.Back) / r.Step));
    expect(path[path.length - 1]).toEqual(stream.points[stream.points.length - 1]);
    // It starts behind the cave mouth (inside the rock), the stream starts in front of it.
    const ahead = (p: [number, number, number]) => (p[0] - cave.x) * cave.ux + (p[2] - cave.z) * cave.uz;
    expect(ahead(path[0])).toBeLessThan(0);
    expect(ahead(stream.points[0])).toBeGreaterThan(0);
    expect(g.counts.river).toBeGreaterThan(stream.length);
    expect(g.counts.wisps).toBe(WORLD.Landmarks.Glowdeep.Wisps.Count);
  });
  it('has no river or wisps without a stream, and is the same every time', () => {
    const dry = new GlowdeepLandmarks(WORLD, land, null, null);
    expect(dry.river).toBeNull();
    expect(dry.counts.wisps).toBe(0);
    expect(new GlowdeepLandmarks(WORLD, land, stream, cave).counts).toEqual(g.counts);
  });
  it('rejects a bad river in the tuning', () => {
    const bad = structuredClone(WORLD) as WorldTuning;
    bad.Landmarks.Glowdeep.River.Step = 0;
    expect(() => validateWorldTuning(bad, CORE_HALF)).toThrow(/Glowdeep.River/);
  });
});

describe('Monkey Crown landmarks', () => {
  const m = new MonkeyCrownLandmarks(WORLD, land);
  const t = WORLD.Landmarks.MonkeyCrown;
  const a = area('monkeycrown');
  it('flattens the summit for the throne (Shape.Top)', () => {
    const top = a.t.Shape.Top!;
    const h0 = land.height(a.cx, a.cz);
    // Across most of the flat top the ground stays within the left-over noise of the centre.
    for (const ang of [0, 1.6, 3.2, 4.8]) {
      const d = top * 0.8 * a.rx;
      expect(Math.abs(land.height(a.cx + Math.cos(ang) * d, a.cz + Math.sin(ang) * d) - h0)).toBeLessThan(a.t.Shape.Noise * 0.5);
    }
    expect(land.height(a.cx + a.rx * 0.6, a.cz)).toBeLessThan(h0 - 40);
  });
  it('puts the throne at the summit facing the clearing, crown trees round it, platforms and vines', () => {
    expect(m.throneAt).toEqual([a.cx, a.cz]);
    expect(m.throneFacing[0] * -a.cx + m.throneFacing[1] * -a.cz).toBeGreaterThan(0);
    expect(m.counts.trees).toBeGreaterThan(t.CrownTrees.Count / 2);
    expect(m.counts.platforms).toBe(m.counts.trees);
    expect(m.counts.vines).toBeGreaterThan(m.counts.trees * 2);
    for (const [x, z] of m.treeAt) {
      expect(areaDistance(a, x, z)).toBeLessThan(t.CrownTrees.Ring[1] * 1.3);
      const fx = a.cx + m.throneFacing[0] * t.CrownTrees.ThroneGap;
      const fz = a.cz + m.throneFacing[1] * t.CrownTrees.ThroneGap;
      expect(Math.hypot(x - fx, z - fz)).toBeGreaterThanOrEqual(t.CrownTrees.ThroneGap);
    }
  });
  it('rejects Top on a shape that is not a peak', () => {
    const bad = structuredClone(WORLD) as WorldTuning;
    bad.Areas.find((it) => it.Id === 'hawkcliffs')!.Shape.Top = 0.2;
    expect(() => validateWorldTuning(bad, CORE_HALF)).toThrow(/Shape.Top/);
  });
});

describe('Hawk Cliffs landmarks', () => {
  const h = new HawkCliffsLandmarks(WORLD, land);
  const t = WORLD.Landmarks.HawkCliffs;
  it('puts the nests on the rim, near the top height', () => {
    expect(h.counts.nests).toBeGreaterThan(t.Nests.Count / 2);
    for (const [x, y, z] of h.nestAt) {
      expect(y).toBeGreaterThan(h.topHeight - t.Nests.RimDrop);
      expect(areaDistance(area('hawkcliffs'), x, z)).toBeGreaterThan(0.6);
    }
  });
  it('has bent trees on the top and spires below it', () => {
    expect(h.counts.trees).toBeGreaterThan(5);
    expect(h.counts.spires).toBeGreaterThan(2);
  });
  it('is the same every time', () => {
    expect(new HawkCliffsLandmarks(WORLD, land).nestAt).toEqual(h.nestAt);
  });
});
