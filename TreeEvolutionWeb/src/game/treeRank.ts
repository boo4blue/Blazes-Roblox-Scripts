// The tree's Tier rank: breaking through to the next Tier costs Evolution points, raises the
// lifespan cap and the Tier bonuses, and (from Tier 1) offers a choice of one new active skill
// out of those not learned yet. Also the monster-tier rules (tier from level, rank suppression).
import { tierDef, type RankTuning, type SkillId, type TierDef } from '../data/rankTypes';
import type { UpgradeEffect } from '../data/types';
import type { Evolution } from './evolution';

export interface RankSave {
  tier: number;
  skills: SkillId[];
  choosing: boolean;
}

export type BreakthroughResult = 'ok' | 'max' | 'points' | 'choosing' | 'species';
export type LearnResult = 'ok' | 'known' | 'hidden' | 'points';

export class TreeRank {
  private tierValue = 0;
  private learned: SkillId[] = [];
  /** A breakthrough happened and the skill choice is still open. */
  choosing = false;
  private listeners: (() => void)[] = [];
  /** Step 6: other picks a breakthrough offers besides skills (beast powers); counts them. */
  extraChoices: () => number = () => 0;
  /** Skill reveal (game/skillReveal.ts): hidden skills are never offered or sold. */
  isRevealed: (id: SkillId) => boolean = () => true;
  /** Advanced Tree Evolution (game/species.ts): an open species pick also blocks the next breakthrough. */
  extraBlock: () => boolean = () => false;

  constructor(readonly t: RankTuning) {}

  get tier(): number {
    return this.tierValue;
  }

  get def(): TierDef {
    return tierDef(this.t, this.tierValue);
  }

  /** Never: there is no highest tier (rankTuning.json Endless). Kept for the 'max' result type. */
  get isMax(): boolean {
    return false;
  }

  get skills(): readonly SkillId[] {
    return this.learned;
  }

  /** Cost of the next breakthrough (0 at the highest tier). */
  get nextCost(): number {
    return this.isMax ? 0 : this.def.BreakthroughCost;
  }

  check(evolution: Evolution): BreakthroughResult {
    if (this.isMax) return 'max';
    if (this.choosing) return 'choosing';
    if (this.extraBlock()) return 'species';
    return evolution.points + 1e-9 >= this.nextCost ? 'ok' : 'points';
  }

  breakthrough(evolution: Evolution): BreakthroughResult {
    const r = this.check(evolution);
    if (r !== 'ok' || !evolution.spend(this.nextCost)) return r === 'ok' ? 'points' : r;
    this.tierValue++;
    this.choosing = this.def.SkillChoices > 0 && this.choices().length + this.extraChoices() > 0;
    this.changed();
    return 'ok';
  }

  /** Revealed skills not learned yet. */
  learnable(): SkillId[] {
    return this.t.Skills.map((s) => s.Id).filter((id) => !this.learned.includes(id) && this.isRevealed(id));
  }

  /** Skills offered by the open choice (revealed, not learned yet, up to SkillChoices). */
  choices(): SkillId[] {
    return this.learnable().slice(0, Math.max(0, this.def.SkillChoices));
  }

  /** Learns a revealed skill for its Evolution cost, outside a breakthrough. */
  learn(id: SkillId, evolution: Evolution): LearnResult {
    const d = this.t.Skills.find((s) => s.Id === id);
    if (!d) return 'hidden';
    if (this.learned.includes(id)) return 'known';
    if (!this.isRevealed(id)) return 'hidden';
    if (d.EvolutionCost > 0 && !evolution.spend(d.EvolutionCost)) return 'points';
    this.learned.push(id);
    // Nothing left to pick: an open breakthrough choice closes by itself.
    if (this.choosing && this.choices().length + this.extraChoices() === 0) this.choosing = false;
    this.changed();
    return 'ok';
  }

  choose(id: SkillId): boolean {
    if (!this.choosing || !this.choices().includes(id)) return false;
    this.learned.push(id);
    this.choosing = false;
    this.changed();
    return true;
  }

  /** The open choice was settled with something other than a skill (a beast power). */
  closeChoice(): boolean {
    if (!this.choosing) return false;
    this.choosing = false;
    this.changed();
    return true;
  }

  has(id: SkillId): boolean {
    return this.learned.includes(id);
  }

  /** Tier bonus for an upgrade effect (added to the upgrade bonuses). */
  bonus(effect: UpgradeEffect): number {
    const d = this.def;
    switch (effect) {
      case 'EnergyRegen':
        return d.EnergyRegenBonus;
      case 'AttackDamage':
        return d.AttackDamageBonus;
      case 'Capacity':
        return d.CapacityBonus;
      case 'RootReach':
        return d.RootReachBonus;
      default:
        return 0;
    }
  }

  onChange(l: () => void): void {
    this.listeners.push(l);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  toSave(): RankSave {
    return { tier: this.tierValue, skills: [...this.learned], choosing: this.choosing };
  }

  restore(s: RankSave | undefined): void {
    if (!s) return;
    if (Number.isFinite(s.tier)) this.tierValue = Math.max(Math.round(s.tier), 0);
    const known = new Set(this.t.Skills.map((k) => k.Id));
    this.learned = Array.isArray(s.skills) ? s.skills.filter((id, i, a) => known.has(id) && a.indexOf(id) === i) : [];
    this.choosing = !!s.choosing && this.choices().length + this.extraChoices() > 0;
    this.changed();
  }
}

/** Monster tier from its level (index into MonsterTierMinLevels). */
export function monsterTier(t: RankTuning, level: number): number {
  let tier = 0;
  t.MonsterTierMinLevels.forEach((min, i) => {
    if (level >= min) tier = i;
  });
  return tier;
}

/** Damage multiplier for the tree hitting a monster of `targetTier`. */
export function rankDamageFactor(t: RankTuning, treeTier: number, targetTier: number): number {
  return targetTier > treeTier ? t.RankSuppressionDamage : 1;
}
