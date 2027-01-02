// Open world step C part 4c: what may be done with an area boss (pure rules, no scene).
// A reigning boss never drops below Boss.FloorFraction of its health; once it is that low ("beaten") the
// Possess / Spare / Kill menu opens. A spirit or tree way stronger than it (Tame.WayStrongerLevels) may take or
// tame it untouched. The spirit's tame (servant) time grows with its strength (areaBosses.bossTameDays).
import type { AreaLifeTuning } from '../data/areaLifeTypes';

export interface BossFacts {
  level: number;
  health: number;
  maxHealth: number;
  followers: number;
  distance: number; // m from the nearest of the spirit / the tree's body / the camera
}

export interface ChooserFacts {
  spiritSummoned: boolean;
  spiritLevel: number; // 0 when not summoned
  spiritBusy: string; // '' or why she cannot take a body now (in another body, re-forming)
  treeTier: number;
}

/** '' when the option can be used, otherwise why not. */
export interface BossOptions {
  beaten: boolean;
  possess: string;
  tame: string; // the tree tames it at once (way stronger only)
  spare: string;
  kill: string;
}

/** At or below the floor (plus a small margin): the fight is won. */
export function bossBeaten(t: AreaLifeTuning['Boss'], health: number, maxHealth: number): boolean {
  return maxHealth > 0 && health <= t.FloorFraction * (1 + t.BeatenMargin) * maxHealth + 1e-9;
}

/** The tree's level for the way-stronger rule (its rank tier mapped through Tame.TreeTierLevels). */
export function treePowerLevel(t: AreaLifeTuning['Tame'], tier: number): number {
  const l = t.TreeTierLevels;
  return l[Math.max(0, Math.min(l.length - 1, Math.floor(tier)))];
}

export function wayStronger(t: AreaLifeTuning['Tame'], level: number, bossLevel: number): boolean {
  return level >= bossLevel + t.WayStrongerLevels;
}

/** Extra rule for the spirit taking a boss's body: beaten, or she is way stronger. '' when allowed. */
export function spiritBossBlock(t: AreaLifeTuning, spiritLevel: number, b: Pick<BossFacts, 'level' | 'health' | 'maxHealth'>): string {
  if (bossBeaten(t.Boss, b.health, b.maxHealth) || wayStronger(t.Tame, spiritLevel, b.level)) return '';
  return `Beat it down to ${Math.round(t.Boss.FloorFraction * 100)}% health first, or reach Lv ${b.level + t.Tame.WayStrongerLevels}`;
}

export function bossOptions(t: AreaLifeTuning, b: BossFacts, c: ChooserFacts): BossOptions {
  const beaten = bossBeaten(t.Boss, b.health, b.maxHealth);
  const far = b.distance > t.Boss.MenuReach ? `Come within ${t.Boss.MenuReach} m (now ${b.distance.toFixed(1)} m)` : '';
  const notBeaten = beaten ? '' : `Beat it down to ${Math.round(t.Boss.FloorFraction * 100)}% health first`;
  let possess = far;
  if (!possess) {
    if (!c.spiritSummoned) possess = 'Summon the Spirit Servant first';
    else if (c.spiritBusy) possess = c.spiritBusy;
    else possess = spiritBossBlock(t, c.spiritLevel, b);
  }
  const treeLv = treePowerLevel(t.Tame, c.treeTier);
  const tame = far || (wayStronger(t.Tame, treeLv, b.level) ? '' : `The tree needs Lv ${b.level + t.Tame.WayStrongerLevels} (now Lv ${treeLv})`);
  return { beaten, possess, tame, spare: far || notBeaten, kill: far || notBeaten };
}
