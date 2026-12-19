// Life Essence tuning (web only): the essence store, healing the tree, bonding with creatures and
// spirit fruit. Numbers live in essenceTuning.json.
import raw from './essenceTuning.json';
import { RESOURCE_IDS } from '../core/resourceLedger';
import type { ResourceAmount } from './types';

export interface EssenceTuning {
  Essence: { Capacity: number; StartAmount: number; RegenPerDay: number; BrewCost: ResourceAmount[]; BrewAmount: number };
  HealTree: { Cost: number; YearsPerUse: number; MaxYearsPerLife: number };
  /** Feeding a creature: TrustToBefriend feedings make it friendly; later feedings evolve it (no level cap). */
  Bond: { FeedCost: number; TrustToBefriend: number; EvolveLevels: number };
  SpiritFruit: {
    UnlockTier: number; // Spirit branch type
    PourCost: number; // essence poured into a Fruit branch: its fruit becomes a spirit fruit
    SpiritBranchGrowSeconds: number; // world seconds for a Spirit branch to grow one
    LureRadius: number; // m
    StealLevels: number; // levels a creature gains eating a spirit fruit (fruitFeeding.ts)
    YearsPerFruit: number;
    MaxYearsPerLife: number;
    EnergyRegen: number; // one of these three permanent gifts per fruit, picked at random
    AttackDamage: number;
    Capacity: number;
    Radius: number; // m, drawn size of a ripe spirit fruit
  };
  /** Essence ponds: drip essence from a branch over the water; creatures that drink there heal and level (no cap). */
  Pond: {
    DripCost: number; // Life Essence per drip
    DripAmount: number; // essence added to the pond per drip (no limit)
    DrainPerSecond: number; // essence used per drinking creature per world second
    XpPerLevel: number;
    XpBase: number; // XP per second = XpBase * (1 + XpPerEssence * pond essence) / level
    XpPerEssence: number;
    HealFractionPerSecond: number; // of max health
    LureRadius: number; // m: wild / free-drinking creatures this close come to drink
    VisitMinSeconds: number; // world s between visits
    VisitMaxSeconds: number;
    DrinkMinSeconds: number; // world s spent drinking per visit
    DrinkMaxSeconds: number;
    TravelTimeoutSeconds: number; // a visit that never reaches the water is given up
    EdgeGap: number; // m: drinking spot is this far outside the water's edge
    DrinkReach: number; // m: how close to the drinking spot counts as there
    GlowFullEssence: number; // pond essence at which the glow is brightest
  };
  /** Fruit you can tap: eat / take into the stock / drop; creatures eat fruit they can reach; spirit blooms. */
  Fruit: {
    NormalTrust: number; // trust a wild creature gains eating a fruit
    SpiritTrust: number; // ... a spirit fruit (it also gains SpiritFruit.StealLevels levels)
    HareReachHeight: number; // m above the ground a hare can reach (moths reach any height)
    EatDistance: number; // m (horizontal): this close to a fruit a creature eats it
    GroundLureRadius: number; // m: wild creatures this close come for fruit they can reach
    RotDays: number; // in-game days a normal fruit lasts on the ground (spirit fruit never rots)
    FallGravity: number; // m/s^2, dropped fruit
    PickRadius: number; // m, tap target around a fruit / bloom
    PickMaxDistance: number; // m from the camera
    BloomGrowDays: number; // a planted spirit fruit becomes a Spirit Bloom after this many days
    BloomEssencePerDay: number; // a grown bloom fills with Life Essence
    BloomCapacity: number;
    BloomRootReach: number; // m from a root tip to the bloom's roots (below its base)
    BloomConnectPerSecond: number; // essence per world second while a root is connected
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
  const s = e.SpiritFruit;
  for (const k of ['PourCost', 'SpiritBranchGrowSeconds', 'LureRadius', 'StealLevels', 'YearsPerFruit', 'EnergyRegen', 'AttackDamage', 'Capacity', 'Radius'] as const) pos(s[k], `SpiritFruit.${k}`);
  if (!(s.UnlockTier >= 0) || !(s.MaxYearsPerLife >= 0)) fail('SpiritFruit.UnlockTier / MaxYearsPerLife must be >= 0');
  const p = e.Pond;
  for (const k of ['DripCost', 'DripAmount', 'DrainPerSecond', 'XpPerLevel', 'XpBase', 'LureRadius', 'VisitMinSeconds', 'DrinkMinSeconds', 'TravelTimeoutSeconds', 'EdgeGap', 'DrinkReach', 'GlowFullEssence', 'HealFractionPerSecond'] as const) pos(p[k], `Pond.${k}`);
  if (!(p.XpPerEssence >= 0)) fail('Pond.XpPerEssence must be >= 0');
  const f = e.Fruit;
  for (const k of ['NormalTrust', 'SpiritTrust', 'HareReachHeight', 'EatDistance', 'GroundLureRadius', 'RotDays', 'FallGravity', 'PickRadius', 'PickMaxDistance', 'BloomGrowDays', 'BloomEssencePerDay', 'BloomCapacity', 'BloomRootReach', 'BloomConnectPerSecond'] as const) pos(f[k], `Fruit.${k}`);
  if (!(p.VisitMaxSeconds >= p.VisitMinSeconds) || !(p.DrinkMaxSeconds >= p.DrinkMinSeconds)) fail('Pond Max seconds must be >= Min');
  return e;
}

export const ESSENCE: EssenceTuning = validateEssenceTuning(raw as EssenceTuning);
