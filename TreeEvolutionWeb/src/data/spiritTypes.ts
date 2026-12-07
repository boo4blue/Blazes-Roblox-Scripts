// Spirit Servant tuning (web only): the summoned spirit girl, her levels, skills, possession, XP split and
// auto behaviour. Numbers live in spiritTuning.json.
import raw from './spiritTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { IconName } from './types';

export type SpiritSkillId = 'spirit_bolt' | 'haunt' | 'wisp_ward';
export type SpiritMode = 'smart' | 'guard' | 'hunt' | 'gather' | 'manage';
export const SPIRIT_MODES: readonly SpiritMode[] = ['smart', 'guard', 'hunt', 'gather', 'manage'];

export interface SpiritLevelTuning {
  Start: number; // level when summoned
  XpPerLevel: number;
  HealthBase: number;
  HealthPerLevel: number;
  AttackBase: number; // damage of one Spirit Bolt at Power 1
  AttackPerLevel: number;
  DefenseBase: number; // fraction of damage ignored
  DefensePerLevel: number;
  MaxDefense: number;
  SpeedBase: number; // m per world second in her own body
  SpeedPerLevel: number;
}

export interface SpiritBodyTuning {
  PreloadAtEvolution: number; // her model starts downloading in the background once the Evolution points reach this (before she is bought)
  ModelScale: number; // the 1.6 m base model is scaled by this
  FloatHeight: number; // m above the ground
  BobHeight: number;
  BobHz: number;
  TurnRateDeg: number;
  ArriveReach: number; // m: this close to where she was going counts as there
  ReformSeconds: number; // world s after fading at 0 health
  RegenFractionPerSecond: number; // of max health, out of combat
  RegenDelaySeconds: number; // world s after the last hit
  RoamRadius: number; // m from the centre she may go; 0 = the whole world
  CameraTargetHeight: number; // m: where the control camera looks on her body
}

/** Connected underground phase 2 (game/spiritUnder.ts): her body in the walk space, and Shrink. */
export interface SpiritUnderTuning {
  Radius: number; // m: her body's radius at full size (form BodyScale 1)
  Height: number; // m: her body's height at full size
  ShrinkScale: number; // × her size while shrunk
  ShrinkSpeedScale: number; // × her speed while shrunk
}

export interface SpiritPossessTuning {
  Reach: number; // m: she must be this close to take a body
  WeakFraction: number; // a body at or below this fraction of its max health can be taken
  HostShare: number; // fraction of her own stats added to the body she is in
  HostSpeedBonus: number; // body speed × (1 + HostShare × this)
  ServantDays: number; // in-game days inside one body until it is her servant
  ExitGap: number; // m beside the body where she appears on release
}

export interface SpiritXpTuning {
  HostMultiplier: number; // XP a body she is in earns from everything
  SpiritBodyMultiplier: number; // XP she earns in her own body
  HostTrickleXpPerSecond: number; // passive XP per world s while in a body (before the multiplier)
  DefaultSpiritShare: number; // fraction of a body's XP she keeps
  MinShare: number;
  MaxShare: number;
}

export interface SpiritSkillDef {
  Id: SpiritSkillId;
  Name: string;
  Description: string;
  Icon: IconName;
  Range: number; // m (0 = herself)
  Power: number; // bolt: × her attack; haunt: speed multiplier on foes; ward: shield as a fraction of max health
  HostPower: number; // bolt power while in a body (her attack × this)
  Seconds: number; // effect duration (world s)
  CooldownSeconds: number; // world s
  InHost: boolean; // usable while she is in a body
}

export interface SpiritBrainTuning {
  ThinkSeconds: number;
  GuardRadius: number; // m around the trunk she defends
  FollowDistance: number; // m from the trunk she idles at
  HuntRadius: number; // m around her she looks for bodies / prey
  ManageSeconds: number; // world s between servant check-ups
  RetaliateRange: number; // m: a creature she hit strikes back this close
  RetaliateSeconds: number; // world s it stays angry after her last hit
  WardHealthFraction: number; // she raises Wisp Ward below this health
  FollowSlack: number; // she walks back once farther than FollowDistance × this
  TakeReachFraction: number; // she closes to Possess.Reach × this before taking a body
  BoltApproachFraction: number; // she fights from Spirit Bolt range × this
}

