// Verdant Aura (upgrade effect SpiritField).
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { SPIRIT_FIELD, UPGRADES, validateSpiritField } from '../../src/data/upgradeTypes';
import { SpiritField } from '../../src/game/spiritField';
import { TreeResources } from '../../src/game/treeResources';
import { TreeUpgrades } from '../../src/game/upgrades';
import type { Interactable } from '../../src/game/interactable';

function creature(friend: boolean, health = 5, max = 10) {
  const c = { friend, health, isCreatureForm: () => true, getHealth: () => c.health, maxHealth: () => max, healBy: (n: number) => (c.health = Math.min(max, c.health + n)) };
  return c;
}

function aura(level: number) {
  return new SpiritField(SPIRIT_FIELD, { level: () => level, trunk: () => ({ x: 10, z: 0 }), isFriendly: (it) => (it as unknown as { friend: boolean }).friend });
}

describe('Verdant Aura', () => {
  it('is off until bought', () => {
    const a = aura(0);
    expect(a.radius()).toBe(0);
    expect(a.inside(10, 0)).toBe(false);
    expect(a.speedFactor(10, 0, creature(false) as unknown as Interactable)).toBe(1);
    expect(a.regenBonus()).toBe(0);
  });

  it('grows its ring and slows only wild creatures inside, down to the floor', () => {
    const a = aura(2);
    expect(a.radius()).toBeCloseTo(SPIRIT_FIELD.BaseRadius + 2 * SPIRIT_FIELD.RadiusPerLevel);
    const wild = creature(false) as unknown as Interactable;
    const friend = creature(true) as unknown as Interactable;
    expect(a.speedFactor(11, 0, wild)).toBeCloseTo(1 - 2 * SPIRIT_FIELD.SlowPerLevel);
    expect(a.speedFactor(11, 0, friend)).toBe(1);
    expect(a.speedFactor(10 + a.radius() + 0.1, 0, wild)).toBe(1);
    expect(aura(50).wildSpeed()).toBeCloseTo(SPIRIT_FIELD.MinSpeedFactor);
  });

  it('heals friendly creatures inside (world time), never wild ones', () => {
    const a = aura(1);
    const f = creature(true);
    const w = creature(false);
    a.tend(f as unknown as Interactable, 10, 1, 10);
    a.tend(w as unknown as Interactable, 10, 1, 10);
    expect(f.health).toBeCloseTo(5 + SPIRIT_FIELD.HealFractionPerSecond * 10 * 10);
    expect(w.health).toBe(5);
    const far = creature(true);
    a.tend(far as unknown as Interactable, 30, 0, 10);
    expect(far.health).toBe(5);
  });

  it('raises Mana and Nature Energy regen through TreeResources', () => {
    const res = new TreeResources();
    res.configure((tuningJson as unknown as Tuning).Resources);
    const baseMana = res.regenPerSecond('Mana');
    const baseEnergy = res.regenPerSecond('NatureEnergy');
    const up = new TreeUpgrades(UPGRADES);
    up.restore({ verdant_aura: 3 });
    const a = new SpiritField(SPIRIT_FIELD, { level: () => up.bonus('SpiritField'), trunk: () => ({ x: 0, z: 0 }), isFriendly: () => false });
    res.applyBonuses(0, 1 + a.regenBonus(), 1 + a.regenBonus());
    expect(res.regenPerSecond('Mana')).toBeCloseTo(baseMana * (1 + 3 * SPIRIT_FIELD.RegenPerLevel));
    expect(res.regenPerSecond('NatureEnergy')).toBeCloseTo(baseEnergy * (1 + 3 * SPIRIT_FIELD.RegenPerLevel));
  });

  it('rejects bad tuning', () => {
    expect(() => validateSpiritField({ ...SPIRIT_FIELD, MinSpeedFactor: 0 })).toThrow();
    expect(() => validateSpiritField({ ...SPIRIT_FIELD, BaseRadius: 0 })).toThrow();
  });
});
