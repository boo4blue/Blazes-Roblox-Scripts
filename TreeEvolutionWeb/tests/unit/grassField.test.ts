// The grass field (world/terrain/grassField.ts): density rings, the per-patch mesh choice, the even blade layout.
import { describe, expect, it } from 'vitest';
import { GrassField as G } from '../../src/config/webTuning';
import { WORLD } from '../../src/data/worldTypes';
import { bladeLayout, GrassField, grassFieldOn, MESH_SHARES, patchBucket, ringDensity } from '../../src/world/terrain/grassField';
import { createLand } from '../../src/world/terrain/worldHeight';

const rings = G.rings.high;

describe('grass field', () => {
  it('thins from full to half to a quarter to an eighth to none, continuously', () => {
    expect(ringDensity(0, rings)).toBe(1);
    expect(ringDensity(rings[0], rings)).toBeCloseTo(1);
    expect(ringDensity(rings[1], rings)).toBeCloseTo(0.5);
    expect(ringDensity(rings[2], rings)).toBeCloseTo(0.25);
    expect(ringDensity(rings[3], rings)).toBeCloseTo(0.125);
    expect(ringDensity(rings[4], rings)).toBeCloseTo(0);
    let prev = 1;
    for (let d = 0; d <= rings[4] + 5; d += 0.25) {
      const v = ringDensity(d, rings);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
  });

  it('gives a patch enough blades for where the camera can be before the next regather', () => {
    const slack = G.rebuildStep;
    const share = MESH_SHARES;
    for (let near = 0; near <= rings[4] + 3; near += 0.1) {
      const b = patchBucket(near, rings, slack);
      if (b < 0) {
        expect(near).toBeGreaterThan(rings[4]);
        continue;
      }
      // Wherever the camera moves within `slack`, the density at the patch never needs more than the mesh has.
      expect(ringDensity(Math.max(0, near - slack), rings)).toBeLessThanOrEqual(share[b] + 1e-9);
    }
  });

  it('lays blades out evenly: the first quarter already spreads over the whole patch', () => {
    const n = G.blades.high;
    const { position, blade } = bladeLayout(n);
    expect(position.length).toBe(n * 9 * 3);
    const quarter = n / 4;
    const cells = new Set<number>();
    for (let i = 0; i < quarter; i++) {
      const u = blade[i * 9 * 4];
      const v = blade[i * 9 * 4 + 1];
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      cells.add(Math.floor(u * 4) * 4 + Math.floor(v * 4));
      expect(blade[i * 9 * 4 + 2]).toBeLessThan(0.25 + 1e-9); // rank: the first quarter is kept longest
    }
    expect(cells.size).toBeGreaterThanOrEqual(12); // of 16 quarter-cells
  });

  it('is on for every quality, grows on dry ground and up to the water, not in it', () => {
    expect(grassFieldOn('high')).toBe(true);
    expect(grassFieldOn('medium')).toBe(true);
    expect(grassFieldOn('low')).toBe(true);
    const land = createLand(() => 0, WORLD);
    const field = new GrassField(WORLD, land, (x) => x > 100, 'high');
    const dry = field.patchAt(10, 10);
    expect(dry).not.toBeNull();
    expect(dry![10]).toBeGreaterThanOrEqual(G.minDensity); // density never below the floor
    expect(Array.from(dry!.slice(12, 16))).toEqual([0, 0, 0, 0]); // no wet corner
    expect(field.patchAt(60, 0)).toBeNull(); // x 120..122 m: all in water
    expect(field.patchAt(50, 0)).toBeNull(); // x 100..102: wet in the middle and on one side
    // A shore patch wet only on its far side (water from x 101.5) keeps its grass, its two wet corners marked.
    const shore = new GrassField(WORLD, land, (x) => x > 101.5, 'high').patchAt(50, 0);
    expect(shore).not.toBeNull();
    expect(Array.from(shore!.slice(12, 16))).toEqual([0, 1, 0, 1]);
    field.update(0, 0, true);
    const [full, half, quarter, eighth] = field.counts;
    expect(full).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(full);
    expect(quarter).toBeGreaterThan(0);
    expect(eighth).toBeGreaterThan(0);
    const low = new GrassField(WORLD, land, () => false, 'low');
    expect(low.enabled).toBe(true);
    low.update(0, 0, true);
    expect(low.counts.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });

  it('Settings "Grass density" thins every mesh at once and is clamped', () => {
    const land = createLand(() => 0, WORLD);
    const field = new GrassField(WORLD, land, () => false, 'high');
    const n = G.blades.high;
    expect(field.bladesPerPatch).toEqual(MESH_SHARES.map((s) => Math.ceil(n * s)));
    field.setAmount(0.5);
    expect(field.amount).toBe(0.5);
    expect(field.bladesPerPatch).toEqual(MESH_SHARES.map((s) => Math.ceil(n * s * 0.5)));
    field.setAmount(0);
    expect(field.amount).toBe(G.amount.min);
    field.setAmount(5);
    expect(field.amount).toBe(G.amount.max);
    field.setAmount(Number.NaN);
    expect(field.amount).toBe(G.amount.default);
  });

  it('auto quality thins the grass for this session, down to its floor, keeping the setting', () => {
    const land = createLand(() => 0, WORLD);
    const field = new GrassField(WORLD, land, () => false, 'medium');
    field.setAmount(0.8);
    expect(field.thinForSpeed()).toBe(true);
    expect(field.effectiveAmount).toBeCloseTo(0.8 - G.auto.step);
    expect(field.amount).toBe(0.8); // the Settings value is kept
    let steps = 0;
    while (field.thinForSpeed()) steps++;
    expect(steps).toBeLessThan(10);
    expect(field.effectiveAmount).toBeCloseTo(G.auto.min);
    expect(field.bladesPerPatch[0]).toBe(Math.ceil(G.blades.medium * G.auto.min));
    field.setAmount(0.3); // the player can still go lower than the cap
    expect(field.effectiveAmount).toBe(0.3);
    expect(field.thinForSpeed()).toBe(false);
  });
});