export interface SpiritFlyTuning {
  CruiseHeight: number; // m above her float height when she flies
  MinHeight: number; // m: from here up she has the full flying pose and speed (takeoff / landing blend below)
  MaxHeight: number; // m: highest she can fly
  LowHeight: number; // m: lowest she skims while flying (the player dives down to it)
  LevelDeadzoneDeg: number; // camera pitch within ± this keeps her height while the player flies her
  DiveLandSeconds: number; // world s diving at LowHeight before she lands
  ClimbSpeed: number; // m per world second up or down
  SpeedMultiplier: number; // × her ground speed while flying
  TakeoffSeconds: number; // world s crouch before she leaves the ground
  LandSeconds: number; // world s settling after touching down
  AutoFlyDistance: number; // m: on her own she flies to anything farther than this
  AutoFlyModes: SpiritMode[]; // modes in which she flies whenever she moves on her own
  AutoLandSeconds: number; // world s with nowhere to go before she lands on her own
}

/** Procedural pose numbers (degrees, seconds, metres). Real-time seconds (it is only the look). */
export interface SpiritAnimTuning {
  MoveBlendSeconds: number;
  FlyBlendSeconds: number;
  FullSpeedFraction: number; // speed / her max speed that counts as full stride / full flying lean
  StepsPerMeter: number;
  WalkStrideDeg: number;
  WalkKneeDeg: number;
  WalkArmSwingDeg: number;
  WalkLeanDeg: number;
  IdleArmDriftDeg: number;
  IdleArmDriftHz: number;
  FlyLeanDeg: number;
  FlyHoverLeanDeg: number;
  FlyLegTrailDeg: number;
  FlyKneeDeg: number;
  FlyLegFlutterDeg: number;
  FlyFlutterHz: number;
  FlyArmBackDeg: number;
  FlyArmOutDeg: number;
  FlyHeadUpDeg: number;
  FlyBankDeg: number;
  FlyClimbTiltDeg: number; // hips tilt back at a full-speed climb / forward at a full-speed dive
  FlyBankPerTurnRate: number; // bank fraction per rad/s of turning
  HoverLegsDeg: number;
  HoverKneeDeg: number;
  CrouchThighDeg: number;
  CrouchKneeDeg: number;
  CrouchLeanDeg: number;
  CrouchDrop: number; // m the hips drop at full crouch
  CastSeconds: number;
  CastArmDeg: number;
  CastTwistDeg: number;
  HauntSeconds: number;
  HauntArmDeg: number;
  HauntLeanBackDeg: number;
  WardSeconds: number;
  WardArmDeg: number;
  WardElbowDeg: number;
  DiveSeconds: number;
  DiveArc: number; // m the dive arcs up
  DiveEndScale: number;
  EmergeSeconds: number;
  FadeSeconds: number;
  FadeSink: number; // m
  ReformGrowSeconds: number;
  SpinTurns: number;
}

/** Tap-to-act while the player controls her (game/spiritAutoMove.ts, spiritTapActs.ts, spiritCarry.ts). */
export interface SpiritTapTuning {
  ArriveMargin: number; // m: she stops this much inside an action's reach (at most 20% of it)
  AttackReach: number; // m: a body's Attack / abilities on the tapped creature
  SocialReach: number; // m: Feed Essence, fruit gifts, Command
  CollectReach: number; // m: Collect actions on objects that hold resources
  EatReach: number; // m: eating a tapped fruit (in a body)
  DrinkReach: number; // m from the water's edge (in a body)
  DepositReach: number; // m from the trunk: what she carries goes into the tree's stock
  StuckSeconds: number; // no StuckProgress m closer for this long = she gives up
  StuckProgress: number; // m
  MaxSeconds: number; // a trip longer than this is given up (world s)
  WaitMaxSeconds: number; // at the target, how long she waits for a cooldown
  CancelInput: number; // joystick strength that cancels a trip
}

