import { describe, expect, it } from 'vitest';
import { SoilMotes } from '../../src/config/webTuning';
import { moteKinds } from '../../src/world/underground/soilMotes';

describe('soil motes', () => {
  it('splits the count into pebbles, glints and specks by the tuned fractions', () => {
    const n = 360;
    const kinds = moteKinds(n);
    const count = (k: number) => kinds.filter((x) => x === k).length;
    expect(kinds.length).toBe(n);
    expect(count(1)).toBe(Math.round(n * SoilMotes.pebbleFraction));
    expect(count(2)).toBe(Math.round(n * SoilMotes.glintFraction));
    expect(count(0)).toBe(n - count(1) - count(2));
  });
});
