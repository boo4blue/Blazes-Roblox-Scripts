// Spirit Servant possession rules (pure functions): which bodies she may take, and what she adds to a
// body while she is inside it. She may take a living creature (or, later, a person) that is
//  - weakened: at or below Possess.WeakFraction of its max health, or
//  - of a lower level than her, or
//  - tamed (a friend of the tree).
// Inside it she has its body, level, stats and skills, plus Possess.HostShare of her own stats.
import type { SpiritPossessTuning } from '../data/spiritTypes';
import type { SpiritStats } from './spiritXp';

const MIN_DAMAGE_THROUGH = 0.05; // safety clamp: never fully immune

export interface BodyFacts {
  living: boolean; // a living creature form, available, not away / hidden
  untouchable: boolean;
  fallen: boolean; // a fallen friend's body
  heldByOther: boolean; // already somebody's host (the tree's Possession)
  level: number;
  health: number;
  maxHealth: number;
  tamed: boolean;
  distance: number; // m from her
}

/** '' when she can take the body now (ignoreReach: only the body rules), otherwise why not. */
export function possessBlock(P: SpiritPossessTuning, spiritLevel: number, b: BodyFacts, ignoreReach = false): string {
  if (!b.living || b.fallen) return 'Only living creatures';
  if (b.untouchable) return 'It cannot be reached right now';
  if (b.heldByOther) return 'The tree is possessing it';
  const weak = b.maxHealth > 0 && b.health <= P.WeakFraction * b.maxHealth + 1e-9;
  if (!weak && !b.tamed && b.level >= spiritLevel) return `Too strong: weaken it below ${Math.round(P.WeakFraction * 100)}% health, or reach Lv ${b.level + 1}`;
  if (!ignoreReach && b.distance > P.Reach) return `Too far: ${b.distance.toFixed(1)} m (reach ${P.Reach} m)`;
  return '';
}

export interface HostBase {
  maxHealth: number; // the body's own max health (without her)
  defense: number; // its own defense fraction
  speed: number; // its own speed multiplier
  attack: number; // its own strike damage
}

/** Multipliers for the body: its own stat × this = its stat + HostShare × hers. */
export function hostScale(P: SpiritPossessTuning, spirit: SpiritStats, base: HostBase): { health: number; defense: number; speed: number; attack: number } {
  const s = P.HostShare;
  const add = (own: number, extra: number) => (own > 1e-9 ? 1 + (s * extra) / own : 1);
  // Defense: the damage that still gets through is multiplied by (1 − share × her defense).
  const through = Math.max(MIN_DAMAGE_THROUGH, 1 - s * spirit.defense);
  return {
    health: add(base.maxHealth, spirit.maxHealth),
    // creatureStats: defense' = 1 − (1 − d) / k, so k = 1 / through.
    defense: 1 / through,
    speed: 1 + s * P.HostSpeedBonus, // her speed is in m/s and the body's is a multiplier, so a flat lift
    attack: add(base.attack, spirit.attack),
  };
}

/** World seconds she must stay in one body until it becomes her servant. */
export function servantSeconds(P: SpiritPossessTuning, daySeconds: number): number {
  return P.ServantDays * daySeconds;
}
