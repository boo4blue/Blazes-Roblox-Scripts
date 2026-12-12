// Step 3: Tier rank, breakthroughs, lifespan, monster tiers, active skills and tuning validation.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { RANK, validateRankTuning, type RankTuning } from '../../src/data/rankTypes';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import { TreeRank, monsterTier, rankDamageFactor } from '../../src/game/treeRank';
import { ageYears, formatLife, lifeState } from '../../src/game/lifespan';
import { ActiveSkills } from '../../src/game/activeSkills';
import { TreeResources } from '../../src/game/treeResources';
import { TreeProgress } from '../../src/game/progress';
import type { TreeContext } from '../../src/game/actionEvaluator';

const tuning = tuningJson as unknown as Tuning;
const clone = (): RankTuning => JSON.parse(JSON.stringify(RANK));

function evo(points: number): Evolution {
  const e = new Evolution();
  e.restore(points);
  return e;
}

function treeCtx(rank: TreeRank): TreeContext {
  const resources = new TreeResources();
  resources.configure(tuning.Resources);
  return { resources, progress: new TreeProgress(), evolution: new Evolution(), upgrades: new TreeUpgrades(tuning.Upgrades ?? []), trunk: [0, 0, 0], tier: rank.tier };
}

describe('tree rank', () => {
  it('breaks through only with enough Evolution, spends it and opens a skill choice', () => {
    const r = new TreeRank(RANK);
    const cost = RANK.Tiers[0].BreakthroughCost;
    const e = evo(cost - 0.01);
    expect(r.breakthrough(e)).toBe('points');
    expect(r.tier).toBe(0);
    e.restore(cost + 0.5);
    expect(r.breakthrough(e)).toBe('ok');
    expect(r.tier).toBe(1);
    expect(e.points).toBeCloseTo(0.5);
    expect(r.choosing).toBe(true);
    expect(r.choices()).toEqual(['razor_leaves', 'morning_mist', 'drowse_spores']);
    // No second breakthrough until the skill is chosen.
    e.restore(1000);
    expect(r.breakthrough(e)).toBe('choosing');
    expect(r.choose('morning_mist')).toBe(true);
    expect(r.choose('razor_leaves')).toBe(false); // choice closed
    expect(r.skills).toEqual(['morning_mist']);
    expect(r.breakthrough(e)).toBe('ok');
    expect(r.tier).toBe(2);
    expect(r.choices()).toEqual(['razor_leaves', 'drowse_spores']);
    r.choose('drowse_spores');
    // No highest tier (user 2026-12-06): past the listed tiers they keep coming, made by tierDef().
    expect(r.isMax).toBe(false);
    expect(r.nextCost).toBeCloseTo(RANK.Endless.FirstCost);
    expect(r.breakthrough(e)).toBe('ok');
    expect(r.tier).toBe(3);
    expect(r.def.Name).toBe(`${RANK.Tiers[2].Name} +1`);
    expect(r.nextCost).toBeCloseTo(RANK.Endless.FirstCost * RANK.Endless.CostGrowth);
    expect(r.def.LifespanYears).toBeCloseTo(RANK.Tiers[2].LifespanYears * RANK.Endless.LifespanGrowth);
    expect(r.choosing).toBe(false); // endless tiers offer no new skill
  });

  it('adds Tier bonuses to the upgrade bonuses through a source', () => {
    const r = new TreeRank(RANK);
    const up = new TreeUpgrades(tuning.Upgrades ?? []);
    up.addSource((eff) => r.bonus(eff));
    let changes = 0;
    up.onChange(() => changes++);
    r.onChange(() => up.notifyChanged());
    expect(up.bonus('AttackDamage')).toBe(0);
    r.breakthrough(evo(100));
    expect(changes).toBe(1);
    expect(up.bonus('AttackDamage')).toBeCloseTo(RANK.Tiers[1].AttackDamageBonus);
    expect(up.bonus('Capacity')).toBeCloseTo(RANK.Tiers[1].CapacityBonus);
  });

  it('restores and sanitises a save', () => {
    const r = new TreeRank(RANK);
    r.restore({ tier: 2, skills: ['razor_leaves', 'razor_leaves', 'bogus' as never], choosing: true });
    expect(r.tier).toBe(2);
    expect(r.skills).toEqual(['razor_leaves']);
    expect(r.choosing).toBe(true); // two skills still unlearned
    const back = new TreeRank(RANK);
    back.restore(r.toSave());
    expect(back.toSave()).toEqual(r.toSave());
    // No tier cap: a high tier is kept as it is.
    back.restore({ tier: 99, skills: [], choosing: false });
    expect(back.tier).toBe(99);
    expect(back.def.Name).toBe(`${RANK.Tiers[2].Name} +97`);
  });

  it('gives monsters a tier from their level and halves damage against higher tiers', () => {
    expect(monsterTier(RANK, 1)).toBe(0);
    expect(monsterTier(RANK, 4)).toBe(0);
    expect(monsterTier(RANK, 5)).toBe(1);
    expect(monsterTier(RANK, 9)).toBe(2);
    expect(rankDamageFactor(RANK, 0, 1)).toBe(RANK.RankSuppressionDamage);
    expect(rankDamageFactor(RANK, 1, 1)).toBe(1);
    expect(rankDamageFactor(RANK, 2, 0)).toBe(1);
  });
});

