// Step 3 tuning (web only): the tree's Tier rank and breakthroughs, lifespan, the active skills a
// breakthrough offers, and monster tiers. Numbers live in rankTuning.json; the shared tuning.json /
// Unreal data are untouched.
import raw from './rankTuning.json';
import type { IconName } from './types';
import type { ResourceId } from '../core/resourceLedger';
import { RESOURCE_IDS } from '../core/resourceLedger';

export interface TierDef {
  Tier: number;
  Name: string;
  Title: string;
  LifespanYears: number;
  /** Evolution points to break through to the next tier (0 = highest tier). */
  BreakthroughCost: number;
  /** Bonuses on top of upgrades, same units as the matching upgrade effect. */
  EnergyRegenBonus: number;
  AttackDamageBonus: number;
  CapacityBonus: number;
  RootReachBonus: number;
  /** How many skills are offered when this tier is reached (0 = none). */
  SkillChoices: number;
}

export type SkillId = 'razor_leaves' | 'morning_mist' | 'drowse_spores';

export interface SkillDef {
  Id: SkillId;
  Name: string;
  Description: string;
  Icon: IconName;
  CostResource: ResourceId;
  Cost: number;
  CooldownSeconds: number;
  DurationSeconds: number;
  Damage: number;
  RangeMetres: number;
  Radius: number;
  SlowFactor: number;
  /** Evolution points to learn it outside a breakthrough (once revealed). */
  EvolutionCost: number;
  /** When the skill shows up at all (hidden skills are invisible until then). */
  Reveal: SkillReveal;
}

/** Reveal events counted by game/skillReveal.ts. */
export type RevealEvent = 'hit';

export type SkillReveal =
  | { Kind: 'always' }
  | { Kind: 'tier'; Tier: number }
  | { Kind: 'event'; Event: RevealEvent; Count: number };

export interface RankTuning {
  Race: string;
  Talent: { Name: string; Description: string };
  Lifespan: { StartAgeYears: number; YearsPerDay: number; WarnYearsLeft: number; WitherEnergyRegenBonus: number };
  Tiers: TierDef[];
  /** No tier cap: tiers past the last listed one are made by tierDef() from these steps. */
  Endless: {
    FirstCost: number;
    CostGrowth: number;
    LifespanGrowth: number;
    EnergyRegenBonus: number;
    AttackDamageBonus: number;
    CapacityBonus: number;
    RootReachBonus: number;
  };
  /**
   * Rebirth: allowed by choice from MinTier, forced DeathGraceYears after the lifespan runs out.
   * One carry-over is picked: a Legacy level (permanent bonuses below, stacking), keeping
   * KeepEvolutionFraction of Evolution, or keeping one learned skill.
   */
  Rebirth: {
    MinTier: number;
    DeathGraceYears: number;
    KeepEvolutionFraction: number;
    LegacyEnergyRegen: number;
    LegacyAttackDamage: number;
    LegacyCapacity: number;
  };
  /** Lowest monster level of each monster tier, ascending (index = tier). */
  MonsterTierMinLevels: number[];
  /** Damage multiplier when hitting a monster of a higher tier than the tree. */
  RankSuppressionDamage: number;
  Skills: SkillDef[];
}

/**
 * Tier `tier`'s def: the listed one, or one made past the end (user 2026-12-06: no limits): named after the
 * last listed tier with "+N", costs grow by Endless.CostGrowth, lifespan by Endless.LifespanGrowth, bonuses
 * add the Endless per-tier steps. The last listed tier breaks through for Endless.FirstCost.
 */
export function tierDef(r: RankTuning, tier: number): TierDef {
  const t = Math.max(0, Math.floor(tier));
  const last = r.Tiers.length - 1;
  if (t < last) return r.Tiers[t];
  const L = r.Tiers[last];
  const E = r.Endless;
  const k = t - last;
  return {
    ...L,
    Tier: t,
    Name: k === 0 ? L.Name : `${L.Name} +${k}`,
    Title: L.Title,
    LifespanYears: L.LifespanYears * Math.pow(E.LifespanGrowth, k),
    BreakthroughCost: E.FirstCost * Math.pow(E.CostGrowth, k),
    EnergyRegenBonus: L.EnergyRegenBonus + E.EnergyRegenBonus * k,
    AttackDamageBonus: L.AttackDamageBonus + E.AttackDamageBonus * k,
    CapacityBonus: L.CapacityBonus + E.CapacityBonus * k,
    RootReachBonus: L.RootReachBonus + E.RootReachBonus * k,
    SkillChoices: k === 0 ? L.SkillChoices : 0,
  };
}

