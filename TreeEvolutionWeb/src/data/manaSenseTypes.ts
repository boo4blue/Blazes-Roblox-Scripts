// Mana Sense (user 2026-12-06: "a new buyable skill called mana sense that does the same thing as spirit eyes but
// ... shows the health and mana and stamina and power level and level of the monsters right in its sight ... and
// it only works for things its looking at or things near roots or branches ... cost 1 evolution point and completed
// a mana gain quest"). Numbers here; logic game/manaSense.ts; labels ui/manaSenseLabels.ts. Strength colours and
// the stronger / weaker thresholds are Spirit Eyes' (spiritEyesTuning.json), so both senses read the same.
import raw from './manaSenseTuning.json';

export interface ManaSenseTuning {
  /** The unlock quest: absorb Count Mana (any source). Shown in the Quests tab until done. */
  Quest: { Id: string; Title: string; Description: string; Count: number };
  /** Evolution to learn it once the quest is done. */
  EvolutionCost: number;
  /** m from the trunk it reads what the camera shows, at level 1; RangePerLevel m more per level above 1. */
  BaseRange: number;
  RangePerLevel: number;
  /** Range level n+1 costs UpgradeBaseCost × UpgradeCostGrowth^(n-1) Evolution (no highest level). */
  UpgradeBaseCost: number;
  UpgradeCostGrowth: number;
  /** m from any point of a root or branch: read even when off screen (the label is pinned to the screen edge). */
  LimbRadius: number;
  /** Nearest ones shown, at most. */
  MaxLabels: number;
  /** Seconds between rescans (labels follow every frame). */
  RefreshSeconds: number;
  /** UI units per character / label height (two lines), for skipping a label that would cover a nearer one. */
  LabelCharWidth: number;
  LabelHeight: number;
  /** UI units from the screen edge to a pinned label's centre; top / bottom kept clear (panels, buttons). */
  EdgeMargin: number;
  TopReserve: number;
  BottomReserve: number;
  /** Power = Health × max HP / (1 − defense) + Mana × max MP + Stamina × max ST + Level × level, rounded. */
  Power: { Health: number; Mana: number; Stamina: number; Level: number };
}

export function validateManaSense(t: ManaSenseTuning): ManaSenseTuning {
  const fail = (m: string): never => {
    throw new Error(`manaSenseTuning: ${m}`);
  };
  if (!t.Quest?.Id || !t.Quest.Title || !(t.Quest.Count > 0)) fail('Quest needs Id, Title and Count > 0');
  if (!(t.EvolutionCost >= 0)) fail('EvolutionCost must be >= 0');
  if (!(t.BaseRange > 0 && t.RangePerLevel >= 0)) fail('BaseRange must be > 0, RangePerLevel >= 0');
  if (!(t.UpgradeBaseCost >= 0 && t.UpgradeCostGrowth >= 1)) fail('UpgradeBaseCost >= 0, UpgradeCostGrowth >= 1');
  if (!(t.LimbRadius >= 0)) fail('LimbRadius must be >= 0');
  if (!(t.MaxLabels >= 1 && t.RefreshSeconds > 0)) fail('MaxLabels >= 1 and RefreshSeconds > 0');
  if (!(t.LabelCharWidth > 0 && t.LabelHeight > 0)) fail('LabelCharWidth and LabelHeight must be > 0');
  if (!(t.EdgeMargin >= 0 && t.TopReserve >= 0 && t.BottomReserve >= 0)) fail('edge numbers must be >= 0');
  for (const [k, v] of Object.entries(t.Power)) if (!(v >= 0)) fail(`Power.${k} must be >= 0`);
  return t;
}

export const MANA_SENSE: ManaSenseTuning = validateManaSense(raw as ManaSenseTuning);
