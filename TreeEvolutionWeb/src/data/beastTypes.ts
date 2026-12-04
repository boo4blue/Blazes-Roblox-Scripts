// Beast tuning (web only, Step 6): the beast powers the tree can learn and the numbers behind the
// orders friendly creatures follow. Numbers live in beastTuning.json.
import raw from './beastTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { IconName } from './types';

export type PowerId = 'beast_command';

export interface PowerDef {
  Id: PowerId;
  Name: string;
  Description: string;
  Icon: IconName;
  /** Evolution to learn it from the Skills tab (once you have had a friendly creature). */
  EvolutionCost: number;
}

export interface OrderTuning {
  ArriveReach: number; // m: this close to a spot counts as there
  TargetReachExtra: number; // m beyond an object's edge
  CarryAmount: number; // resource units per gathering trip
  TrunkReach: number; // m from the trunk centre where carried resources are handed over
  SpotPondGap: number; // m: a spot tapped on the water is moved this far past the shore
  SpotTrunkGap: number; // m: a spot tapped at the trunk is moved this far out
  AttackBase: number; // damage per strike at Lv 1
  AttackPerLevel: number;
  AttackIntervalSeconds: number; // world s between strikes
  KillXpPerLevel: number; // XP for the attacker per level of what it kills
  GuardRadius: number; // m
  GuardLeaveFactor: number; // a guard stops chasing past GuardRadius * this
  AdventureSeconds: number; // world s away
  AdventureEdgeFraction: number; // of the clearing radius: where it leaves and comes back
  AdventureLoot: {
    Resources: ResourceId[];
    AmountMin: number;
    AmountMax: number;
    AmountPerLevel: number;
    EvolutionChance: number;
    EvolutionMin: number;
    EvolutionMax: number;
    XpBase: number;
    XpPerLevel: number;
  };
}

export interface BeastTuning {
  Powers: PowerDef[];
  Orders: OrderTuning;
}

export function validateBeastTuning(b: BeastTuning): BeastTuning {
  const fail = (msg: string) => {
    throw new Error(`beastTuning.json: ${msg}`);
  };
  const ids = new Set<string>();
  for (const p of b.Powers) {
    if (ids.has(p.Id)) fail(`duplicate power ${p.Id}`);
    ids.add(p.Id);
    if (!(p.EvolutionCost >= 0)) fail(`${p.Id}: EvolutionCost must be >= 0`);
  }
  const o = b.Orders;
  for (const k of ['ArriveReach', 'CarryAmount', 'TrunkReach', 'AttackBase', 'AttackIntervalSeconds', 'GuardRadius', 'AdventureSeconds'] as const) {
    if (!(o[k] > 0)) fail(`Orders.${k} must be > 0`);
  }
  if (!(o.GuardLeaveFactor >= 1)) fail('Orders.GuardLeaveFactor must be >= 1');
  if (!(o.AdventureEdgeFraction > 0 && o.AdventureEdgeFraction <= 1)) fail('Orders.AdventureEdgeFraction must be in (0, 1]');
  const l = o.AdventureLoot;
  if (!l.Resources.length || l.Resources.some((r) => !RESOURCE_IDS.includes(r))) fail('AdventureLoot.Resources must be resources');
  if (!(l.AmountMin >= 0 && l.AmountMax >= l.AmountMin)) fail('AdventureLoot amounts out of order');
  if (!(l.EvolutionChance >= 0 && l.EvolutionChance <= 1)) fail('AdventureLoot.EvolutionChance must be 0..1');
  return b;
}

export const BEAST: BeastTuning = validateBeastTuning(raw as BeastTuning);
