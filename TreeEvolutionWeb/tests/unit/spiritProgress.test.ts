// Spirit Servant's own progression: skill points, Auto, forms, quests, upgrades, Spirit Essence, saves.
import { describe, expect, it } from 'vitest';
import { SPIRIT } from '../../src/data/spiritTypes';
import { SPIRIT_PROGRESS as T, validateSpiritProgress } from '../../src/data/spiritProgressTypes';
import { SpiritProgress } from '../../src/game/spiritProgress';
import { spiritStats } from '../../src/game/spiritXp';

function make(level = SPIRIT.Level.Start) {
  const st = { level, xp: 0, notes: [] as string[] };
  const p = new SpiritProgress(SPIRIT.Level.Start, {
    level: () => st.level,
    baseStats: () => spiritStats(SPIRIT.Level, st.level),
    addXp: (n) => (st.xp += n),
    notify: (t) => st.notes.push(t),
  });
  return { p, st };
}

describe('spirit skill points', () => {
  it('earns PerLevel per level above her start; points raise her stats', () => {
    const { p, st } = make();
    expect(p.points.free(st.level)).toBe(0);
    expect(p.spendPoint('health')).toMatch(/No free points/);
    st.level += 3;
    expect(p.points.free(st.level)).toBe(3 * T.Points.PerLevel);
    const base = spiritStats(SPIRIT.Level, st.level);
    expect(p.spendPoint('health')).toBe('');
    expect(p.spendPoint('power')).toBe('');
    const now = p.apply(base);
    const per = (id: 'health' | 'power') => T.Points.Stats.find((s) => s.Id === id)!.PerPoint;
    expect(now.maxHealth).toBeCloseTo(base.maxHealth * (1 + per('health')), 6);
    expect(now.attack).toBeCloseTo(base.attack * (1 + per('power')), 6);
    expect(now.speed).toBeCloseTo(base.speed, 6);
    expect(p.points.free(st.level)).toBe(3 * T.Points.PerLevel - 2);
  });

  it('Auto spends free points evenly, now and on each level up', () => {
    const { p, st } = make(SPIRIT.Level.Start + 6);
    p.setAuto(true);
    expect(p.points.free(st.level)).toBe(0);
    expect(p.points.points('health')).toBe(1);
    expect(p.points.points('dash')).toBe(1);
    st.level += 1;
    p.onLevel();
    expect(p.points.points('health')).toBe(2); // fewest first, list order on ties
  });

  it('defense stops at MaxDefense', () => {
    const { p, st } = make(SPIRIT.Level.Start + 200);
    while (!p.spendPoint('defense'));
    expect(p.apply(spiritStats(SPIRIT.Level, st.level)).defense).toBeLessThanOrEqual(T.Points.MaxDefense + 1e-9);
    expect(p.pointBlock('defense')).not.toBe('');
  });
});

describe('spirit forms', () => {
  it('needs the level and the Spirit Essence; multiplies her stats', () => {
    const next = T.Forms[1];
    const { p, st } = make(next.Level - 1);
    p.essence.add(next.Cost);
    expect(p.evolve()).toMatch(/Needs Lv/);
    st.level = next.Level;
    p.essence.spend(p.essence.amount);
    expect(p.evolve()).toMatch(/Spirit Essence/);
    p.essence.add(next.Cost);
    const base = spiritStats(SPIRIT.Level, st.level);
    expect(p.evolve()).toBe('');
    expect(p.forms.current.Name).toBe(next.Name);
    expect(p.essence.amount).toBeCloseTo(0, 6);
    expect(p.apply(base).maxHealth).toBeCloseTo(base.maxHealth * next.StatMultiplier, 6);
    expect(st.notes.at(-1)).toMatch(next.Name);
  });
});

