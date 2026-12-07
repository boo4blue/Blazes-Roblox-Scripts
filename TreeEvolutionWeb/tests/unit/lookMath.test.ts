import { describe, expect, it } from 'vitest';
import { lookInvertY } from '../../src/config/webTuning';
import { dragToLookDegrees } from '../../src/core/lookMath';

describe('vertical camera look direction', () => {
  it('looks up when the pointer or finger is dragged upward by default', () => {
    expect(dragToLookDegrees(0, -100, 1000, {
      degreesPerScreenHeight: 90,
      sensitivity: 1,
      invertY: lookInvertY(false),
    })[1]).toBe(9);
  });

  it('looks down on an upward drag only when the user enables invert vertical look', () => {
    expect(dragToLookDegrees(0, -100, 1000, {
      degreesPerScreenHeight: 90,
      sensitivity: 1,
      invertY: lookInvertY(true),
    })[1]).toBe(-9);
  });
});
