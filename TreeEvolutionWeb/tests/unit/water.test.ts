import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/data/worldTypes';
import { compileAreas } from '../../src/world/terrain/areas';
import { planLake, planStream, streamDistance, WaterBodies } from '../../src/world/water/waterBodies';

const areas = compileAreas(WORLD.Areas);
const mire = areas.find((a) => a.t.Id === 'mire')!;
// A bowl round a point inside the mire, 20 m deep, flat ground elsewhere at 10 m.
const low = { x: mire.cx + 10, z: mire.cz - 5 };
const bowl = (x: number, z: number) => 10 - 20 * Math.max(0, 1 - Math.hypot(x - low.x, z - low.z) / 60);

describe('open-world water', () => {
  it('fills the lowest ground of its area to LevelAboveFloor', () => {
    const lake = planLake(WORLD.Water, areas, bowl)!;
    expect(lake.name).toBe(WORLD.Water.Lake.Name);
    expect(Math.hypot(lake.floor.x - low.x, lake.floor.z - low.z)).toBeLessThanOrEqual(WORLD.Water.Lake.SearchStep * 1.5);
    expect(lake.level).toBeCloseTo(lake.floor.y + WORLD.Water.Lake.LevelAboveFloor, 6);
  });

  it('finds the lake from its shore but not from dry ground', () => {
    const lake = planLake(WORLD.Water, areas, bowl)!;
    const w = new WaterBodies(lake, null, bowl);
    expect(w.near(low.x, low.z, 0)).toEqual({ name: lake.name, kind: 'lake' });
    // The water's edge: where the bowl rises above the level (~ radius 57 m here). 1 m outside, reach 2 m.
    const edge = 60 * (1 - (10 - lake.level) / 20);
    expect(w.near(low.x + edge + 1, low.z, 2)?.kind).toBe('lake');
    expect(w.near(low.x + edge + 6, low.z, 2)).toBeNull();
  });

  it('runs the stream downhill from the mouth and stops at the hollow', () => {
    // Ground falls toward the origin; the mouth faces it.
    const slope = (x: number, z: number) => Math.hypot(x, z) * 0.1;
    const mouth = { x: 360, z: 0, ux: -1, uz: 0 };
    const s = planStream(WORLD.Water, mouth, slope, WORLD.Shape.HollowEnd);
    expect(s.points.length).toBeGreaterThan(10);
    for (let i = 1; i < s.points.length; i++) expect(s.points[i][1]).toBeLessThanOrEqual(s.points[i - 1][1] + WORLD.Water.Stream.StopRise);
    const end = s.points[s.points.length - 1];
    expect(Math.hypot(end[0], end[2])).toBeLessThanOrEqual(WORLD.Shape.HollowEnd + 1e-6);
    expect(s.length).toBeLessThanOrEqual(WORLD.Water.Stream.MaxLength);
    expect(streamDistance(s, 300, 0)).toBeLessThan(0.5);
    const w = new WaterBodies(null, s, slope);
    expect(w.near(300, WORLD.Water.Stream.Width / 2 + 1, 2)?.kind).toBe('stream');
    expect(w.near(300, 20, 2)).toBeNull();
  });

  it('stops the stream where every way ahead climbs', () => {
    const pit = (x: number, _z: number) => Math.abs(x - 330) * 0.5; // a trough at x = 330
    const s = planStream(WORLD.Water, { x: 360, z: 0, ux: -1, uz: 0 }, pit, WORLD.Shape.HollowEnd);
    const end = s.points[s.points.length - 1];
    expect(Math.abs(end[0] - 330)).toBeLessThanOrEqual(WORLD.Water.Stream.Step);
  });
});
