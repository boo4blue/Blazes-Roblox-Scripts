// Monster levels: rolling a level inside a creature's range, the stats that level gives and the
// Evolution points it is worth. Pure functions; all numbers come from ObjectDef.Level in tuning.
import type { CreatureLevelDef } from '../data/types';

export interface CreatureStats {
  level: number;
  maxHealth: number;
  /** Fraction of each hit's damage ignored (0..MaxDefense). */
  defense: number;
  /** Movement speed multiplier. */
  speed: number;
}

export function hasLevels(def: CreatureLevelDef | undefined): def is CreatureLevelDef {
  return !!def && def.MaxLevel > 0;
}

/** Uniform whole level in [MinLevel, MaxLevel]; `rand` returns [0, 1). */
export function rollLevel(def: CreatureLevelDef, rand: () => number): number {
  const min = Math.max(1, Math.round(def.MinLevel));
  const max = Math.max(min, Math.round(def.MaxLevel));
  return Math.min(max, min + Math.floor(rand() * (max - min + 1)));
}

export function statsFor(def: CreatureLevelDef, level: number): CreatureStats {
  const steps = Math.max(0, level - 1);
  return {
    level,
    maxHealth: Math.max(0.1, def.HealthBase + def.HealthPerLevel * steps),
    defense: Math.min(Math.max(def.DefenseBase + def.DefensePerLevel * steps, 0), def.MaxDefense),
    speed: Math.max(0.1, def.SpeedBase + def.SpeedPerLevel * steps),
  };
}

/** Damage that gets through the creature's defense. */
export function damageAfterDefense(damage: number, defense: number): number {
  return Math.max(0, damage * (1 - defense));
}

export function killPoints(def: CreatureLevelDef, level: number): number {
  return def.KillPointsPerLevel * level;
}

/** Points for absorbing `fraction` (0..1) of the remains' total contents. */
export function remainsPoints(def: CreatureLevelDef, level: number, fraction: number): number {
  return def.RemainsPointsPerLevel * level * Math.min(Math.max(fraction, 0), 1);
}

/** Evolution points are shown with two decimals everywhere. */
export function formatPoints(points: number): string {
  return points.toFixed(2);
}
