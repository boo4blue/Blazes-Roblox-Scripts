import { describe, expect, it } from 'vitest';
import { leafSprigGeometry } from '../../src/world/growth/leafSprig';

describe('branch leaf sprig', () => {
  it('builds leaf cards with the leaf-picture attributes, wind 0..1, around the blade frame', () => {
    const g = leafSprigGeometry(0.11);
    for (const a of ['position', 'uv', 'color', 'leaf', 'clump', 'wind']) expect(g.getAttribute(a), a).toBeTruthy();
    const pos = g.getAttribute('position');
    expect(pos.count).toBeGreaterThan(0);
    const wind = g.getAttribute('wind');
    for (let i = 0; i < wind.count; i++) {
      expect(wind.getX(i)).toBeGreaterThanOrEqual(0);
      expect(wind.getX(i)).toBeLessThanOrEqual(1);
    }
    g.computeBoundingBox();
    const b = g.boundingBox!;
    expect(b.max.y).toBeGreaterThan(0.03);
    expect(Math.max(b.max.x - b.min.x, b.max.y - b.min.y)).toBeLessThan(0.6); // a sprig, not a crown
  });
  it('is deterministic and rejects a bad size', () => {
    const a = leafSprigGeometry(0.11, 3).getAttribute('position').array;
    const b = leafSprigGeometry(0.11, 3).getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(() => leafSprigGeometry(0)).toThrow();
  });
});