/** Her own resource storage (game/spiritCarry.ts): what she gathers for the tree, emptied at the trunk. */
export interface SpiritStorageTuning {
  Caps: Record<ResourceId, number>; // most she holds of each resource
}

/** Her HUD (ui/spiritHud.ts): when a Health / Stamina / Mana bar counts as low (number turns amber). */
export interface SpiritHudTuning {
  LowHealthFraction: number; // Health / max at or below this is low (her own and her body's)
  LowEnergyFraction: number; // the body's Stamina / Mana at or below this share of max is low
}

/** The tree caring for her (game/spiritCare.ts), from her card. */
export interface SpiritCareTuning {
  EssenceCost: number; // Life Essence one Heal costs
  EssenceHealFraction: number; // share of her max HP one Heal restores
  FruitHealFraction: number; // share of her max HP a fruit restores
  FruitXp: number; // XP a fruit gives her
  SpiritFruitLevels: number; // a spirit fruit gives this many levels' worth of XP
  TapRadius: number; // m: a tap whose ray passes this close to her body picks her (as the tree)
}

/** Her dash (game/spiritDash.ts): a burst in her own body, on foot or flying. */
export interface SpiritDashTuning {
  SpeedMultiplier: number; // times her speed while dashing (on top of flight's)
  Seconds: number; // how long a dash lasts
  CooldownSeconds: number; // after it ends, before the next one
}

export interface SpiritTuning {
  Hud: SpiritHudTuning;
  Dash: SpiritDashTuning;
  Care: SpiritCareTuning;
  Storage: SpiritStorageTuning;
  Tap: SpiritTapTuning;
  Fly: SpiritFlyTuning;
  Anim: SpiritAnimTuning;
  Level: SpiritLevelTuning;
  Body: SpiritBodyTuning;
  Under: SpiritUnderTuning;
  Possess: SpiritPossessTuning;
  Xp: SpiritXpTuning;
  Skills: SpiritSkillDef[];
  Brain: SpiritBrainTuning;
}

