// What growing costs and how far / fast a limb can go: Nature Energy per metre (thicker limbs cost
// more), maximum length (Deep Roots raises it for roots), speed (slower when damaged, faster with
// a Mana-branch boost) and how well a tip absorbs (thinner tips absorb less).
import type { LimbKindTuning } from '../../data/growthTypes';
import type { Limb } from './limb';

export function costPerMetre(t: LimbKindTuning, baseRadius: number): number {
  return t.EnergyPerMetre * Math.pow(Math.max(baseRadius, 1e-6) / t.StartRadius, t.ThicknessCostExponent);
}

/** Max length in metres; the bonuses are the Deep Roots / Long Boughs / Long Vines fractions. */
export function maxLength(limb: Limb, rootReachBonus: number, branchReachBonus = 0, vineReachBonus = 0): number {
  const bonus = limb.kind === 'root' ? rootReachBonus : limb.kind === 'vine' ? vineReachBonus : branchReachBonus;
  return limb.t.MaxLength * (1 + Math.max(bonus, 0));
}

/** Growth speed in m/s at full joystick. */
export function growthSpeed(limb: Limb, boostFactor: number): number {
  const t = limb.t;
  const healthFrac = limb.maxHealth > 0 ? limb.health / limb.maxHealth : 1;
  const damaged = t.DamagedSpeedFactor + (1 - t.DamagedSpeedFactor) * healthFrac;
  return t.GrowSpeed * limb.growFactor * damaged * (limb.boostSeconds > 0 ? boostFactor : 1);
}

/** 1.0 for a limb at the starting thickness; thinner split tips absorb less. */
export function absorbEfficiency(limb: Limb): number {
  return limb.t.AbsorbEfficiency * limb.absorbFactor * (0.5 + 0.5 * Math.min(limb.baseRadius / limb.t.StartRadius, 1.5));
}

/** Child base radius after a split, or 0 if the limb is too thin to split. */
export function splitChildRadius(limb: Limb): number {
  const r = limb.baseRadius * limb.t.SplitRadiusFactor;
  return r >= limb.t.MinSplitRadius ? r : 0;
}
