import { describe, expect, it } from 'vitest';
import { AREA_LIFE, validateAreaLife } from '../../src/data/areaLifeTypes';
import { bossBeaten, bossOptions, spiritBossBlock, treePowerLevel, wayStronger } from '../../src/game/bossChoice';

const T = AREA_LIFE;
const boss = (health: number, distance = 2, level = 20) => ({ level, health, maxHealth: 100, followers: 10, distance });
const chooser = (spiritLevel = 5, treeTier = 0, busy = '') => ({ spiritSummoned: spiritLevel > 0, spiritLevel, spiritBusy: busy, treeTier });

describe('boss choice', () => {
  it('is beaten only at the floor (plus its margin)', () => {
    const floor = T.Boss.FloorFraction * 100;
    expect(bossBeaten(T.Boss, floor, 100)).toBe(true);
    expect(bossBeaten(T.Boss, floor * (1 + T.Boss.BeatenMargin), 100)).toBe(true);
    expect(bossBeaten(T.Boss, floor * (1 + T.Boss.BeatenMargin) + 0.01, 100)).toBe(false);
    expect(bossBeaten(T.Boss, 50, 100)).toBe(false);
  });

  it('offers spare and kill only once beaten, and only within reach', () => {
    const fresh = bossOptions(T, boss(80), chooser());
    expect(fresh.beaten).toBe(false);
    expect(fresh.spare).not.toBe('');
    expect(fresh.kill).not.toBe('');
    const won = bossOptions(T, boss(1), chooser());
    expect(won.beaten).toBe(true);
    expect(won.spare).toBe('');
    expect(won.kill).toBe('');
    expect(won.possess).toBe(''); // summoned, free, the boss beaten
    const far = bossOptions(T, boss(1, T.Boss.MenuReach + 1), chooser());
    expect(far.kill).toMatch(/Come within/);
    expect(far.possess).toMatch(/Come within/);
  });

  it('lets a way stronger spirit take it untouched, but not a slightly stronger one', () => {
    expect(spiritBossBlock(T, 20 + T.Tame.WayStrongerLevels, boss(100))).toBe('');
    expect(spiritBossBlock(T, 21, boss(100))).toMatch(/Beat it down/);
    expect(bossOptions(T, boss(100), chooser(0)).possess).toMatch(/Summon/);
    expect(bossOptions(T, boss(1), chooser(5, 0, 'Release her current body first')).possess).toMatch(/Release/);
  });

  it('lets the tree tame it only when its tier is way above the boss', () => {
    expect(treePowerLevel(T.Tame, 0)).toBe(T.Tame.TreeTierLevels[0]);
    expect(treePowerLevel(T.Tame, 99)).toBe(T.Tame.TreeTierLevels[T.Tame.TreeTierLevels.length - 1]);
    const top = T.Tame.TreeTierLevels.length - 1;
    const lv = treePowerLevel(T.Tame, top) - T.Tame.WayStrongerLevels;
    expect(wayStronger(T.Tame, treePowerLevel(T.Tame, top), lv)).toBe(true);
    expect(bossOptions(T, boss(100, 2, lv), chooser(5, top)).tame).toBe('');
    expect(bossOptions(T, boss(100, 2, lv + 1), chooser(5, top)).tame).toMatch(/needs Lv/);
  });

  it('rejects bad 4c numbers', () => {
    const a = structuredClone(T);
    a.Boss.SpareHealFraction = a.Boss.FloorFraction;
    expect(() => validateAreaLife(a)).toThrow(/SpareHealFraction/);
    const b = structuredClone(T);
    b.Tame.TreeTierLevels = [30, 10];
    expect(() => validateAreaLife(b)).toThrow(/TreeTierLevels/);
  });
});