export function validateSpiritTuning(s: SpiritTuning): SpiritTuning {
  const fail = (msg: string) => {
    throw new Error(`spiritTuning.json: ${msg}`);
  };
  const L = s.Level;
  for (const k of ['Start', 'XpPerLevel', 'HealthBase', 'AttackBase', 'SpeedBase'] as const) if (!(L[k] > 0)) fail(`Level.${k} must be > 0`);
  if (!(L.MaxDefense >= 0 && L.MaxDefense < 1)) fail('Level.MaxDefense must be in [0, 1)');
  const P = s.Possess;
  if (!(P.Reach > 0 && P.ServantDays > 0)) fail('Possess.Reach and ServantDays must be > 0');
  if (!(P.WeakFraction > 0 && P.WeakFraction <= 1)) fail('Possess.WeakFraction must be in (0, 1]');
  if (!(P.HostShare >= 0 && P.HostShare <= 1)) fail('Possess.HostShare must be in [0, 1]');
  const X = s.Xp;
  if (!(X.MinShare > 0 && X.MinShare <= X.DefaultSpiritShare && X.DefaultSpiritShare <= X.MaxShare && X.MaxShare <= 1)) fail('Xp shares out of order');
  if (!(X.HostMultiplier > 0 && X.SpiritBodyMultiplier > 0)) fail('Xp multipliers must be > 0');
  if (!(s.Body.ReformSeconds > 0)) fail('Body.ReformSeconds must be > 0');
  const ids = new Set<string>();
  for (const k of s.Skills) {
    if (ids.has(k.Id)) fail(`duplicate skill ${k.Id}`);
    ids.add(k.Id);
    if (!(k.CooldownSeconds > 0)) fail(`${k.Id}: CooldownSeconds must be > 0`);
  }
  for (const id of ['spirit_bolt', 'haunt', 'wisp_ward']) if (!ids.has(id)) fail(`missing skill ${id}`);
  if (!(s.Brain.ThinkSeconds > 0 && s.Brain.ManageSeconds > 0)) fail('Brain timers must be > 0');
  const C = s.Care;
  for (const k of ['EssenceCost', 'EssenceHealFraction', 'FruitHealFraction', 'TapRadius'] as const) if (!(C[k] > 0)) fail(`Care.${k} must be > 0`);
  if (!(C.FruitXp >= 0 && C.SpiritFruitLevels >= 0)) fail('Care.FruitXp and SpiritFruitLevels must be >= 0');
  const D = s.Dash;
  if (!(D.SpeedMultiplier > 1 && D.Seconds > 0 && D.CooldownSeconds >= 0)) fail('Dash: SpeedMultiplier must be > 1, Seconds > 0, CooldownSeconds >= 0');
  const F = s.Fly;
  if (!(F.LowHeight >= 0 && F.LowHeight < F.MinHeight && F.MinHeight <= F.CruiseHeight && F.CruiseHeight <= F.MaxHeight)) fail('Fly heights out of order');
  if (!(F.ClimbSpeed > 0 && F.SpeedMultiplier > 0)) fail('Fly.ClimbSpeed and SpeedMultiplier must be > 0');
  if (!(F.LevelDeadzoneDeg >= 0 && F.LevelDeadzoneDeg < 45 && F.DiveLandSeconds >= 0)) fail('Fly.LevelDeadzoneDeg must be in [0, 45), DiveLandSeconds >= 0');
  if (!(s.Hud.LowHealthFraction > 0 && s.Hud.LowHealthFraction < 1)) fail('Hud.LowHealthFraction must be in (0, 1)');
  if (!(s.Hud.LowEnergyFraction > 0 && s.Hud.LowEnergyFraction < 1)) fail('Hud.LowEnergyFraction must be in (0, 1)');
  for (const id of RESOURCE_IDS) if (!(s.Storage.Caps[id] > 0)) fail(`Storage.Caps.${id} must be > 0`);
  if (!(F.TakeoffSeconds >= 0 && F.LandSeconds >= 0 && F.AutoLandSeconds >= 0)) fail('Fly timers must be >= 0');
  for (const m of F.AutoFlyModes) if (!SPIRIT_MODES.includes(m)) fail(`Fly.AutoFlyModes: unknown mode ${m}`);
  const T = s.Tap;
  for (const k of ['AttackReach', 'SocialReach', 'CollectReach', 'EatReach', 'DrinkReach', 'DepositReach', 'StuckSeconds', 'MaxSeconds'] as const)
    if (!(T[k] > 0)) fail(`Tap.${k} must be > 0`);
  if (!(T.ArriveMargin >= 0 && T.StuckProgress >= 0 && T.WaitMaxSeconds >= 0 && T.CancelInput >= 0)) fail('Tap margins must be >= 0');
  const U = s.Under;
  if (!(U.Radius > 0 && U.Height > 2 * U.Radius)) fail('Under: Radius must be > 0 and Height > 2 × Radius');
  if (!(U.ShrinkScale > 0 && U.ShrinkScale < 1 && U.ShrinkSpeedScale > 0)) fail('Under: ShrinkScale must be in (0, 1), ShrinkSpeedScale > 0');
  const A = s.Anim;
  for (const k of ['MoveBlendSeconds', 'FlyBlendSeconds', 'FullSpeedFraction', 'CastSeconds', 'HauntSeconds', 'WardSeconds', 'DiveSeconds', 'EmergeSeconds', 'FadeSeconds', 'ReformGrowSeconds'] as const)
    if (!(A[k] > 0)) fail(`Anim.${k} must be > 0`);
  return s;
}

export const SPIRIT: SpiritTuning = validateSpiritTuning(raw as SpiritTuning);
