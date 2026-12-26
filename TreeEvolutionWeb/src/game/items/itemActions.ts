// Each item's own buttons (phase B), shown in its pop-up menu (ui/itemMenu.ts) when you tap it in a hand slot,
// the bag or the worn slot. Wearables: Put On / Take Off. Everything: Drop (lands in front of you; Pick Up gets it
// back). Pure rules: the host drops into the world and says where the player stands.
import { itemDef, type ItemId, type ItemTuning } from '../../data/itemTypes';
import type { Inventory, SlotRef } from './inventory';

export type ItemPlace = SlotRef | 'worn';

export interface ItemButton {
  id: 'wear' | 'takeoff' | 'drop';
  label: string;
  detail: string;
  enabled: boolean;
}

export interface ItemActionHost {
  /** Puts the item on the ground in front of the player; false when there is no body. */
  dropToWorld(item: ItemId): boolean;
}

export function itemAt(inv: Inventory, place: ItemPlace): ItemId | null {
  return place === 'worn' ? inv.worn : inv.get(place);
}

export function itemButtons(t: ItemTuning, inv: Inventory, place: ItemPlace): ItemButton[] {
  const item = itemAt(inv, place);
  if (!item) return [];
  const d = itemDef(t, item);
  const out: ItemButton[] = [];
  if (place === 'worn') {
    const full = !inv.freeSlot();
    out.push({ id: 'takeoff', label: 'Take Off', detail: full ? 'Hands and bag are full' : 'Into your hand', enabled: !full });
  } else if (d.Wearable) out.push({ id: 'wear', label: 'Put On', detail: inv.worn ? `Swaps with ${itemDef(t, inv.worn).Name}` : 'Wear it', enabled: true });
  out.push({ id: 'drop', label: 'Drop', detail: 'On the ground in front of you', enabled: true });
  return out;
}

/** Runs a button; '' on success or why not. */
export function useItemButton(t: ItemTuning, inv: Inventory, place: ItemPlace, id: ItemButton['id'], host: ItemActionHost): string {
  const item = itemAt(inv, place);
  if (!item) return 'Nothing there';
  const name = itemDef(t, item).Name;
  if (id === 'wear') {
    if (place === 'worn') return 'Already worn';
    const why = inv.wear(place);
    return why || `Wearing ${name}`;
  }
  if (id === 'takeoff') {
    if (place !== 'worn') return 'Not worn';
    return inv.takeOff() || `Took off ${name}`;
  }
  // drop
  const taken = place === 'worn' ? inv.removeWorn() : inv.remove(place);
  if (!taken) return 'Nothing there';
  if (!host.dropToWorld(taken)) {
    if (place === 'worn') inv.worn = taken;
    else (place.area === 'hand' ? inv.hand : inv.bag)[place.index] = taken; // back where it was
    inv.onChange();
    return 'No body to drop it from';
  }
  return `Dropped ${name}`;
}
