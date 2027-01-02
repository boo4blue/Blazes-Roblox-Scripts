// Web upgrade list (Evolution upgrades in Tree Status). Lives in upgradeTuning.json so the shared
// tuning.json (identical to Unreal's) stays untouched. No MaxLevel = no level cap.
import raw from './upgradeTuning.json';
import type { UpgradeDef, UpgradeEffect } from './types';

export const UPGRADE_EFFECTS: UpgradeEffect[] = [
  'RootReach', 'AttackDamage', 'EnergyRegen', 'Capacity',
  'BranchTips', 'BranchGrowSpeed', 'ParalyseSeconds',
  'RootTips', 'DrainBonus', 'DrainMana',
  'TaprootDepth', 'TaprootHealth',
  'LimbRegen', 'RecoverInPlace',
  'Ironbark', 'SpiritField', 'SeedNurture',
  'ManaRegen',
  'BranchReach', 'LeafDensity', 'SplitChildren',
  'VineCount', 'VineReach',
  'RootGrowSpeed', 'VineGrowSpeed',
  'RootDepth',
  'GripStrength',
];

export function validateUpgrades(list: UpgradeDef[]): UpgradeDef[] {
  const fail = (msg: string) => {
    throw new Error(`upgradeTuning.json: ${msg}`);
  };
  const ids = new Set<string>();
  for (const u of list) {
    if (!u.Id || ids.has(u.Id)) fail(`missing or duplicate Id "${u.Id}"`);
    ids.add(u.Id);
    if (!(u.BaseCost > 0) || !(u.CostGrowth >= 1)) fail(`${u.Id}: needs BaseCost > 0 and CostGrowth >= 1`);
    if (u.MaxLevel !== undefined && !(u.MaxLevel >= 1)) fail(`${u.Id}: MaxLevel must be >= 1 (or left out for no cap)`);
    if (!u.Effects?.length) fail(`${u.Id}: needs Effects`);
    for (const e of u.Effects ?? []) {
      if (!UPGRADE_EFFECTS.includes(e.Effect)) fail(`${u.Id}: unknown effect ${e.Effect}`);
      if (!(Number.isFinite(e.PerLevel) && e.PerLevel > 0)) fail(`${u.Id}: ${e.Effect} PerLevel must be > 0`);
    }
  }
  return list;
}

export const UPGRADES: UpgradeDef[] = validateUpgrades((raw as { Upgrades: UpgradeDef[] }).Upgrades);

/** Verdant Aura numbers (upgradeTuning.json SpiritField). */
export interface SpiritFieldTuning {
  BaseRadius: number;
  RadiusPerLevel: number;
  SlowPerLevel: number;
  MinSpeedFactor: number;
  HealFractionPerSecond: number;
  RegenPerLevel: number;
}

export function validateSpiritField(t: SpiritFieldTuning): SpiritFieldTuning {
  for (const k of ['BaseRadius', 'RadiusPerLevel', 'SlowPerLevel', 'HealFractionPerSecond', 'RegenPerLevel'] as const) {
    if (!(Number.isFinite(t?.[k]) && t[k] >= 0)) throw new Error(`upgradeTuning.json: SpiritField.${k} must be >= 0`);
  }
  if (!(t.BaseRadius > 0)) throw new Error('upgradeTuning.json: SpiritField.BaseRadius must be > 0');
  if (!(t.MinSpeedFactor > 0 && t.MinSpeedFactor <= 1)) throw new Error('upgradeTuning.json: SpiritField.MinSpeedFactor must be in (0, 1]');
  return t;
}

export const SPIRIT_FIELD: SpiritFieldTuning = validateSpiritField((raw as { SpiritField: SpiritFieldTuning }).SpiritField);

/** Seed Nurture numbers (upgradeTuning.json SeedNurture). */
export interface SeedNurtureTuning {
  GrowDays: number;
  RegenPerTreePerLevel: number;
  FallGravity: number;
  MinSpacing: number;
  MaxTrees: number;
}

export function validateSeedNurture(t: SeedNurtureTuning): SeedNurtureTuning {
  for (const k of ['GrowDays', 'RegenPerTreePerLevel', 'FallGravity', 'MinSpacing', 'MaxTrees'] as const) {
    if (!(Number.isFinite(t?.[k]) && t[k] > 0)) throw new Error(`upgradeTuning.json: SeedNurture.${k} must be > 0`);
  }
  return t;
}

export const SEED_NURTURE: SeedNurtureTuning = validateSeedNurture((raw as { SeedNurture: SeedNurtureTuning }).SeedNurture);
