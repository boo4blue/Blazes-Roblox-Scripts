// The grass field (world/terrain/grassField.ts): density rings, the per-patch mesh choice, the even blade layout.
import { describe, expect, it } from 'vitest';
import { GrassField as G } from '../../src/config/webTuning';
import { WORLD } from '../../src/data/worldTypes';
import { bladeLayout, GrassField, grassFieldOn, patchBucket, ringDensity } from '../../src/world/terrain/grassField';
import { createLand } from '../../src/world/terrain/worldHeight';

const rings = G.rings.high;

describe('grass field', () => {
  it('thins from full to half to a quarter to none, continuously', () => {
    expect(ringDensity(0, rings)).toBe(1);
    expect(ringDensity(rings[0], rings)).toBeCloseTo(1);
    expect(ringDensity(rings[1], rings)).toBeCloseTo(0.5);
    expect(ringDensity(rings[2], rings)).toBeCloseTo(0.25);
    expect(ringDensity(rings[3], rings)).toBeCloseTo(0);
    let prev = 1;
    for (let d = 0; d <= rings[3] + 5; d += 0.25) {
      const v = ringDensity(d, rings);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
  });

  it('gives a patch enough blades for where the camera can be before the next regather', () => {
    const slack = G.rebuildStep;
    const share = [1, 0.5, 0.25];
    for (let near = 0; near <= rings[3] + 3; near += 0.1) {
      const b = patchBucket(near, rings, slack);
      if (b < 0) {
        expect(near).toBeGreaterThan(rings[3]);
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

  it('is on for High and Medium only, grows on flat dry ground and not in water', () => {
    expect(grassFieldOn('high')).toBe(true);
    expect(grassFieldOn('medium')).toBe(true);
    expect(grassFieldOn('low')).toBe(false);
    const land = createLand(() => 0, WORLD);
    const field = new GrassField(WORLD, land, (x) => x > 100, 'high');
    const dry = field.patchAt(10, 10);
    expect(dry).not.toBeNull();
    expect(dry![10]).toBeGreaterThan(0); // density
    expect(field.patchAt(60, 0)).toBeNull(); // x 120 m: wet
    field.update(0, 0, true);
    const [full, half, quarter] = field.counts;
    expect(full).toBeGreaterThan(0);
    expect(half).toBeGreaterThan(full);
    expect(quarter).toBeGreaterThan(0);
    expect(new GrassField(WORLD, land, () => false, 'low').enabled).toBe(false);
  });
});
