import { describe, expect, it } from 'vitest';
import { sizeScale } from '../../src/game/possessionCamera';
import { BEAST } from '../../src/data/beastTypes';

describe('possession camera size scale', () => {
  const t = BEAST.Possession.Camera;
  it('keeps small bodies at the base distances', () => {
    expect(sizeScale(0, t.SizeReference, t.MaxSizeScale)).toBe(1);
    expect(sizeScale(t.SizeReference * 0.5, t.SizeReference, t.MaxSizeScale)).toBe(1);
    expect(sizeScale(t.SizeReference, t.SizeReference, t.MaxSizeScale)).toBe(1);
  });
  it('pulls back in proportion for big bodies, up to the cap', () => {
    expect(sizeScale(3, 0.45, 10)).toBeCloseTo(3 / 0.45);
    expect(sizeScale(100, 0.45, 10)).toBe(10);
    expect(sizeScale(NaN, 0.45, 10)).toBe(1);
  });
});
