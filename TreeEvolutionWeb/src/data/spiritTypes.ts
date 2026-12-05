// Spirit Servant tuning (web only): the summoned spirit girl, her levels, skills, possession, XP split and
// auto behaviour. Numbers live in spiritTuning.json.
import raw from './spiritTuning.json';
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

export interface SpiritTuning {
  Level: SpiritLevelTuning;
  Body: SpiritBodyTuning;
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
  return s;
}

export const SPIRIT: SpiritTuning = validateSpiritTuning(raw as SpiritTuning);