describe('spirit quests and essence', () => {
  it('kills in her own body, flying and deliveries fill quests; claiming pays essence + XP and raises the next', () => {
    const { p, st } = make();
    const kill = T.Quests.Kinds.find((q) => q.Kind === 'kill')!;
    for (let i = 0; i < kill.Target; i++) p.onKill(2, i > 0); // the first one was in a body: no quest count
    expect(p.quests.view('kill').progress).toBe(kill.Target - 1);
    expect(p.essence.amount).toBeCloseTo(kill.Target * (T.Essence.PerKill + 2 * T.Essence.PerKillLevel), 6);
    expect(p.claimQuest('kill')).toMatch(/Not done/);
    p.onKill(1, true);
    const before = p.essence.amount;
    expect(p.claimQuest('kill')).toBe('');
    expect(p.essence.amount).toBeCloseTo(before + kill.Essence, 6);
    expect(st.xp).toBe(kill.Xp);
    const v = p.quests.view('kill');
    expect(v.progress).toBe(0);
    expect(v.target).toBe(Math.round(kill.Target * (1 + T.Quests.GrowthPerDone)));
    p.onFly(120);
    expect(p.quests.view('fly').progress).toBe(120);
    const got = p.onDeliver(20);
    expect(got).toBeCloseTo(20 * T.Essence.PerDeliveredUnit, 6);
    expect(p.quests.view('carry').progress).toBe(20);
  });
});

describe('spirit upgrades', () => {
  it('costs BaseCost × CostGrowth^level, with no level cap', () => {
    const { p } = make();
    const u = T.Upgrades.find((x) => x.Id === 'regen')!;
    expect(u.MaxLevel).toBeUndefined();
    expect(p.buyUpgrade('regen')).toMatch(/Needs/);
    p.essence.add(1e9);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const before = p.essence.amount;
      const cost = Math.round(u.BaseCost * Math.pow(u.CostGrowth, i));
      expect(p.buyUpgrade('regen')).toBe('');
      expect(before - p.essence.amount).toBeCloseTo(cost, 6);
    }
    expect(p.upgradeScale('regen')).toBeCloseTo(1 + u.PerLevel * n, 6);
  });

  it('a shrinking upgrade (negative PerLevel) never reaches 0', () => {
    const { p } = make();
    const u = T.Upgrades.find((x) => x.Id === 'dashCooldown')!;
    p.essence.add(1e12);
    for (let i = 0; i < 30; i++) expect(p.buyUpgrade('dashCooldown')).toBe('');
    expect(p.upgradeScale('dashCooldown')).toBeCloseTo(Math.pow(1 + u.PerLevel, 30), 9);
    expect(p.upgradeScale('dashCooldown')).toBeGreaterThan(0);
  });
});

describe('spirit progress save', () => {
  it('round-trips and drops bad values', () => {
    const { p, st } = make(SPIRIT.Level.Start + 12);
    p.essence.add(500);
    p.spendPoint('speed');
    p.evolve();
    p.buyUpgrade('storage');
    p.onFly(50);
    const save = JSON.parse(JSON.stringify(p.toSave()));
    const q = make(st.level);
    q.p.restore(save);
    expect(q.p.toSave()).toEqual(p.toSave());
    q.p.restore({ essence: -5, points: { spent: { speed: 1e9, bogus: 3 } as never, auto: false }, form: 99, quests: { progress: { fly: NaN }, done: {} }, upgrades: { storage: 99 } });
    expect(q.p.essence.amount).toBe(0);
    expect(q.p.points.points('speed')).toBe(1e9); // no stat-point cap
    expect(q.p.forms.index).toBe(T.Forms.length - 1);
    expect(q.p.upgrades.level('storage')).toBe(99); // no upgrade level cap
    q.p.restore(undefined);
    expect(q.p.toSave()).toEqual({ essence: 0, points: { spent: {}, auto: false }, form: 0, quests: { progress: {}, done: {} }, upgrades: {} });
  });

  it('the tuning validates and rejects a broken form list', () => {
    expect(() => validateSpiritProgress({ ...T, Forms: [{ ...T.Forms[0], Cost: 5 }] })).toThrow(/starting form/);
  });
});
