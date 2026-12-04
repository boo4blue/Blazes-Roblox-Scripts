// Life Essence tuning (web only): the essence store, healing the tree, bonding with creatures and
// spirit fruit. Numbers live in essenceTuning.json.
import raw from './essenceTuning.json';
import { RESOURCE_IDS } from '../core/resourceLedger';
import type { ResourceAmount } from './types';

export interface EssenceTuning {
  Essence: { Capacity: number; StartAmount: number; RegenPerDay: number; BrewCost: ResourceAmount[]; BrewAmount: number };
  HealTree: { Cost: number; YearsPerUse: number; MaxYearsPerLife: number };
  /** Feeding a creature: TrustToBefriend feedings make it friendly; later feedings evolve it. */
  Bond: { FeedCost: number; TrustToBefriend: number; EvolveLevels: number; MaxLevel: number };
  SpiritFruit: {
    UnlockTier: number; // Spirit branch type
    PourCost: number; // essence poured into a Fruit branch: its fruit becomes a spirit fruit
    SpiritBranchGrowSeconds: number; // world seconds for a Spirit branch to grow one
    LureRadius: number; // m
    StealDistance: number; // m: a creature this close (horizontally) to a ripe spirit fruit eats it
    StealLevels: number;
    YearsPerFruit: number;
    MaxYearsPerLife: number;
    EnergyRegen: number; // one of these three permanent gifts per fruit, picked at random
    AttackDamage: number;
    Capacity: number;
    Radius: number; // m, drawn size of a ripe spirit fruit
  };
}

export function validateEssenceTuning(e: EssenceTuning): EssenceTuning {
  const fail = (msg: string) => {
    throw new Error(`essenceTuning.json: ${msg}`);
  };
  const pos = (v: number, name: string) => {
    if (!(Number.isFinite(v) && v > 0)) fail(`${name} must be > 0`);
  };
  const es = e.Essence;
  pos(es.Capacity, 'Essence.Capacity');
  pos(es.RegenPerDay, 'Essence.RegenPerDay');
  pos(es.BrewAmount, 'Essence.BrewAmount');
  if (!(es.StartAmount >= 0 && es.StartAmount <= es.Capacity)) fail('Essence.StartAmount out of range');
  for (const c of es.BrewCost) if (!RESOURCE_IDS.includes(c.Resource) || !(c.Amount > 0)) fail('bad Essence.BrewCost entry');
  pos(e.HealTree.Cost, 'HealTree.Cost');
  pos(e.HealTree.YearsPerUse, 'HealTree.YearsPerUse');
  if (!(e.HealTree.MaxYearsPerLife >= 0)) fail('HealTree.MaxYearsPerLife must be >= 0');
  pos(e.Bond.FeedCost, 'Bond.FeedCost');
  if (!(Number.isInteger(e.Bond.TrustToBefriend) && e.Bond.TrustToBefriend >= 1)) fail('Bond.TrustToBefriend must be a whole number >= 1');
  if (!(Number.isInteger(e.Bond.EvolveLevels) && e.Bond.EvolveLevels >= 1)) fail('Bond.EvolveLevels must be a whole number >= 1');
  pos(e.Bond.MaxLevel, 'Bond.MaxLevel');
  const s = e.SpiritFruit;
  for (const k of ['PourCost', 'SpiritBranchGrowSeconds', 'LureRadius', 'StealDistance', 'StealLevels', 'YearsPerFruit', 'EnergyRegen', 'AttackDamage', 'Capacity', 'Radius'] as const) pos(s[k], `SpiritFruit.${k}`);
  if (!(s.UnlockTier >= 0) || !(s.MaxYearsPerLife >= 0)) fail('SpiritFruit.UnlockTier / MaxYearsPerLife must be >= 0');
  return e;
}

export const ESSENCE: EssenceTuning = validateEssenceTuning(raw as EssenceTuning);
