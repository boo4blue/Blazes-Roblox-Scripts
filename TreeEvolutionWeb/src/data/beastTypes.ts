// Beast tuning (web only, Step 6): the beast powers the tree can learn and the numbers behind the
// orders friendly creatures follow. Numbers live in beastTuning.json.
import raw from './beastTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { IconName } from './types';

export type PowerId = 'beast_command' | 'possession' | 'shared_sight';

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

/** Step 6b: Possession (drive a friendly creature) and Shared Sight (watch through its eyes). */
export interface PossessionTuning {
  DrainBase: number; // Mana / s while possessing a Lv 1 creature at the trunk
  DrainPerLevel: number; // + per level above 1
  SightDrainBase: number; // Shared Sight, Mana / s
  SightDrainPerLevel: number;
  DrainPerMetre: number; // drain x (1 + this x metres from the trunk)
  StartSeconds: number; // need this many seconds of drain in Mana to start
  SnapHealthFraction: number; // a possessed creature this hurt (of max health) sends you back
  HareSpeed: number; // m/s at full joystick
  MothSpeed: number;
  MothHoverHeight: number; // m above the ground
  HopHz: number; // hops per second while a possessed hare moves
  ActionReach: number; // m: fruit, shore and prey this close can be eaten / drunk / attacked
  SightRadius: number; // m: Shared Sight names the nearest thing this close
  SightConeDeg: number; // half-angle of what counts as "in view"
  Camera: {
    BehindDistance: number; // m behind the creature
    BehindHeight: number; // m above it
    LookHeight: number; // m above the creature the behind camera looks at
    EyeHeight: number; // m above the creature's origin for the eye view
    EyeForward: number; // m ahead of it
    FieldOfView: number; // degrees
    PitchRangeDeg: number;
    TurnRateDeg: number; // joystick left / right, degrees per second
    LookSmoothing: number; // s
    FollowSmoothing: number; // s
    GlideSeconds: number; // tree view <-> creature
    AboveGround: number; // m: the camera never goes lower than this over the ground
  };
}

/** Mortal friends: wild creatures fight back and attack weaker friends; fighters retreat when hurt. */
export interface CombatTuning {
  AggroRadius: number; // m: a wild creature attacks a lower-level friend this close
  ChaseRadius: number; // m: it gives up when the foe gets this far away
  WildGiveUpFraction: number; // a wild fighter this hurt (of max health) gives up and flees
  RetreatFraction: number; // a fighting friend this hurt goes back to the trunk...
  ResumeFraction: number; // ...and fights again once healed to this
  RestHealFractionPerSecond: number; // of max health, resting at the trunk
}

/** A friend that died can be revived from its body, weaker. */
export interface FallenTuning {
  BodyDays: number; // in-game days the body waits before it returns to the soil
  ReviveEssence: number; // Life Essence to revive (root reach, like Feed)
  LevelLossFraction: number; // of its levels lost (at least 1, never below Lv 1)
  WeakDays: number; // in-game days it stays weakened after
  WeakFactor: number; // health and attack while weakened
}

export interface BeastTuning {
  Powers: PowerDef[];
  Orders: OrderTuning;
  Possession: PossessionTuning;
  Combat: CombatTuning;
  Fallen: FallenTuning;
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
  const p = b.Possession;
  for (const k of ['DrainBase', 'SightDrainBase', 'HareSpeed', 'MothSpeed', 'ActionReach', 'SightRadius'] as const) {
    if (!(p[k] > 0)) fail(`Possession.${k} must be > 0`);
  }
  for (const k of ['DrainPerLevel', 'SightDrainPerLevel', 'DrainPerMetre', 'StartSeconds'] as const) {
    if (!(p[k] >= 0)) fail(`Possession.${k} must be >= 0`);
  }
  if (!(p.SnapHealthFraction > 0 && p.SnapHealthFraction < 1)) fail('Possession.SnapHealthFraction must be in (0, 1)');
  if (!(p.Camera.GlideSeconds > 0 && p.Camera.FieldOfView > 0)) fail('Possession.Camera: GlideSeconds and FieldOfView must be > 0');
  const c = b.Combat;
  if (!(c.AggroRadius > 0 && c.ChaseRadius >= c.AggroRadius)) fail('Combat: need 0 < AggroRadius <= ChaseRadius');
  if (!(c.RetreatFraction > 0 && c.ResumeFraction > c.RetreatFraction && c.ResumeFraction <= 1)) fail('Combat: need 0 < RetreatFraction < ResumeFraction <= 1');
  if (!(c.RestHealFractionPerSecond > 0)) fail('Combat.RestHealFractionPerSecond must be > 0');
  const f = b.Fallen;
  if (!(f.BodyDays > 0 && f.ReviveEssence >= 0 && f.WeakDays >= 0)) fail('Fallen: BodyDays > 0, ReviveEssence and WeakDays >= 0');
  if (!(f.LevelLossFraction >= 0 && f.LevelLossFraction < 1 && f.WeakFactor > 0 && f.WeakFactor <= 1)) fail('Fallen: LevelLossFraction in [0, 1), WeakFactor in (0, 1]');
  return b;
}

export const BEAST: BeastTuning = validateBeastTuning(raw as BeastTuning);
