// Spirit Eyes (user 2026-12-06: "give the spirit a skill called spirit eyes it can see resources and monsters
// tamed or wild ... far stronger red, around same level yellow, weaker green") and the tree waypoint shown while
// steering her. Numbers live in spiritEyesTuning.json; the logic is game/spiritEyes.ts, the labels
// ui/spiritEyesLabels.ts, the waypoint ui/treeWaypoint.ts. Unlocked and ranged by the 'eyes' upgrade
// (spiritProgressTuning.json Upgrades).
import raw from './spiritEyesTuning.json';

export interface SpiritEyesTuning {
  /** m she sees at upgrade level 1. */
  BaseRange: number;
  /** m more per level above 1. */
  RangePerLevel: number;
  /** A monster at least this many levels above her is red. */
  StrongerBy: number;
  /** A monster at least this many levels below her is green; between the two it is yellow. */
  WeakerBy: number;
  /** Nearest ones shown, at most. */
  MaxCreatureLabels: number;
  MaxResourceLabels: number;
  /** UI units per character / label height, for skipping a label that would cover a nearer one. */
  LabelCharWidth: number;
  LabelHeight: number;
  /** Seconds between rescans of what is in range (labels follow every frame). */
  RefreshSeconds: number;
  Colors: { Stronger: string; Even: string; Weaker: string; Resource: string };
  Waypoint: {
    /** UI units from the screen edge to the arrow's centre (half its text "Tree · 1234 m" fits). */
    EdgeMargin: number;
    /** m above the trunk's foot the on-screen marker sits. */
    MarkerHeight: number;
    Color: string;
    /** UI units kept clear at the bottom (the action buttons) and top (status panels) for the edge arrow. */
    BottomReserve: number;
    TopReserve: number;
  };
}

export function validateSpiritEyes(t: SpiritEyesTuning): SpiritEyesTuning {
  const fail = (m: string): never => {
    throw new Error(`spiritEyesTuning: ${m}`);
  };
  if (!(t.BaseRange > 0 && t.RangePerLevel >= 0)) fail('BaseRange must be > 0, RangePerLevel >= 0');
  if (!(t.StrongerBy > 0 && t.WeakerBy > 0)) fail('StrongerBy and WeakerBy must be > 0');
  if (!(t.MaxCreatureLabels >= 1 && t.MaxResourceLabels >= 0)) fail('label limits out of range');
  if (!(t.RefreshSeconds > 0)) fail('RefreshSeconds must be > 0');
  for (const c of [...Object.values(t.Colors), t.Waypoint.Color]) if (!/^#[0-9a-fA-F]{6}$/.test(c)) fail(`colour ${c} must be #rrggbb`);
  if (!(t.Waypoint.EdgeMargin >= 0 && t.Waypoint.MarkerHeight >= 0 && t.Waypoint.BottomReserve >= 0 && t.Waypoint.TopReserve >= 0)) fail('Waypoint numbers must be >= 0');
  if (!(t.LabelCharWidth > 0 && t.LabelHeight > 0)) fail('LabelCharWidth and LabelHeight must be > 0');
  return t;
}

export const SPIRIT_EYES: SpiritEyesTuning = validateSpiritEyes(raw as SpiritEyesTuning);
