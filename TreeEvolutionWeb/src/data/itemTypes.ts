// Human items (web only, phase B): typed and validated itemTuning.json.
import raw from './itemTuning.json';
import type { IconName } from './types';

export type ItemId = 'hud_vision';
export const ITEM_IDS: readonly ItemId[] = ['hud_vision'];

export interface ItemDef {
  Id: ItemId;
  Name: string;
  Description: string;
  Icon: IconName;
  Wearable: boolean; // can be put on (goes to the worn slot)
}

export interface VisionTuning {
  LookSeconds: number; // keep a target in the middle of the screen this long to open its menu
  MaxDistance: number; // m from the player: farther targets are not picked and an open menu closes
  LookRadius: number; // fraction of the screen height around the centre that counts as "looking at"
  MenuGap: number; // UI units between the target and its menu
  MenuWidth: number; // UI units
  EdgeMargin: number; // UI units kept clear at the screen edges
  BottomReserve: number; // UI units at the bottom the menu stays above (hand bar + action buttons)
  RefreshSeconds: number; // real seconds between live menu refreshes
}

export interface ItemVisualTuning {
  GroundLift: number; // m above the ground a dropped item floats
  SpinPerSecond: number; // radians
  BobHeight: number; // m
  BobPerSecond: number; // radians
  GlowColor: string;
}

export interface ItemTuning {
  HandSlots: number;
  BagSlots: number;
  StartItems: ItemId[]; // put in the bag of a new human
  PickUpReach: number; // m: Pick Up shows within this of a dropped item
  DropDistance: number; // m in front of the player a dropped item lands
  Items: ItemDef[];
  Vision: VisionTuning;
  Visual: ItemVisualTuning;
}

export function validateItemTuning(t: ItemTuning): ItemTuning {
  const fail = (m: string): never => {
    throw new Error(`itemTuning.json: ${m}`);
  };
  const int = (v: number, k: string) => {
    if (!(Number.isInteger(v) && v > 0)) fail(`${k} must be a whole number > 0`);
  };
  int(t.HandSlots, 'HandSlots');
  int(t.BagSlots, 'BagSlots');
  for (const id of ITEM_IDS) if (!t.Items?.find((d) => d.Id === id)) fail(`Items: ${id} is missing`);
  for (const d of t.Items) {
    if (!ITEM_IDS.includes(d.Id)) fail(`Items: unknown id ${d.Id}`);
    if (!d.Name) fail(`Items.${d.Id}.Name missing`);
  }
  for (const id of t.StartItems ?? []) if (!ITEM_IDS.includes(id)) fail(`StartItems: unknown id ${id}`);
  if ((t.StartItems?.length ?? 0) > t.BagSlots) fail('StartItems do not fit in the bag');
  if (!(t.PickUpReach > 0)) fail('PickUpReach must be > 0');
  if (!(t.DropDistance >= 0)) fail('DropDistance must be >= 0');
  const V = t.Vision;
  for (const k of ['LookSeconds', 'MaxDistance', 'LookRadius', 'MenuWidth', 'RefreshSeconds'] as const) if (!(V?.[k] > 0)) fail(`Vision.${k} must be > 0`);
  if (!(V.MenuGap >= 0 && V.EdgeMargin >= 0 && V.BottomReserve >= 0)) fail('Vision.MenuGap / EdgeMargin / BottomReserve must be >= 0');
  if (!(t.Visual?.SpinPerSecond >= 0 && t.Visual.BobHeight >= 0 && t.Visual.GroundLift >= 0)) fail('Visual numbers must be >= 0');
  return t;
}

export const ITEMS: ItemTuning = validateItemTuning(raw as ItemTuning);

export function itemDef(t: ItemTuning, id: ItemId): ItemDef {
  return t.Items.find((d) => d.Id === id)!;
}
