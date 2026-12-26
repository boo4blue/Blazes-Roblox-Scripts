// Human character tuning (web only): the lost villager who joins the tree as a controllable follower.
// Numbers live in humanTuning.json; this file types and validates them.
import raw from './humanTuning.json';
import type { IconName } from './types';

export type HumanLookKey = 'villager' | 'villager_m';
export type HumanSkillId = 'strike' | 'throw_stone' | 'gather';
export const HUMAN_SKILL_IDS: readonly HumanSkillId[] = ['strike', 'throw_stone', 'gather'];

export interface HumanLevelTuning {
  Start: number; // level a new villager arrives at
  XpPerLevel: number;
  HealthBase: number;
  HealthPerLevel: number;
  AttackBase: number; // damage of one Strike at level 1
  AttackPerLevel: number;
  DefenseBase: number; // fraction of damage ignored
  DefensePerLevel: number;
  MaxDefense: number;
  SpeedBase: number; // m per world second
  SpeedPerLevel: number;
}

export interface HumanBodyTuning {
  ModelScale: number; // the 1.6 m base model is scaled by this
  TurnRateDeg: number;
  ArriveReach: number; // m: this close to a goal counts as there
  RegenFractionPerSecond: number; // of max health, out of combat
  RegenDelaySeconds: number; // world s after the last hit
  CameraTargetHeight: number; // m: where the control camera looks on the body
  FollowDistance: number; // m from the trunk a follower idles at
}

export interface HumanArrivalTuning {
  FirstDays: number; // in-game days into a new game before the first villager walks in
  NextDays: number; // in-game days after a death before the next one comes
  SpawnRadiusFraction: number; // of the world walk radius: where they appear
  WalkSpeed: number; // m per world second while walking in
  WaitDistance: number; // m from the trunk where they stop and wait to be befriended
  TrustToJoin: number;
  FruitTrust: number; // trust per fruit given
  SpiritFruitTrust: number;
  EssenceTrust: number; // trust per Life Essence gift
  GiftReach: number; // m: a gift needs the villager this close to the trunk
  EssenceGiftCost: number; // Life Essence spent by one Life Essence gift
}

export interface HumanSkillDef {
  Id: HumanSkillId;
  Name: string;
  Range: number; // m
  CooldownSeconds: number; // world s
  DamageScale: number; // × attack (0 = no damage)
  Icon: IconName;
}

export interface HumanTuning {
  Level: HumanLevelTuning;
  Body: HumanBodyTuning;
  Arrival: HumanArrivalTuning;
  Skills: HumanSkillDef[];
  Gather: { Amount: number; Xp: number }; // resource units per Gather, XP per Gather
  Xp: { KillMultiplier: number }; // × the usual kill XP
  Talk: { Lines: string[] }; // what a villager says, in turn, from the HUD Vision Talk tab (phase B)
  Names: string[]; // villagers are named from this list in turn
  /** The body look of the villager with the same index in Names (concept/anime/outfits.js LOOKS key). */
  Looks: HumanLookKey[];
  Retaliate: { Seconds: number; Range: number }; // a creature it hit strikes back this long, within this range
  /** Overrides of the spirit's walk pose for the villager's body (world/humanBody.ts). */
  Anim: Partial<Record<'StepsPerMeter' | 'WalkStrideDeg' | 'WalkKneeDeg' | 'WalkArmSwingDeg' | 'WalkLeanDeg' | 'IdleArmDriftDeg', number>>;
  Look: { StandInColor: string; NameTagHeight: number };
}

export function validateHumanTuning(t: HumanTuning): HumanTuning {
  const fail = (m: string): never => {
    throw new Error(`humanTuning.json: ${m}`);
  };
  const pos = (v: number, what: string) => {
    if (!(Number.isFinite(v) && v > 0)) fail(`${what} must be > 0`);
  };
  const L = t.Level;
  if (!(L.Start >= 1)) fail('Level.Start must be ≥ 1');
  for (const k of ['XpPerLevel', 'HealthBase', 'AttackBase', 'SpeedBase'] as const) pos(L[k], `Level.${k}`);
  if (!(L.MaxDefense >= 0 && L.MaxDefense < 1)) fail('Level.MaxDefense is 0..1');
  const B = t.Body;
  for (const k of ['ModelScale', 'TurnRateDeg', 'ArriveReach', 'CameraTargetHeight', 'FollowDistance'] as const) pos(B[k], `Body.${k}`);
  const A = t.Arrival;
  for (const k of ['FirstDays', 'NextDays', 'WalkSpeed', 'WaitDistance', 'TrustToJoin', 'GiftReach', 'EssenceGiftCost'] as const) pos(A[k], `Arrival.${k}`);
  if (!(A.SpawnRadiusFraction > 0 && A.SpawnRadiusFraction <= 1)) fail('Arrival.SpawnRadiusFraction is 0..1');
  for (const id of HUMAN_SKILL_IDS) {
    const s = t.Skills.find((x) => x.Id === id);
    if (!s) fail(`Skills: ${id} is missing`);
    else {
      pos(s.Range, `Skills.${id}.Range`);
      pos(s.CooldownSeconds, `Skills.${id}.CooldownSeconds`);
      if (!(s.DamageScale >= 0)) fail(`Skills.${id}.DamageScale must be ≥ 0`);
    }
  }
  pos(t.Gather.Amount, 'Gather.Amount');
  if (!(t.Talk?.Lines?.length > 0) || t.Talk.Lines.some((l) => !l)) fail('Talk.Lines must hold at least one line');
  if (!(t.Names.length > 0)) fail('Names must not be empty');
  if (!(t.Looks?.length === t.Names.length) || t.Looks.some((l) => l !== 'villager' && l !== 'villager_m')) fail('Looks: one of villager / villager_m per name');
  pos(t.Retaliate.Seconds, 'Retaliate.Seconds');
  pos(t.Retaliate.Range, 'Retaliate.Range');
  for (const [k, v] of Object.entries(t.Anim ?? {})) if (k !== '_comment' && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) fail(`Anim.${k} must be ≥ 0`);
  pos(t.Look?.NameTagHeight, 'Look.NameTagHeight');
  return t;
}

export const HUMAN: HumanTuning = validateHumanTuning(raw as HumanTuning);
