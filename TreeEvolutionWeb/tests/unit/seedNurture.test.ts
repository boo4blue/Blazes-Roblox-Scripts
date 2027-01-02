// Seed Nurture: kept seeds, planting, helper trees, regen, save and rebirth.
import { describe, expect, it } from 'vitest';
import { SEED_NURTURE, validateSeedNurture } from '../../src/data/upgradeTypes';
import { SeedNurture } from '../../src/game/seedNurture';
import { rebornSave } from '../../src/game/rebirth';
import { RANK } from '../../src/data/rankTypes';

const DAY = 100;

function make(level = 1) {
  const st = { level, grown: 0, msgs: [] as string[] };
  const s = new SeedNurture(SEED_NURTURE, {
    level: () => st.level,
    ground: () => 0,
    trunk: () => ({ x: 0, z: 0 }),
    daySeconds: () => DAY,
    message: (m) => st.msgs.push(m),
    grown: () => st.grown++,
  });
  return { s, st };
}

describe('Seed Nurture', () => {
  it('keeps buried seeds only once bought', () => {
    const { s, st } = make(0);
    expect(s.keepSeed()).toBe(false);
    expect(s.stock).toBe(0);
    st.level = 1;
    expect(s.keepSeed()).toBe(true);
    expect(s.stock).toBe(1);
  });

  it('plants: the seed falls, takes root, grows over GrowDays and then adds regen', () => {
    const { s, st } = make(2);
    s.stock = 1;
    expect(s.plantBlock(0.3, 0)).toBe('Too close to the trunk');
    expect(s.plant(3, 2, 0)).toBe(true);
    expect(s.stock).toBe(0);
    expect(s.falling.length).toBe(1);
    for (let i = 0; i < 20; i++) s.tick(0.05); // 1 s: a 2 m fall takes ~0.64 s
    expect(s.falling.length).toBe(0);
    expect(s.trees.length).toBe(1);
    expect(s.regenBonus()).toBe(0);
    s.tick(SEED_NURTURE.GrowDays * DAY);
    expect(s.isGrown(s.trees[0])).toBe(true);
    expect(st.grown).toBe(1);
    expect(s.regenBonus()).toBeCloseTo(SEED_NURTURE.RegenPerTreePerLevel * 2);
  });

  it('refuses without seeds, too close to another tree, or past the cap', () => {
    const { s } = make(1);
    expect(s.plantBlock(3, 0)).toMatch(/No seeds/);
    s.stock = 50;
    s.plant(3, 0.01, 0);
    s.tick(1);
    expect(s.plantBlock(3.2, 0)).toMatch(/another helper/);
    for (let i = 0; i < 40; i++) s.plant(5 + i * 2, 0.01, 0);
    s.tick(1);
    expect(s.trees.length).toBe(SEED_NURTURE.MaxTrees);
    expect(s.plantBlock(200, 0)).toMatch(/At most/);
  });

  it('saves (a falling seed as a planted tree) and rebirth keeps the trees but not the stock', () => {
    const { s } = make(1);
    s.stock = 3;
    s.plant(4, 5, 0);
    const save = s.toSave();
    expect(save.stock).toBe(2);
    expect(save.trees).toEqual([{ x: 4, z: 0, growth: 0 }]);
    const { s: s2 } = make(1);
    s2.restore(save);
    expect(s2.trees.length).toBe(1);
    const reborn = rebornSave(RANK, { seeds: save } as never, { kind: 'legacy' });
    expect(reborn.seeds?.stock).toBe(0);
    expect(reborn.seeds?.trees.length).toBe(1);
  });

  it('rejects bad tuning', () => {
    expect(() => validateSeedNurture({ ...SEED_NURTURE, GrowDays: 0 })).toThrow();
  });
});
