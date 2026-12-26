// Spirit Servant's own progression (user 2026-12-06: "the spirit's own ui ... skill points or evolving and
// quests for the spirit and upgrades"): skill points per level, forms, her quests, upgrades, all paid with
// Spirit Essence she earns. Numbers live in spiritProgressTuning.json (separate from the tree's tuning).
import raw from './spiritProgressTuning.json';

export type SpiritStatId = 'health' | 'power' | 'defense' | 'speed' | 'fly' | 'dash';
export const SPIRIT_STAT_IDS: SpiritStatId[] = ['health', 'power', 'defense', 'speed', 'fly', 'dash'];

export type SpiritQuestKind = 'kill' | 'fly' | 'carry';
export const SPIRIT_QUEST_KINDS: SpiritQuestKind[] = ['kill', 'fly', 'carry'];

export type SpiritUpgradeId = 'storage' | 'regen' | 'dashCooldown' | 'reform' | 'eyes';
/** 'eyes' unlocks Spirit Eyes at level 1 and widens its range above (spiritEyesTuning.json; PerLevel unused). */
export const SPIRIT_UPGRADE_IDS: SpiritUpgradeId[] = ['storage', 'regen', 'dashCooldown', 'reform', 'eyes'];

export interface SpiritStatDef {
  Id: SpiritStatId;
  Label: string;
  /** Per point: a fraction of the stat (+0.06 = +6%); defense: added to her defense fraction. */
  PerPoint: number;
  /** Most points it takes; left out = no cap (user 2026-12-06: no limits). Defense still stops at MaxDefense. */
  MaxPoints?: number;
}

export interface SpiritFormDef {
  Name: string;
  /** Spirit level needed. */
  Level: number;
  /** Spirit Essence to evolve into it. */
  Cost: number;
  /** × health, power, speed and defense (defense still capped by Points.MaxDefense). */
  StatMultiplier: number;
  /** Her aura colour (CSS hex). */
  Color: string;
  /** m: aura sprite size (0 = none). */
  AuraSize: number;
  /** × her body size. */
  BodyScale: number;
}

export interface SpiritQuestDef {
  Kind: SpiritQuestKind;
  Title: string;
  Unit?: string;
  Target: number;
  Essence: number;
  Xp: number;
}

export interface SpiritUpgradeDef {
  Id: SpiritUpgradeId;
  Label: string;
  /** Highest level; left out = no cap (user 2026-12-06: no limits). */
  MaxLevel?: number;
  BaseCost: number;
  CostGrowth: number;
  /** Per level: the multiplier is 1 + PerLevel × level; a negative one shrinks it to (1 + PerLevel)^level so
   *  it never reaches 0 however high the level. */
  PerLevel: number;
}

export interface SpiritProgressTuning {
  Essence: { PerKill: number; PerKillLevel: number; PerDeliveredUnit: number };
  Points: { PerLevel: number; Stats: SpiritStatDef[]; MaxDefense: number };
  Forms: SpiritFormDef[];
  AuraOpacity: number;
  AuraPulse: number;
  AuraPulseHz: number;
  Quests: { GrowthPerDone: number; Kinds: SpiritQuestDef[] };
  Upgrades: SpiritUpgradeDef[];
}

export function validateSpiritProgress(p: SpiritProgressTuning): SpiritProgressTuning {
  const fail = (msg: string) => {
    throw new Error(`spiritProgressTuning.json: ${msg}`);
  };
  const E = p.Essence;
  if (!(E.PerKill >= 0 && E.PerKillLevel >= 0 && E.PerDeliveredUnit >= 0)) fail('Essence amounts must be >= 0');
  if (!(p.Points.PerLevel > 0 && Number.isInteger(p.Points.PerLevel))) fail('Points.PerLevel must be a whole number > 0');
  if (!(p.Points.MaxDefense > 0 && p.Points.MaxDefense < 1)) fail('Points.MaxDefense must be in (0, 1)');
  for (const id of SPIRIT_STAT_IDS) {
    const s = p.Points.Stats.find((x) => x.Id === id);
    if (!s) fail(`Points.Stats: missing ${id}`);
    else if (!(s.PerPoint > 0 && (s.MaxPoints === undefined || (s.MaxPoints > 0 && Number.isInteger(s.MaxPoints))))) fail(`Points.Stats.${id}: PerPoint and MaxPoints must be > 0`);
  }
  if (!p.Forms.length || p.Forms[0].Cost !== 0) fail('Forms: the first form is her starting form (Cost 0)');
  p.Forms.forEach((f, i) => {
    if (!(f.StatMultiplier > 0 && f.BodyScale > 0 && f.AuraSize >= 0 && f.Cost >= 0)) fail(`Forms.${f.Name}: bad numbers`);
    if (!/^#[0-9a-fA-F]{6}$/.test(f.Color)) fail(`Forms.${f.Name}: Color must be #rrggbb`);
    if (i > 0 && !(f.Level > p.Forms[i - 1].Level)) fail('Forms: levels must rise');
  });
  if (!(p.AuraOpacity > 0 && p.AuraOpacity <= 1 && p.AuraPulse >= 0 && p.AuraPulseHz >= 0)) fail('Aura numbers out of range');
  if (!(p.Quests.GrowthPerDone >= 0)) fail('Quests.GrowthPerDone must be >= 0');
  for (const k of SPIRIT_QUEST_KINDS) {
    const q = p.Quests.Kinds.find((x) => x.Kind === k);
    if (!q) fail(`Quests.Kinds: missing ${k}`);
    else if (!(q.Target > 0 && q.Essence >= 0 && q.Xp >= 0)) fail(`Quests.${k}: Target must be > 0, rewards >= 0`);
  }
  for (const id of SPIRIT_UPGRADE_IDS) {
    const u = p.Upgrades.find((x) => x.Id === id);
    if (!u) fail(`Upgrades: missing ${id}`);
    else if (!((u.MaxLevel === undefined || u.MaxLevel > 0) && u.BaseCost > 0 && u.CostGrowth >= 1 && u.PerLevel > -1)) fail(`Upgrades.${id}: bad numbers`);
  }
  return p;
}

export const SPIRIT_PROGRESS: SpiritProgressTuning = validateSpiritProgress(raw as SpiritProgressTuning);
