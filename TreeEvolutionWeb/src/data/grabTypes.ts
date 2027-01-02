// Grab tuning (web only; game/growth/limbGrab.ts, user 2026-12-12). Numbers live in grabTuning.json; this file types
// and checks them.
import raw from './grabTuning.json';

export interface GrabTuning {
  /** Grip strength of a limb at its starting thickness, by kind (roots do not grab creatures). */
  Strength: { vine: number; branch: number };
  /** Strength × (base thickness ÷ start thickness)^this. */
  ThicknessExponent: number;
  /** Weight per creature definition id; a boss (`…_boss`) weighs BossWeightScale × its kind; anything else DefaultWeight. */
  Weights: Record<string, number>;
  BossWeightScale: number;
  DefaultWeight: number;
  /** Needed strength = weight × max(this, creature level ÷ your level). */
  MinLevelRatio: number;
  /** Struggle bar per second at needed = strength (scales with needed ÷ strength); full = it breaks free. */
  StrugglePerSecond: number;
  /** Choke: damage per second at ChokeStrengthRef strength (scales with strength), dealt every ChokeHitSeconds. */
  ChokeDamagePerSecond: number;
  ChokeStrengthRef: number;
  ChokeHitSeconds: number;
  /** Nature Energy per second while choking. */
  ChokeEnergyPerSecond: number;
  /** m the held body's centre hangs below the tip. */
  HangBelow: number;
  /** m beyond the limb's normal reach a creature can be grabbed from. */
  ExtraReach: number;
}

export function validateGrabTuning(t: GrabTuning): GrabTuning {
  const pos = (v: number) => typeof v === 'number' && v > 0;
  const ok =
    pos(t.Strength?.vine) &&
    pos(t.Strength?.branch) &&
    t.ThicknessExponent >= 0 &&
    Object.values(t.Weights ?? {}).every(pos) &&
    pos(t.BossWeightScale) &&
    pos(t.DefaultWeight) &&
    t.MinLevelRatio >= 0 &&
    pos(t.StrugglePerSecond) &&
    t.ChokeDamagePerSecond >= 0 &&
    pos(t.ChokeStrengthRef) &&
    pos(t.ChokeHitSeconds) &&
    t.ChokeEnergyPerSecond >= 0 &&
    t.HangBelow >= 0 &&
    t.ExtraReach >= 0;
  if (!ok) throw new Error('grabTuning.json: Strength / Weights / scales must be > 0, exponents and costs ≥ 0');
  return t;
}

export const GRAB: GrabTuning = validateGrabTuning(raw as GrabTuning);