describe('lifespan', () => {
  it('ages one year per in-game day and withers at the cap', () => {
    const day = tuning.DayNight.DaySeconds + tuning.DayNight.NightSeconds;
    expect(ageYears(RANK, 0, day)).toBeCloseTo(RANK.Lifespan.StartAgeYears);
    expect(ageYears(RANK, day * 3, day)).toBeCloseTo(RANK.Lifespan.StartAgeYears + 3 * RANK.Lifespan.YearsPerDay);
    const cap = RANK.Tiers[0].LifespanYears;
    expect(lifeState(RANK, 0, cap - 1)).toMatchObject({ withered: false, warning: true });
    expect(lifeState(RANK, 0, 5)).toMatchObject({ withered: false, warning: false, left: cap - 5 });
    expect(lifeState(RANK, 0, cap)).toMatchObject({ withered: true, left: 0 });
    expect(lifeState(RANK, 1, cap).withered).toBe(false); // a breakthrough raises the cap
    expect(formatLife(lifeState(RANK, 0, 3.44))).toBe(`3.4 / ${cap} yrs`);
  });
});

describe('active skills', () => {
  it('needs the skill learned, spends its cost, then cools down on real time', () => {
    const rank = new TreeRank(RANK);
    const skills = new ActiveSkills(RANK, rank);
    const tree = treeCtx(rank);
    skills.tick(0, 0);
    expect(skills.blocked('morning_mist', tree, null)).toBe('Not learned');
    rank.breakthrough(evo(100));
    rank.choose('morning_mist');
    const d = skills.def('morning_mist');
    const before = tree.resources.get(d.CostResource);
    expect(before).toBeGreaterThanOrEqual(d.Cost);
    const r = skills.use('morning_mist', tree, null);
    expect(r.ok).toBe(true);
    expect(tree.resources.get(d.CostResource)).toBeCloseTo(before - d.Cost);
    expect(skills.calm()).toBe(true);
    // Effect runs on world time, cooldown on real time.
    skills.tick(1, d.DurationSeconds + 0.1);
    expect(skills.calm()).toBe(false);
    expect(skills.blocked('morning_mist', tree, null)).toMatch(/^Ready in/);
    skills.tick(d.CooldownSeconds + 0.1, d.DurationSeconds + 1);
    expect(skills.blocked('morning_mist', tree, null)).toBe('');
  });

  it('slows creatures only inside the spore radius while active, and Razor Leaves needs a creature', () => {
    const rank = new TreeRank(RANK);
    const skills = new ActiveSkills(RANK, rank);
    const tree = treeCtx(rank);
    rank.breakthrough(evo(100));
    rank.choose('drowse_spores');
    rank.breakthrough(evo(100));
    rank.choose('razor_leaves');
    skills.tick(0, 0);
    const d = skills.def('drowse_spores');
    expect(skills.speedFactor(1, 1)).toBe(1);
    expect(skills.use('drowse_spores', tree, null).ok).toBe(true);
    expect(skills.speedFactor(1, 1)).toBe(d.SlowFactor);
    expect(skills.speedFactor(d.Radius + 1, 0)).toBe(1);
    expect(skills.blocked('razor_leaves', tree, null)).toBe('Select a creature first');
  });
});

describe('rank tuning validation', () => {
  it('accepts the shipped file and rejects broken ones', () => {
    expect(() => validateRankTuning(clone())).not.toThrow();
    const a = clone();
    a.Tiers[1].LifespanYears = 5;
    expect(() => validateRankTuning(a)).toThrow(/must grow/);
    const b = clone();
    b.MonsterTierMinLevels = [2, 5];
    expect(() => validateRankTuning(b)).toThrow(/start at 1/);
    const c = clone();
    c.Skills[0].SlowFactor = 0;
    expect(() => validateRankTuning(c)).toThrow(/SlowFactor/);
    const e = clone();
    e.Tiers[0].BreakthroughCost = 0;
    expect(() => validateRankTuning(e)).toThrow(/BreakthroughCost/);
  });
});
