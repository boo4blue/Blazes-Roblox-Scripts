// Beast tuning (web only, Step 6): the beast powers the tree can learn and the numbers behind the
// orders friendly creatures follow. Numbers live in beastTuning.json.
import raw from './beastTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { IconName } from './types';

export type PowerId = 'beast_command' | 'possession' | 'shared_sight' | 'spirit_servant';

export interface PowerDef {
  Id: PowerId;
  Name: string;
  Description: string;
  Icon: IconName;
  /** Evolution to learn it from the Skills tab (once you have had a friendly creature). */
  EvolutionCost: number;
  /** For sale from the start (not only after the first friendly creature). */
  AlwaysOffered?: boolean;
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
  FollowDistance: number; // m: follow / guard-the-spirit orders keep this close to her (or the tree)
  AutoFightRadius: number; // m: with Auto Fight on, a friend with no order attacks wild ones this close
  AssistMemorySeconds: number; // "attack what I attack": the player's last hit target counts this long (world s)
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
    /** m: a body with this select radius (a hare) gets the distances above; bigger bodies push the camera
     *  back and up in proportion (radius / this), up to MaxSizeScale (user 2026-12-06: a boss filled the screen). */
    SizeReference: number;
    MaxSizeScale: number;
    /** Underground (connected underground phase 2): the behind camera is pulled in toward the body along
     *  this many samples until it is in open dug space, then UnderMargin m nearer (no ground clamp there). */
    UnderSteps: number;
    UnderMargin: number;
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

/** Step 6c: every creature's own Stamina and Mana (abilities spend them). */
export interface EnergyTuning {
  StaminaBase: number;
  StaminaPerLevel: number;
  ManaBase: number;
  ManaPerLevel: number;
  StaminaRegenPerSecond: number;
  ManaRegenPerSecond: number;
  PondManaRegenFactor: number; // Mana refills this much faster while it drinks at a pond
}

export type AbilityId = 'kick' | 'dash' | 'burrow' | 'glow_dust' | 'soar' | 'lure_light';

export interface AbilityDef {
  Id: AbilityId;
  Species: string; // creature object id
  UnlockLevel: number;
  DisplayName: string;
  Description: string;
  Icon: IconName;
  Stamina: number;
  Mana: number;
  CooldownSeconds: number;
  Range: number; // m (0 = itself)
  Seconds: number; // how long it lasts
  /** kick: damage ×; dash: speed ×; burrow: Nutrients; glow_dust: speed × of foes; soar: m higher. */
  Power: number;
  PerLevel: number; // burrow: Nutrients per level
  Chance: number; // burrow: chance of a seed
  Knockback: number; // kick: m
  Color: [number, number, number];
  /** Effect size (m) and how long it shows (real s). */
  FxRadius: number;
  FxSeconds: number;
}

/** Step 6c: creature abilities. The AI looks every ThinkSeconds; the rest are its rules of thumb. */
export interface AbilityTuning {
  ThinkSeconds: number;
  DashTrunkDistance: number; // m: dash back to rest when farther than this from the trunk
  DashChaseDistance: number; // m: dash after a foe farther than this
  EscapeHealthFraction: number; // a wild hare this hurt burrows away from a foe in DangerRadius
  SoarHealthFraction: number; // a moth this hurt soars away from a foe in DangerRadius
  DangerRadius: number;
  IdleClearRadius: number; // m: a friend only digs / lures when no foe is this close (dig) or near (lure)
  LureReach: number; // m: lured creatures stop this close to the light
  List: AbilityDef[];
}

/** Friend skill tree: points per level, stats and skill ranks / early unlocks / branch nodes. */
export type StatId = 'health' | 'attack' | 'defense' | 'speed' | 'stamina' | 'mana';

export interface StatDef {
  Id: StatId;
  DisplayName: string;
  Description: string;
  Icon: IconName;
  /** Percent: a fraction of the level value per point (0.05 = +5%); otherwise a flat amount. */
  PerPoint: number;
  Percent: boolean;
}

export interface SkillNodeDef {
  Id: string;
  Ability: AbilityId;
  DisplayName: string;
  Description: string;
  NeedRank: number; // the ability's rank needed first
  Cost: number; // points
  Value: number; // the node's main number (seconds, fraction, factor...: see creatureAbilities.ts)
  Value2: number; // a second number where a node needs one
  /** Menu text: {v} = Value, {v2} = Value2, {p} = Value as a percent. */
  ValueText: string;
}

export interface SkillTreeTuning {
  PointsPerLevel: number;
  /** Highest ability rank; left out = no cap (user 2026-12-06: no limits). */
  MaxRank?: number;
  RankSecondsStep: number; // each rank: Seconds × (1 + step × rank)
  RankCostStep: number; // each rank: Stamina / Mana cost × (1 − step × rank)
  MinCostFraction: number; // ...but never below this fraction
  /** Points to unlock an ability before its level, by its UnlockLevel ("5": 3). */
  EarlyUnlockPoints: Record<string, number>;
  ResetEssence: number; // Life Essence to refund every point
  AutoSeconds: number; // how often Auto / wild creatures spend points (world s)
  Stats: StatDef[];
  /** Change of an ability's Power per rank (added). */
  RankPower: Record<AbilityId, number>;
  /** Menu text for an ability's power: {v} = power after ranks ('' = none shown). */
  PowerText: Record<AbilityId, string>;
  Nodes: SkillNodeDef[];
  /** Auto spending order by species: stat ids, ability ids (a rank, or the unlock) and node ids, repeated. */
  Auto: Record<string, string[]>;
}

export interface BeastTuning {
  Powers: PowerDef[];
  Orders: OrderTuning;
  Possession: PossessionTuning;
  Combat: CombatTuning;
  Fallen: FallenTuning;
  Energy: EnergyTuning;
  Abilities: AbilityTuning;
  SkillTree: SkillTreeTuning;
  MonsterScreen: MonsterScreenTuning;
}

/** The monster management screen (ui/monsterScreen.ts). */
export interface MonsterScreenTuning {
  PortraitPx: number; // each monster's picture is rendered this many pixels square
  PortraitYawDeg: number; // turned this far from straight on…
  PortraitPitchDeg: number; // …and seen this far from above
  PortraitFovDeg: number;
  RefreshSeconds: number; // real s between updates of the numbers while open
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
  if (!(p.Camera.SizeReference > 0 && p.Camera.MaxSizeScale >= 1)) fail('Possession.Camera: SizeReference must be > 0 and MaxSizeScale >= 1');
  if (!(p.Camera.UnderSteps >= 1 && p.Camera.UnderMargin >= 0)) fail('Possession.Camera: UnderSteps must be >= 1 and UnderMargin >= 0');
  const c = b.Combat;
  if (!(c.AggroRadius > 0 && c.ChaseRadius >= c.AggroRadius)) fail('Combat: need 0 < AggroRadius <= ChaseRadius');
  if (!(c.RetreatFraction > 0 && c.ResumeFraction > c.RetreatFraction && c.ResumeFraction <= 1)) fail('Combat: need 0 < RetreatFraction < ResumeFraction <= 1');
  if (!(c.RestHealFractionPerSecond > 0)) fail('Combat.RestHealFractionPerSecond must be > 0');
  const f = b.Fallen;
  if (!(f.BodyDays > 0 && f.ReviveEssence >= 0 && f.WeakDays >= 0)) fail('Fallen: BodyDays > 0, ReviveEssence and WeakDays >= 0');
  const e = b.Energy;
  if (!(e.StaminaBase > 0 && e.ManaBase > 0 && e.StaminaRegenPerSecond >= 0 && e.ManaRegenPerSecond >= 0)) fail('Energy: bases > 0, regen >= 0');
  const abilityIds = new Set<string>();
  for (const a of b.Abilities.List) {
    if (abilityIds.has(a.Id)) fail(`Abilities: duplicate ${a.Id}`);
    abilityIds.add(a.Id);
    if (!(a.UnlockLevel >= 1 && a.CooldownSeconds >= 0 && a.Stamina >= 0 && a.Mana >= 0 && a.Range >= 0 && a.Seconds >= 0 && a.FxRadius > 0 && a.FxSeconds > 0)) fail(`Abilities.${a.Id}: bad numbers`);
  }
  const st = b.SkillTree;
  if (!(st.PointsPerLevel > 0 && (st.MaxRank === undefined || st.MaxRank >= 1) && st.RankCostStep >= 0 && st.MinCostFraction > 0 && st.AutoSeconds > 0 && st.ResetEssence >= 0)) fail('SkillTree: bad numbers');
  for (const n of st.Nodes) {
    if (!abilityIds.has(n.Ability)) fail(`SkillTree node ${n.Id}: unknown ability ${n.Ability}`);
    if (!(n.NeedRank >= 0 && n.NeedRank <= (st.MaxRank ?? Infinity) && n.Cost > 0)) fail(`SkillTree node ${n.Id}: bad numbers`);
  }
  const known = new Set<string>([...st.Stats.map((x) => x.Id), ...abilityIds, ...st.Nodes.map((n) => n.Id)]);
  for (const [sp, list] of Object.entries(st.Auto)) for (const k of list) if (!known.has(k)) fail(`SkillTree.Auto.${sp}: unknown ${k}`);
  if (!(f.LevelLossFraction >= 0 && f.LevelLossFraction < 1 && f.WeakFactor > 0 && f.WeakFactor <= 1)) fail('Fallen: LevelLossFraction in [0, 1), WeakFactor in (0, 1]');
  return b;
}

export const BEAST: BeastTuning = validateBeastTuning(raw as unknown as BeastTuning);
