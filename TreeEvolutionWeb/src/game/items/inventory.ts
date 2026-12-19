// The player human's items (phase B): HandSlots hand slots at the bottom of the screen, a BagSlots bag and
// one worn slot (glasses). Only the selected hand slot is "in your hand". Picking something up puts it in your
// hand (the selected slot if empty, else the first free hand slot, else the bag). Moving onto a filled slot
// swaps the two. Putting on a wearable frees its slot; whatever was worn takes its place. Pure rules (no DOM).
import { ITEM_IDS, itemDef, type ItemId, type ItemTuning } from '../../data/itemTypes';

export type SlotArea = 'hand' | 'bag';
export interface SlotRef {
  area: SlotArea;
  index: number;
}

export interface InventorySave {
  hand: (ItemId | null)[];
  bag: (ItemId | null)[];
  worn: ItemId | null;
  selected: number;
}

const clean = (v: unknown): ItemId | null => (typeof v === 'string' && (ITEM_IDS as readonly string[]).includes(v) ? (v as ItemId) : null);

export class Inventory {
  hand: (ItemId | null)[];
  bag: (ItemId | null)[];
  worn: ItemId | null = null;
  selected = 0;
  onChange: () => void = () => {};

  constructor(private t: ItemTuning) {
    this.hand = new Array<ItemId | null>(t.HandSlots).fill(null);
    this.bag = new Array<ItemId | null>(t.BagSlots).fill(null);
  }

  /** A new human's things: StartItems in the bag. */
  fillStart(): void {
    this.t.StartItems.forEach((id, i) => (this.bag[i] = id));
    this.onChange();
  }

  private list(area: SlotArea): (ItemId | null)[] {
    return area === 'hand' ? this.hand : this.bag;
  }

  private valid(r: SlotRef): boolean {
    return Number.isInteger(r.index) && r.index >= 0 && r.index < this.list(r.area).length;
  }

  get(r: SlotRef): ItemId | null {
    return this.valid(r) ? this.list(r.area)[r.index] : null;
  }

  /** The item in your hand (the selected hand slot). */
  held(): ItemId | null {
    return this.hand[this.selected];
  }

  select(i: number): void {
    if (i < 0 || i >= this.hand.length || i === this.selected) return;
    this.selected = i;
    this.onChange();
  }

  /** Where a picked-up item goes (null = hands and bag are full). */
  freeSlot(): SlotRef | null {
    if (!this.hand[this.selected]) return { area: 'hand', index: this.selected };
    const h = this.hand.indexOf(null);
    if (h >= 0) return { area: 'hand', index: h };
    const b = this.bag.indexOf(null);
    return b >= 0 ? { area: 'bag', index: b } : null;
  }

  /** Picks something up: into your hand (selected if it was free). Returns where, or null when full. */
  add(id: ItemId): SlotRef | null {
    const r = this.freeSlot();
    if (!r) return null;
    this.list(r.area)[r.index] = id;
    if (r.area === 'hand') this.selected = r.index;
    this.onChange();
    return r;
  }

  /** Moves an item onto another slot (swaps when that slot is filled). False when nothing moved. */
  move(from: SlotRef, to: SlotRef): boolean {
    if (!this.valid(from) || !this.valid(to)) return false;
    if (from.area === to.area && from.index === to.index) return false;
    const a = this.list(from.area);
    const b = this.list(to.area);
    const item = a[from.index];
    if (!item) return false;
    a[from.index] = b[to.index];
    b[to.index] = item;
    if (to.area === 'hand') this.selected = to.index;
    this.onChange();
    return true;
  }

  /** Takes an item out (dropping it). */
  remove(r: SlotRef): ItemId | null {
    const item = this.get(r);
    if (!item) return null;
    this.list(r.area)[r.index] = null;
    this.onChange();
    return item;
  }

  /** Puts on the wearable in a slot; whatever was worn goes into that slot. '' or why not. */
  wear(r: SlotRef): string {
    const item = this.get(r);
    if (!item) return 'Nothing there';
    if (!itemDef(this.t, item).Wearable) return `${itemDef(this.t, item).Name} can't be worn`;
    this.list(r.area)[r.index] = this.worn;
    this.worn = item;
    this.onChange();
    return '';
  }

  /** Takes off what is worn, into your hand or the bag. '' or why not. */
  takeOff(): string {
    if (!this.worn) return 'Nothing worn';
    const r = this.freeSlot();
    if (!r) return 'Hands and bag are full';
    const item = this.worn;
    this.worn = null;
    this.list(r.area)[r.index] = item;
    if (r.area === 'hand') this.selected = r.index;
    this.onChange();
    return '';
  }

  /** Takes off what is worn into a chosen slot (dragged there): empty slot, or swap with a wearable. */
  takeOffTo(r: SlotRef): string {
    if (!this.worn) return 'Nothing worn';
    if (!this.valid(r)) return 'No such slot';
    const there = this.get(r);
    if (there && !itemDef(this.t, there).Wearable) return 'That slot is full';
    this.list(r.area)[r.index] = this.worn;
    this.worn = there;
    if (r.area === 'hand') this.selected = r.index;
    this.onChange();
    return '';
  }

  /** Takes off what is worn and returns it (dropping it on the ground). */
  removeWorn(): ItemId | null {
    const item = this.worn;
    if (!item) return null;
    this.worn = null;
    this.onChange();
    return item;
  }

  wearing(id: ItemId): boolean {
    return this.worn === id;
  }

  count(): number {
    return [...this.hand, ...this.bag, this.worn].filter((x) => !!x).length;
  }

  toSave(): InventorySave {
    return { hand: [...this.hand], bag: [...this.bag], worn: this.worn, selected: this.selected };
  }

  /** Restores a save; a missing save means a new human (StartItems). Unknown items are dropped. */
  restore(s: InventorySave | undefined): void {
    this.hand.fill(null);
    this.bag.fill(null);
    this.worn = null;
    this.selected = 0;
    if (!s) {
      this.fillStart();
      return;
    }
    this.hand.forEach((_, i) => (this.hand[i] = clean(s.hand?.[i])));
    this.bag.forEach((_, i) => (this.bag[i] = clean(s.bag?.[i])));
    this.worn = clean(s.worn);
    const sel = Number(s.selected);
    this.selected = Number.isInteger(sel) && sel >= 0 && sel < this.hand.length ? sel : 0;
    this.onChange();
  }
}
