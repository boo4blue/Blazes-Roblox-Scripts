import { describe, expect, it } from 'vitest';
import { coverKept } from '../../src/world/terrain/groundCover';

describe('coverKept (Graphics tab "Flowers & plants")', () => {
  const spots = Array.from({ length: 4000 }, (_, i) => [((i * 37) % 211) * 0.73, ((i * 53) % 197) * 0.91] as const);
  const share = (a: number) => spots.filter(([x, z]) => coverKept(x, z, a)).length / spots.length;
  it('keeps all at 100%, none at 0%, about the asked share between', () => {
    expect(share(1)).toBe(1);
    expect(share(0)).toBe(0);
    expect(share(0.5)).toBeGreaterThan(0.4);
    expect(share(0.5)).toBeLessThan(0.6);
  });
  it('lowering only removes spots', () => {
    for (const [x, z] of spots) if (coverKept(x, z, 0.3)) expect(coverKept(x, z, 0.6)).toBe(true);
  });
});
