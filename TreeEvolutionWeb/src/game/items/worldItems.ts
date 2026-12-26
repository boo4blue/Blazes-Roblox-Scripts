// Items lying in the world (phase B): what the player human dropped. Walking within PickUpReach shows Pick Up
// (playerLink.ts); picking up puts it in your hand (inventory.ts). Pure rules; worldItemView.ts draws them.
import { ITEM_IDS, type ItemId } from '../../data/itemTypes';

export interface WorldItem {
  key: number; // unique while the game runs
  item: ItemId;
  x: number;
  z: number;
}

export interface WorldItemSave {
  item: ItemId;
  x: number;
  z: number;
}

export class WorldItems {
  readonly list: WorldItem[] = [];
  private next = 1;
  onChange: () => void = () => {};

  drop(item: ItemId, x: number, z: number): WorldItem {
    const w = { key: this.next++, item, x, z };
    this.list.push(w);
    this.onChange();
    return w;
  }

  /** The nearest item within `reach` m (null = none). */
  nearest(x: number, z: number, reach: number): WorldItem | null {
    let best: WorldItem | null = null;
    let bestD = reach;
    for (const w of this.list) {
      const d = Math.hypot(w.x - x, w.z - z);
      if (d <= bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  /** Removes an item from the world (picked up). */
  take(key: number): WorldItem | null {
    const i = this.list.findIndex((w) => w.key === key);
    if (i < 0) return null;
    const [w] = this.list.splice(i, 1);
    this.onChange();
    return w;
  }

  toSave(): WorldItemSave[] {
    return this.list.map((w) => ({ item: w.item, x: w.x, z: w.z }));
  }

  restore(s: WorldItemSave[] | undefined): void {
    this.list.length = 0;
    for (const w of s ?? []) {
      if (!(ITEM_IDS as readonly string[]).includes(w.item) || !Number.isFinite(w.x) || !Number.isFinite(w.z)) continue;
      this.list.push({ key: this.next++, item: w.item, x: w.x, z: w.z });
    }
    this.onChange();
  }
}
