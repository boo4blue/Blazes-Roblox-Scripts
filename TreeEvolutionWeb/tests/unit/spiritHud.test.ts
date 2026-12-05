// Spirit HUD numbers: rounded down to one decimal, whole numbers without one.
import { describe, expect, it } from 'vitest';
import { formatValue } from '../../src/ui/spiritHud';

describe('spirit HUD values', () => {
  it('rounds down to one decimal and drops ".0"', () => {
    expect(formatValue(7.5)).toBe('7.5');
    expect(formatValue(4.96)).toBe('4.9');
    expect(formatValue(4.94)).toBe('4.9');
    expect(formatValue(5)).toBe('5');
    expect(formatValue(0)).toBe('0');
    expect(formatValue(29.999)).toBe('29.9');
    expect(formatValue(30)).toBe('30');
    expect(formatValue(123.7)).toBe('123');
    expect(formatValue(NaN)).toBe('0');
  });
});
