// Playing as a human (web only): typed and validated playerTuning.json.
import raw from './playerTuning.json';
import type { HumanLookKey } from './humanTypes';

export type Gender = 'male' | 'female';
export const GENDERS: readonly Gender[] = ['male', 'female'];

export interface PlayerTuning {
  Name: Record<Gender, string>; // shown on the control HUD
  Looks: Record<Gender, HumanLookKey>; // concept/anime/outfits.js LOOKS key per gender
  SpawnDistance: number; // m from the trunk where a new human appears (New Hope City later)
  CameraTargetHeight: number; // m above the feet the camera looks at
  LowHealthWarnFraction: number; // the control HUD warns below this fraction of max health
}

export function validatePlayerTuning(t: PlayerTuning): PlayerTuning {
  const fail = (m: string): never => {
    throw new Error(`playerTuning.json: ${m}`);
  };
  for (const g of GENDERS) {
    if (!t.Name?.[g]) fail(`Name.${g} missing`);
    if (t.Looks?.[g] !== 'villager' && t.Looks?.[g] !== 'villager_m') fail(`Looks.${g}: villager / villager_m`);
  }
  if (!(t.SpawnDistance > 0)) fail('SpawnDistance must be > 0');
  if (!(t.CameraTargetHeight > 0)) fail('CameraTargetHeight must be > 0');
  if (!(t.LowHealthWarnFraction >= 0 && t.LowHealthWarnFraction <= 1)) fail('LowHealthWarnFraction is 0..1');
  return t;
}

export const PLAYER: PlayerTuning = validatePlayerTuning(raw as PlayerTuning);
