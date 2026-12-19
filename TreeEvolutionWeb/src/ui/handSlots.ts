// The hand bar at the bottom centre while you play as a human (phase B): the worn slot, the hand slots
// (the selected one is in your hand) and the Bag button with its count. Tap a slot to select it; tap the
// selected slot (or the worn slot) for the item's menu; drag between slots (ui/itemDrag.ts).
import { ITEMS, itemDef, type ItemTuning } from '../data/itemTypes';
import type { Inventory } from '../game/items/inventory';
import { el, onTap, setText } from './dom';
import type { ItemDrag } from './itemDrag';
import { itemSlot, type ItemSlotView } from './itemSlot';

export const HAND_SLOT = 120; // UI units
const GAP = 14;

export interface HandSlotsHandlers {
  bag(): void;
}

export class HandSlots {
  readonly element: HTMLElement;
  private worn: ItemSlotView;
  private hands: ItemSlotView[] = [];
  private bagButton: HTMLButtonElement;
  private bagCount: HTMLElement;

  constructor(parent: HTMLElement, private inv: Inventory, drag: ItemDrag, h: HandSlotsHandlers, private t: ItemTuning = ITEMS) {
    this.element = el('div', 'hand-bar', parent);
    this.element.id = 'hand-bar';
    this.worn = itemSlot(this.element, 'worn', HAND_SLOT, 'Worn');
    this.worn.root.classList.add('worn');
    drag.bind(this.worn.root);
    el('div', 'hb-sep', this.element);
    for (let i = 0; i < t.HandSlots; i++) {
      const s = itemSlot(this.element, { area: 'hand', index: i }, HAND_SLOT, `${i + 1}`);
      drag.bind(s.root);
      this.hands.push(s);
    }
    this.bagButton = el('button', 'item-slot bag-btn', this.element);
    this.bagButton.id = 'bag-open';
    this.bagButton.style.width = this.bagButton.style.height = `${HAND_SLOT}px`;
    el('div', 'is-name', this.bagButton, 'Bag');
    this.bagCount = el('div', 'is-cap', this.bagButton);
    onTap(this.bagButton, () => h.bag());
    this.refresh();
  }

  /** Width of the whole bar in UI units. */
  get width(): number {
    const n = this.t.HandSlots + 2;
    return n * HAND_SLOT + (n - 1) * GAP + GAP;
  }

  place(centreX: number, bottom: number): void {
    this.element.style.left = `${centreX - this.width / 2}px`;
    this.element.style.top = `${bottom - HAND_SLOT}px`;
  }

  show(on: boolean): void {
    this.element.style.display = on ? 'flex' : 'none';
  }

  refresh(): void {
    const v = (id: ReturnType<Inventory['get']>) => (id ? { name: itemDef(this.t, id).Name, icon: itemDef(this.t, id).Icon } : null);
    this.worn.set(v(this.inv.worn), false);
    this.hands.forEach((s, i) => s.set(v(this.inv.hand[i]), i === this.inv.selected));
    const used = this.inv.bag.filter((x) => !!x).length;
    setText(this.bagCount, `${used} / ${this.inv.bag.length}`);
  }
}
