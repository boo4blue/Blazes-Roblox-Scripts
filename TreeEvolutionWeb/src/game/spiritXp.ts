// Spirit Servant XP rules (pure functions). In a body she possesses, everything the body earns is
// multiplied by Xp.HostMultiplier and then split: her share goes to her own spirit level, the rest to the
// body. The share is set on her card (MinShare..MaxShare). In her own spirit body she earns
// Xp.SpiritBodyMultiplier of what a kill would give.
import type { SpiritLevelTuning, SpiritXpTuning } from '../data/spiritTypes';

export interface SpiritStats {
  maxHealth: number;
  attack: number;
  defense: number; // fraction of damage ignored
  speed: number; // m per world second
}

export function spiritStats(L: SpiritLevelTuning, level: number): SpiritStats {
  const steps = Math.max(0, level - 1);
  return {
    maxHealth: L.HealthBase + L.HealthPerLevel * steps,
    attack: L.AttackBase + L.AttackPerLevel * steps,
    defense: Math.min(Math.max(L.DefenseBase + L.DefensePerLevel * steps, 0), L.MaxDefense),
    speed: L.SpeedBase + L.SpeedPerLevel * steps,
  };
}

export function clampShare(X: SpiritXpTuning, share: number): number {
  if (!Number.isFinite(share)) return X.DefaultSpiritShare;
  return Math.min(X.MaxShare, Math.max(X.MinShare, share));
}

/** XP a body she is in earns from `amount`: the multiplied total, her part and the body's part. */
export function splitHostXp(X: SpiritXpTuning, amount: number, share: number): { total: number; spirit: number; host: number } {
  const total = Math.max(0, amount) * X.HostMultiplier;
  const spirit = total * clampShare(X, share);
  return { total, spirit, host: total - spirit };
}

/** Adds XP to a level; returns the new level and leftover XP. No level cap. */
export function addLevels(perLevel: number, level: number, xp: number, amount: number): { level: number; xp: number; gained: number } {
  let lv = level;
  let x = xp + Math.max(0, amount);
  let gained = 0;
  while (x >= perLevel) {
    x -= perLevel;
    lv++;
    gained++;
  }
  return { level: lv, xp: x, gained };
}

/** "Spirit 49% · Monster 51%" */
export function shareText(share: number): string {
  const s = Math.round(share * 100);
  return `Spirit ${s}% · Monster ${100 - s}%`;
}
