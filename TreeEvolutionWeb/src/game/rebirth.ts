// Rebirth: the tree starts a new life as a young sapling. It can be chosen from Rebirth.MinTier, and
// is forced DeathGraceYears after the lifespan runs out. Exactly one thing carries over, picked by
// the player: a Legacy level (permanent, stacking bonuses), part of the Evolution points, or one
// learned skill. Tier, species (with its materials and play record), mutations, upgrades, roots and branches, resources, Life Essence (and spirit fruit gifts),
// age and the underground reset; the forest, its creatures (and bonds), the day count and the quests
// carry on.
import type { RankTuning, SkillId } from '../data/rankTypes';
import type { UpgradeEffect } from '../data/types';
import type { GameSave } from './save';

export type RebirthChoice = { kind: 'legacy' } | { kind: 'evolution' } | { kind: 'skill'; skill: SkillId };

export interface RebirthSave {
  count: number;
  legacy: number;
  /** Day-clock seconds when the current life began (age counts from here). */
  birthSeconds: number;
  /** Set by a rebirth just before reloading, so the new life can announce itself once. */
  pending?: boolean;
}

export interface RebirthOption {
  choice: RebirthChoice;
  title: string;
  detail: string;
}

export class Rebirths {
  count = 0;
  legacy = 0;
  birthSeconds = 0;

  constructor(readonly t: RankTuning) {}

  canChoose(tier: number): boolean {
    return tier >= this.t.Rebirth.MinTier;
  }

  /** Permanent Legacy bonus (added to the upgrade bonuses). */
  bonus(effect: UpgradeEffect): number {
    const r = this.t.Rebirth;
    switch (effect) {
      case 'EnergyRegen':
        return r.LegacyEnergyRegen * this.legacy;
      case 'AttackDamage':
        return r.LegacyAttackDamage * this.legacy;
      case 'Capacity':
        return r.LegacyCapacity * this.legacy;
      default:
        return 0;
    }
  }

  options(evolution: number, skills: readonly SkillId[], skillName: (id: SkillId) => string): RebirthOption[] {
    const r = this.t.Rebirth;
    const list: RebirthOption[] = [
      {
        choice: { kind: 'legacy' },
        title: `Legacy ${this.legacy + 1}`,
        detail: `Forever: Nature Energy regen +${Math.round(r.LegacyEnergyRegen * 100)}%, attack +${r.LegacyAttackDamage.toFixed(2)}, storage +${r.LegacyCapacity} (stacks)`,
      },
      {
        choice: { kind: 'evolution' },
        title: 'Seed Memory',
        detail: `Keep ${Math.round(r.KeepEvolutionFraction * 100)}% of your Evolution (${(evolution * r.KeepEvolutionFraction).toFixed(2)})`,
      },
    ];
    for (const id of skills) list.push({ choice: { kind: 'skill', skill: id }, title: `Old Instinct: ${skillName(id)}`, detail: 'Be born already knowing this skill' });
    return list;
  }

  toSave(): RebirthSave {
    return { count: this.count, legacy: this.legacy, birthSeconds: this.birthSeconds };
  }

  restore(s: RebirthSave | undefined): void {
    if (!s) return;
    if (Number.isFinite(s.count)) this.count = Math.max(0, Math.round(s.count));
    if (Number.isFinite(s.legacy)) this.legacy = Math.max(0, Math.round(s.legacy));
    if (Number.isFinite(s.birthSeconds)) this.birthSeconds = Math.max(0, s.birthSeconds);
  }
}

/**
 * The save the new life starts from. Pure: takes the current save and returns the reborn one.
 * Resources, upgrades and the root / branch network are left out so they load at their start values.
 */
export function rebornSave(t: RankTuning, s: GameSave, choice: RebirthChoice): GameSave {
  const prev = s.rebirth ?? { count: 0, legacy: 0, birthSeconds: 0 };
  const known = s.rank?.skills ?? [];
  return {
    ...s,
    resources: {},
    upgrades: {},
    growth: undefined,
    essence: undefined, // Life Essence, healed years and spirit fruit gifts belong to the old life
    seeds: s.seeds ? { ...s.seeds, stock: 0 } : undefined, // helper trees stay in the world; the stock was the old tree's
    fruit: s.fruit ? { ...s.fruit, stock: { normal: 0, spirit: 0 } } : undefined, // the stock was the old tree's; fruit / blooms on the ground stay
    species: undefined, // Advanced Tree Evolution: the species, materials and play record belong to the old life
    materials: undefined,
    record: undefined,
    mutations: undefined,
    evolution: choice.kind === 'evolution' ? (s.evolution ?? 0) * t.Rebirth.KeepEvolutionFraction : 0,
    rank: { tier: 0, skills: choice.kind === 'skill' && known.includes(choice.skill) ? [choice.skill] : [], choosing: false },
    rebirth: {
      count: prev.count + 1,
      legacy: prev.legacy + (choice.kind === 'legacy' ? 1 : 0),
      birthSeconds: s.daySeconds ?? 0,
      pending: true,
    },
  };
}
