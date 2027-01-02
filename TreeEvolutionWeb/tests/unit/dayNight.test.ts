// Day / night clock and level maths.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { DayNightClock, formatClock } from '../../src/game/dayNight';
import { Evolution } from '../../src/game/evolution';
import { rollLevel } from '../../src/game/creatureStats';

const tuning = tuningJson as unknown as Tuning;

describe('day / night', () => {
  it('starts on day 1 just after dawn and alternates 10 min day / 10 min night', () => {
    const c = new DayNightClock(tuning.DayNight);
    expect(c.dayNumber).toBe(1);
    expect(c.isDay).toBe(true);
    expect(formatClock(c)).toBe('Day 1 · Day 9:15 left');
    expect(c.advance(600 - 45 + 1)).toBe(0);
    expect(c.isDay).toBe(false);
    expect(formatClock(c)).toBe('Day 1 · Night 9:59 left');
  });

  it('reports each dawn once; the first after one full day', () => {
    const c = new DayNightClock(tuning.DayNight);
    let dawns = 0;
    for (let t = 0; t < 1200 * 3; t += 0.5) dawns += c.advance(0.5);
    expect(dawns).toBe(3);
    expect(c.dayNumber).toBe(4);
  });

  it('light is dim at the phase edges and full in the middle', () => {
    const c = new DayNightClock({ ...tuning.DayNight, StartSeconds: 0 });
    expect(c.daylight().colorMix).toBeCloseTo(0.5, 6);
    c.advance(300);
    expect(c.daylight()).toMatchObject({ isDay: true, strength: 1, colorMix: 1 });
    c.advance(600);
    expect(c.daylight()).toMatchObject({ isDay: false, strength: 1, colorMix: 0 });
  });

  it('save restore keeps the clock', () => {
    const c = new DayNightClock(tuning.DayNight);
    c.restore(1200 * 2 + 700);
    expect(c.dayNumber).toBe(3);
    expect(c.isDay).toBe(false);
  });

  it('evolution only grows and reports why', () => {
    const e = new Evolution();
    const seen: string[] = [];
    e.onGain((a, r) => seen.push(`${r}:${a}`));
    e.add(0.1, 'dawn');
    e.add(-1, 'kill');
    expect(e.points).toBeCloseTo(0.1, 6);
    expect(seen).toEqual(['dawn:0.1']);
  });

  it('levels roll across the whole range', () => {
    const hare = tuning.Objects.find((o) => o.Id === 'animal_hare')!.Level!;
    const seen = new Set<number>();
    for (let i = 0; i < 100; i++) seen.add(rollLevel(hare, () => i / 100));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