const SKILL_IDS: SkillId[] = ['razor_leaves', 'morning_mist', 'drowse_spores'];
const REVEAL_EVENTS: RevealEvent[] = ['hit'];

export function validateRankTuning(r: RankTuning): RankTuning {
  const fail = (msg: string) => {
    throw new Error(`rankTuning.json: ${msg}`);
  };
  if (!r.Tiers?.length) fail('Tiers is empty');
  r.Tiers.forEach((t, i) => {
    if (t.Tier !== i) fail(`Tiers[${i}].Tier must be ${i}`);
    if (!(t.LifespanYears > 0)) fail(`Tiers[${i}].LifespanYears must be > 0`);
    if (i > 0 && t.LifespanYears <= r.Tiers[i - 1].LifespanYears) fail(`Tiers[${i}].LifespanYears must grow`);
    const last = i === r.Tiers.length - 1;
    if (!last && !(t.BreakthroughCost > 0)) fail(`Tiers[${i}].BreakthroughCost must be > 0`);
    if (t.SkillChoices < 0) fail(`Tiers[${i}].SkillChoices must be >= 0`);
  });
  const E = r.Endless;
  if (!E || !(E.FirstCost > 0 && E.CostGrowth >= 1 && E.LifespanGrowth > 1)) fail('Endless: FirstCost > 0, CostGrowth >= 1, LifespanGrowth > 1');
  if (!(E.EnergyRegenBonus >= 0 && E.AttackDamageBonus >= 0 && E.CapacityBonus >= 0 && E.RootReachBonus >= 0)) fail('Endless bonuses must be >= 0');
  const rb = r.Rebirth;
  if (!rb || !(rb.MinTier >= 0 && rb.MinTier < r.Tiers.length)) fail('Rebirth.MinTier out of range');
  if (!(rb.DeathGraceYears >= 0) || !(rb.KeepEvolutionFraction >= 0 && rb.KeepEvolutionFraction <= 1)) fail('Rebirth values out of range');
  if (!(rb.LegacyEnergyRegen >= 0 && rb.LegacyAttackDamage >= 0 && rb.LegacyCapacity >= 0)) fail('Legacy bonuses must be >= 0');
  const lv = r.MonsterTierMinLevels;
  if (!lv?.length || lv[0] !== 1) fail('MonsterTierMinLevels must start at 1');
  for (let i = 1; i < lv.length; i++) if (lv[i] <= lv[i - 1]) fail('MonsterTierMinLevels must ascend');
  if (!(r.RankSuppressionDamage > 0 && r.RankSuppressionDamage <= 1)) fail('RankSuppressionDamage must be in (0, 1]');
  const L = r.Lifespan;
  if (!(L.YearsPerDay > 0) || !(L.StartAgeYears >= 0) || !(L.WarnYearsLeft >= 0)) fail('Lifespan values out of range');
  if (!(L.WitherEnergyRegenBonus <= 0 && L.WitherEnergyRegenBonus > -1)) fail('WitherEnergyRegenBonus must be in (-1, 0]');
  for (const s of r.Skills) {
    if (!SKILL_IDS.includes(s.Id)) fail(`unknown skill id ${s.Id}`);
    if (!RESOURCE_IDS.includes(s.CostResource)) fail(`${s.Id}: unknown CostResource ${s.CostResource}`);
    if (!(s.Cost >= 0) || !(s.CooldownSeconds > 0)) fail(`${s.Id}: Cost / CooldownSeconds out of range`);
    if (!(s.SlowFactor > 0 && s.SlowFactor <= 1)) fail(`${s.Id}: SlowFactor must be in (0, 1]`);
    if (!(s.EvolutionCost >= 0)) fail(`${s.Id}: EvolutionCost must be >= 0`);
    const rv = s.Reveal;
    if (!rv) fail(`${s.Id}: Reveal is missing`);
    else if (rv.Kind === 'tier') {
      if (!(rv.Tier >= 0 && rv.Tier < r.Tiers.length)) fail(`${s.Id}: Reveal.Tier out of range`);
    } else if (rv.Kind === 'event') {
      if (!REVEAL_EVENTS.includes(rv.Event)) fail(`${s.Id}: unknown Reveal.Event ${rv.Event}`);
      if (!(rv.Count >= 1)) fail(`${s.Id}: Reveal.Count must be >= 1`);
    } else if (rv.Kind !== 'always') fail(`${s.Id}: unknown Reveal.Kind`);
  }
  for (const id of SKILL_IDS) if (!r.Skills.some((s) => s.Id === id)) fail(`missing skill ${id}`);
  return r;
}

export const RANK: RankTuning = validateRankTuning(raw as RankTuning);
