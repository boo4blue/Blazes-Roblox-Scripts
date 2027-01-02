import { describe, expect, it } from 'vitest';
import { gradeColor } from '../../src/render/colorGrade';
import { ColorGrade } from '../../src/config/webTuning';

describe('colour grade', () => {
  it('leaves mid grey where it is', () => {
    const [r, g, b] = gradeColor([ColorGrade.midGrey, ColorGrade.midGrey, ColorGrade.midGrey]);
    expect(r).toBeCloseTo(ColorGrade.midGrey, 5);
    expect(g).toBeCloseTo(r, 5);
    expect(b).toBeCloseTo(r, 5);
  });
  it('lowers contrast: white comes down, black comes up', () => {
    expect(gradeColor([1, 1, 1])[0]).toBeLessThan(1);
    expect(gradeColor([0, 0, 0])[0]).toBeGreaterThan(0);
  });
  it('adds saturation: a green moves further from grey', () => {
    const c: [number, number, number] = [0.3, 0.6, 0.3];
    const out = gradeColor(c);
    expect(out[1] - out[0]).toBeGreaterThan((c[1] - c[0]) * ColorGrade.contrast);
  });
  it('stays in 0..1', () => {
    for (const v of gradeColor([1, 0, 1])) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
