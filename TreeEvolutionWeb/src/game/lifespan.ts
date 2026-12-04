// The tree's age and lifespan. Age is derived from the in-game clock (1 day = YearsPerDay years),
// so it needs no save of its own. The cap comes from the current Tier; reaching it makes the tree
// wither (Nature Energy regeneration drops) until a breakthrough raises the cap; DeathGraceYears later
// it dies and is reborn (rebirth.ts). Age counts from the current life's birth (rebirth resets it).
import type { RankTuning } from '../data/rankTypes';

export interface LifeState {
  age: number;
  cap: number;
  left: number;
  withered: boolean;
  warning: boolean;
  /** The grace years after the cap are over: the tree dies and must be reborn. */
  dead: boolean;
  /** Years until death while withered (0 otherwise). */
  graceLeft: number;
}

export function ageYears(rank: RankTuning, worldSecondsSinceStart: number, daySeconds: number): number {
  const days = Math.max(0, worldSecondsSinceStart) / Math.max(daySeconds, 1e-6);
  return rank.Lifespan.StartAgeYears + days * rank.Lifespan.YearsPerDay;
}

/** `bonusYears`: extra life from Life Essence healing and spirit fruit (Step 5). */
export function lifeState(rank: RankTuning, tier: number, age: number, bonusYears = 0): LifeState {
  const t = rank.Tiers[Math.min(Math.max(tier, 0), rank.Tiers.length - 1)];
  const cap = t.LifespanYears + Math.max(0, bonusYears);
  const left = Math.max(0, cap - age);
  const end = cap + rank.Rebirth.DeathGraceYears;
  return {
    age,
    cap,
    left,
    withered: age >= cap,
    warning: left > 0 && left <= rank.Lifespan.WarnYearsLeft,
    dead: age >= end,
    graceLeft: age >= cap ? Math.max(0, end - age) : 0,
  };
}

/** "3.4 / 20 yrs" */
export function formatLife(s: LifeState): string {
  return `${s.age.toFixed(1)} / ${s.cap} yrs`;
}
