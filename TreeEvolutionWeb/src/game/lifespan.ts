// The tree's age and lifespan. Age is derived from the in-game clock (1 day = YearsPerDay years),
// so it needs no save of its own. The cap comes from the current Tier; reaching it makes the tree
// wither (Nature Energy regeneration drops) until a breakthrough raises the cap.
import type { RankTuning } from '../data/rankTypes';

export interface LifeState {
  age: number;
  cap: number;
  left: number;
  withered: boolean;
  warning: boolean;
}

export function ageYears(rank: RankTuning, worldSecondsSinceStart: number, daySeconds: number): number {
  const days = Math.max(0, worldSecondsSinceStart) / Math.max(daySeconds, 1e-6);
  return rank.Lifespan.StartAgeYears + days * rank.Lifespan.YearsPerDay;
}

export function lifeState(rank: RankTuning, tier: number, age: number): LifeState {
  const t = rank.Tiers[Math.min(Math.max(tier, 0), rank.Tiers.length - 1)];
  const cap = t.LifespanYears;
  const left = Math.max(0, cap - age);
  return { age, cap, left, withered: age >= cap, warning: left > 0 && left <= rank.Lifespan.WarnYearsLeft };
}

/** "3.4 / 20 yrs" */
export function formatLife(s: LifeState): string {
  return `${s.age.toFixed(1)} / ${s.cap} yrs`;
}
