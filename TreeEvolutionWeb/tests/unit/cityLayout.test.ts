// Phase D: New Hope City layout (world/city/cityLayout.ts) and its tuning validation.
import { describe, expect, it } from 'vitest';
import { CITY, validateCityTuning, type CityTuning } from '../../src/data/cityTypes';
import { buildCityLayout, cityCollide, cityGround, FACE_DIR } from '../../src/world/city/cityLayout';

const L = buildCityLayout(CITY);
const inside = (b: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;

describe('city layout', () => {
  it('is the same every time (fixed seed)', () => {
    expect(JSON.stringify(buildCityLayout(CITY))).toBe(JSON.stringify(L));
  });

  it('has a block grid and buildings that stay inside their blocks without overlapping', () => {
    expect(L.blocks.length).toBe(CITY.Grid.BlocksX * CITY.Grid.BlocksZ);
    expect(L.buildings.length).toBeGreaterThan(CITY.Grid.BlocksX * CITY.Grid.BlocksZ * 2);
    for (const b of L.buildings) {
      expect(b.x1).toBeGreaterThan(b.x0);
      expect(b.z1).toBeGreaterThan(b.z0);
      expect(L.blocks.some((k) => b.x0 >= k.x0 && b.x1 <= k.x1 && b.z0 >= k.z0 && b.z1 <= k.z1)).toBe(true);
    }
    for (let i = 0; i < L.buildings.length; i++)
      for (let j = i + 1; j < L.buildings.length; j++) {
        const a = L.buildings[i];
        const b = L.buildings[j];
        expect(a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0, `${i} overlaps ${j}`).toBe(false);
      }
  });

  it('puts each main building in its block, with a door on the sidewalk in front of it', () => {
    for (const m of CITY.MainBuildings) {
      const b = L.buildings.find((q) => q.main === m.Id)!;
      expect(b, m.Id).toBeDefined();
      expect(b.h).toBe(m.Height);
      const k = L.blocks.find((q) => q.bx === m.Block[0] && q.bz === m.Block[1])!;
      expect(b.x0 >= k.x0 && b.x1 <= k.x1 && b.z0 >= k.z0 && b.z1 <= k.z1).toBe(true);
      const d = L.doors.find((q) => q.id === m.Id)!;
      expect(d.face).toBe(b.face);
      for (const q of L.buildings) expect(inside(q, d.x, d.z), `${m.Id} door inside a building`).toBe(false);
      const [dx, dz] = FACE_DIR[d.face];
      const front = dx ? (dx > 0 ? b.x1 : b.x0) : dz > 0 ? b.z1 : b.z0;
      expect(Math.abs((dx ? d.x : d.z) - front)).toBeCloseTo(CITY.Props.MainDoorOut, 6);
    }
  });

  it('keeps signs under MaxSigns plus one per main building', () => {
    expect(L.signs.length).toBeLessThanOrEqual(CITY.Neon.MaxSigns + CITY.MainBuildings.length);
    expect(L.signs.filter((s) => s.main).length).toBe(CITY.MainBuildings.length);
    expect(L.signs.some((s) => s.vertical)).toBe(true);
  });

  it('raises the sidewalks and leaves the roads at 0', () => {
    const k = L.blocks[0];
    expect(cityGround(L, CITY, (k.x0 + k.x1) / 2, (k.z0 + k.z1) / 2)).toBe(CITY.Grid.SidewalkHeight);
    const g = L.gapsX[1];
    expect(cityGround(L, CITY, g.start + g.width / 2, (k.z0 + k.z1) / 2)).toBe(0);
  });

  it('pushes a body out of buildings and keeps it in the city, except down the gate road', () => {
    const b = L.buildings[5];
    const r = CITY.HumanRadius;
    const c = cityCollide(L, CITY, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, r);
    expect(inside({ x0: b.x0 - r, x1: b.x1 + r, z0: b.z0 - r, z1: b.z1 + r }, c.x, c.z)).toBe(false);
    const far = cityCollide(L, CITY, L.halfX * 3, L.halfZ * 3, r);
    expect(far).toEqual({ x: L.halfX, z: L.halfZ });
    // The gate sits outside the south edge on the central avenue: you can walk to it and a bit past.
    const gate = cityCollide(L, CITY, L.gate.x, L.gate.z, r);
    expect(gate.x).toBeCloseTo(L.gate.x, 6);
    expect(gate.z).toBeCloseTo(L.gate.z, 6);
    expect(cityCollide(L, CITY, L.halfX - 1, L.gate.z, r).z).toBe(-L.halfZ); // not off the edge elsewhere
  });

  it('validation refuses a broken city', () => {
    const bad = (f: (t: CityTuning) => void) => {
      const t = structuredClone(CITY) as CityTuning;
      f(t);
      return () => validateCityTuning(t);
    };
    expect(bad((t) => (t.MainBuildings[0].Block = [99, 0]))).toThrow(/outside the grid/);
    expect(bad((t) => (t.MainBuildings[1].Id = t.MainBuildings[0].Id))).toThrow(/unique/);
    expect(bad((t) => (t.Gate.RearmDistance = 0.1))).toThrow(/Gate/);
    expect(bad((t) => (t.Render.WindowRect = [0.5, 0.5, 0.6, 0.6]))).toThrow(/WindowRect/);
    expect(bad((t) => (t.Props.VendingSpan = [0.9, 0.1]))).toThrow(/VendingSpan/);
    expect(() => validateCityTuning(structuredClone(CITY))).not.toThrow();
  });
});
