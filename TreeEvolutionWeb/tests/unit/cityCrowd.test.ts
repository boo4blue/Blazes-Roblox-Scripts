// Phase D step 3: New Hope City's pedestrians (world/city/cityCrowd.ts).
import { describe, expect, it } from 'vitest';
import { CITY, validateCityTuning, type CityTuning } from '../../src/data/cityTypes';
import { buildCityLayout } from '../../src/world/city/cityLayout';
import { buildCrowd, crowdOut, walkerAt } from '../../src/world/city/cityCrowd';

const L = buildCityLayout(CITY);
const C = CITY.Crowd;
const crowd = buildCrowd(CITY, L);

describe('city crowd', () => {
  it('is the same every time, Count walkers with speeds and lanes in range', () => {
    expect(JSON.stringify(buildCrowd(CITY, L))).toBe(JSON.stringify(crowd));
    expect(crowd.length).toBe(C.Count);
    for (const w of crowd) {
      expect(Math.abs(w.speed)).toBeGreaterThanOrEqual(C.Speed[0]);
      expect(Math.abs(w.speed)).toBeLessThanOrEqual(C.Speed[1]);
      expect(w.lane).toBeGreaterThanOrEqual(C.Lane[0]);
      expect(w.lane).toBeLessThanOrEqual(C.Lane[1]);
    }
    expect(crowd.some((w) => w.speed < 0) && crowd.some((w) => w.speed > 0)).toBe(true);
  });

  it('walkers stay on their own block, on the sidewalk, outside every building', () => {
    for (const w of crowd.slice(0, 60)) {
      const b = L.blocks[w.block];
      for (const t of [0, 3.3, 47, 600]) {
        const p = walkerAt(L, w, t);
        expect(p.x).toBeGreaterThanOrEqual(b.x0 + C.Lane[0] - 1e-6);
        expect(p.x).toBeLessThanOrEqual(b.x1 - C.Lane[0] + 1e-6);
        const edge = Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z);
        expect(edge).toBeCloseTo(w.lane, 6); // on its lane, on the sidewalk
        for (const q of L.buildings) expect(p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1).toBe(false);
      }
    }
  });

  it('moves at its speed along the loop and faces where it walks', () => {
    const w = crowd[0];
    const a = walkerAt(L, w, 10);
    const b = walkerAt(L, w, 10.1);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    expect(d).toBeLessThanOrEqual(Math.abs(w.speed) * 0.1 + 1e-6);
    if (d > Math.abs(w.speed) * 0.099) expect(Math.atan2(b.z - a.z, b.x - a.x)).toBeCloseTo(a.heading, 4); // not on a corner
  });

  it('fewer are out at night', () => {
    expect(crowdOut(CITY, 0)).toBe(C.Count);
    expect(crowdOut(CITY, 1)).toBe(Math.round(C.Count * C.NightShare));
    expect(crowdOut(CITY, 0.5)).toBeLessThan(C.Count);
    expect(crowdOut(CITY, 0.5)).toBeGreaterThan(crowdOut(CITY, 1));
  });

  it('validation keeps lanes on the sidewalk', () => {
    const t = structuredClone(CITY) as CityTuning;
    t.Crowd.Lane = [0.5, CITY.Grid.Sidewalk + 1];
    expect(() => validateCityTuning(t)).toThrow(/Lane/);
  });
});
