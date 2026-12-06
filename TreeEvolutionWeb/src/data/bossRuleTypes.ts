// Bosses that rule an area for the tree (user 2026-12-06: "a bosses tab that lets me ... assign a boss to a
// area"): crew size and spawning, what each focus yields, couriers to the tree. Numbers live in
// bossRuleTuning.json; the logic is game/bossRule.ts.
import raw from './bossRuleTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';

export type BossFocus = 'gather' | 'hunt' | 'defend';
export const BOSS_FOCUSES: BossFocus[] = ['gather', 'hunt', 'defend'];

export interface BossFocusDef {
  Id: BossFocus;
  Label: string;
  Detail: string;
}

export interface BossRuleTuning {
  /** Play minutes between new crew members (while under MaxCrew). */
  CrewSpawnMinutes: number;
  /** Most crew members; left out = no cap (user 2026-12-06: no limits; new ones still need a free animal slot). */
  MaxCrew?: number;
  /** Where in the area the boss sits (fraction of the area's outline round its centre). */
  SeatFraction: number;
  /** Crew homes are spread over this fraction of the area. */
  CrewSpreadFraction: number;
  /** m: the boss walks back to its seat, a crew member to its post, when farther than this. */
  Leash: number;
  /** Seconds a crew member keeps a target before looking again. */
  ThinkSeconds: number;
  Focuses: BossFocusDef[];
  Gather: {
    /** Resource units each crew member forages per play minute (resources focus). */
    PerMemberPerMinute: number;
    Resources: ResourceId[];
  };
  Hunt: {
    /** m round each hunter it looks for prey (only inside the area). */
    Radius: number;
    /** Prey up to the hunter's level + this. */
    LevelMargin: number;
    HaulPerKill: number;
    HaulPerKillLevel: number;
    Resources: ResourceId[];
  };
  Defend: {
    /** m round its post a defender attacks wild creatures. */
    Radius: number;
  };
  /** Every crew member (any focus) attacks wild creatures this close to itself, m. */
  Guard: { Radius: number };
  Courier: {
    /** Units in stock that send a courier at once. */
    ShipAt: number;
    /** Play minutes after which any stock (> 0) is sent anyway. */
    ShipMinutes: number;
    /** Play minutes a courier may take; after that the load counts as delivered (a stuck walker). */
    MaxMinutes: number;
    /** m from the trunk that counts as arrived. */
    Reach: number;
    /** m from its post that counts as back. */
    BackReach: number;
  };
}

export function validateBossRule(t: BossRuleTuning): BossRuleTuning {
  const pos = (n: number, what: string) => {
    if (!(Number.isFinite(n) && n > 0)) throw new Error(`bossRuleTuning: ${what} must be > 0`);
  };
  pos(t.CrewSpawnMinutes, 'CrewSpawnMinutes');
  if (t.MaxCrew !== undefined) pos(t.MaxCrew, 'MaxCrew');
  pos(t.ThinkSeconds, 'ThinkSeconds');
  pos(t.Leash, 'Leash');
  pos(t.Courier.Reach, 'Courier.Reach');
  pos(t.Courier.BackReach, 'Courier.BackReach');
  pos(t.Gather.PerMemberPerMinute, 'Gather.PerMemberPerMinute');
  pos(t.Hunt.Radius, 'Hunt.Radius');
  pos(t.Defend.Radius, 'Defend.Radius');
  pos(t.Guard.Radius, 'Guard.Radius');
  pos(t.Courier.ShipAt, 'Courier.ShipAt');
  pos(t.Courier.ShipMinutes, 'Courier.ShipMinutes');
  pos(t.Courier.MaxMinutes, 'Courier.MaxMinutes');
  for (const f of BOSS_FOCUSES) if (!t.Focuses.some((d) => d.Id === f)) throw new Error(`bossRuleTuning: focus ${f} missing`);
  for (const r of [...t.Gather.Resources, ...t.Hunt.Resources]) if (!RESOURCE_IDS.includes(r)) throw new Error(`bossRuleTuning: unknown resource ${r}`);
  if (t.Gather.Resources.length === 0 || t.Hunt.Resources.length === 0) throw new Error('bossRuleTuning: resource lists must not be empty');
  return t;
}

export const BOSS_RULE: BossRuleTuning = validateBossRule(raw as BossRuleTuning);
