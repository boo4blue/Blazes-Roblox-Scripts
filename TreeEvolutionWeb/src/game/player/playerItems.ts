// The player human's things (phase B): their inventory (items/inventory.ts) and the items lying in the world
// (items/worldItems.ts). Pick Up shows on the control HUD within PickUpReach of a dropped item and puts it in
// your hand. Drop (from an item's menu) lands DropDistance in front of the player.
import { itemDef, type ItemId, type ItemTuning } from '../../data/itemTypes';
import type { HumanCharacter } from '../human/humanState';
import { Inventory } from '../items/inventory';
import { WorldItems, type WorldItem } from '../items/worldItems';
import type { PossessAction } from '../possession';

export const PICK_UP = 'item:pickup';

export class PlayerItems {
  readonly inv: Inventory;
  readonly world = new WorldItems();

  constructor(
    private t: ItemTuning,
    private me: HumanCharacter,
  ) {
    this.inv = new Inventory(t);
  }

  /** The dropped item within reach (null = none). */
  nearby(): WorldItem | null {
    if (!this.me.present) return null;
    return this.world.nearest(this.me.x, this.me.z, this.t.PickUpReach);
  }

  /** The Pick Up button for the control HUD, when something is in reach. */
  actions(): PossessAction[] {
    const w = this.nearby();
    if (!w) return [];
    const d = itemDef(this.t, w.item);
    const full = !this.inv.freeSlot();
    return [{ id: PICK_UP, label: 'Pick Up', detail: full ? `${d.Name} · hands and bag are full` : `${d.Name} · into your hand`, icon: d.Icon, enabled: !full }];
  }

  /** '' on success or why not. */
  pickUp(): string {
    const w = this.nearby();
    if (!w) return `Nothing within ${this.t.PickUpReach} m`;
    if (!this.inv.freeSlot()) return 'Hands and bag are full';
    this.world.take(w.key);
    const where = this.inv.add(w.item)!;
    return `${itemDef(this.t, w.item).Name} → ${where.area === 'hand' ? `hand ${where.index + 1}` : 'bag'}`;
  }

  /** Puts an item on the ground in front of the player; false when there is no body. */
  dropToWorld(item: ItemId): boolean {
    if (!this.me.present) return false;
    const a = this.me.heading;
    this.world.drop(item, this.me.x + Math.cos(a) * this.t.DropDistance, this.me.z + Math.sin(a) * this.t.DropDistance);
    return true;
  }
}
