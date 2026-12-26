import { describe, expect, it } from 'vitest';
import { UPGRADES, validateUpgrades } from '../../src/data/upgradeTypes';
import type { UpgradeDef } from '../../src/data/types';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';

const def = (o: Partial<UpgradeDef>): UpgradeDef => ({
  Id: 'x', DisplayName: 'X', Description: '', Icon: 'Plant', BaseCost: 1, CostGrowth: 1.6,
  Effects: [{ Effect: 'Capacity', PerLevel: 10 }], ...o,
} as UpgradeDef);

describe('upgrade list', () => {
  it('ships valid, uncapped upgrades', () => {
    expect(UPGRADES.length).toBeGreaterThanOrEqual(4);
    for (const u of UPGRADES) expect(u.MaxLevel).toBeUndefined();
  });

  it('rejects bad defs', () => {
    expect(() => validateUpgrades([def({}), def({})])).toThrow(/duplicate/);
    expect(() => validateUpgrades([def({ BaseCost: 0 })])).toThrow(/BaseCost/);
    expect(() => validateUpgrades([def({ Effects: [] })])).toThrow(/Effects/);
    expect(() => validateUpgrades([def({ Effects: [{ Effect: 'Nope' as never, PerLevel: 1 }] })])).toThrow(/unknown/);
    expect(() => validateUpgrades([def({ MaxLevel: 0 })])).toThrow(/MaxLevel/);
  });
});

describe('TreeUpgrades without a cap', () => {
  it('keeps levelling with cost x CostGrowth and full effect each level', () => {
    const u = new TreeUpgrades([def({ Effects: [{ Effect: 'Capacity', PerLevel: 10 }, { Effect: 'Ironbark', PerLevel: 0.2 }] })]);
    const ev = new Evolution();
    ev.add(1e6, 'quest');
    for (let i = 0; i < 12; i++) {
      expect(u.nextCost('x')).toBeCloseTo(Math.pow(1.6, i));
      expect(u.buy('x', ev)).toBe(true);
    }
    expect(u.isMaxed('x')).toBe(false);
    expect(u.bonus('Capacity')).toBeCloseTo(120);
    expect(u.bonus('Ironbark')).toBeCloseTo(2.4);
    expect(u.bonus('Capacity', 'x')).toBeCloseTo(130);
  });

  it('honours MaxLevel when a def sets one, and restore clamps to it', () => {
    const u = new TreeUpgrades([def({ MaxLevel: 2 })]);
    u.restore({ x: 9 });
    expect(u.level('x')).toBe(2);
    expect(u.isMaxed('x')).toBe(true);
    const free = new TreeUpgrades([def({})]);
    free.restore({ x: 40 });
    expect(free.level('x')).toBe(40);
  });

  it('reads the Unreal single-effect shape too', () => {
    const u = new TreeUpgrades([{ Id: 'r', DisplayName: 'R', Description: '', Icon: 'Plant', Effect: 'RootReach', ValuePerLevel: 0.5, MaxLevel: 3, BaseCost: 1, CostGrowth: 2 } as UpgradeDef]);
    u.restore({ r: 2 });
    expect(u.bonus('RootReach')).toBeCloseTo(1);
  });
});
