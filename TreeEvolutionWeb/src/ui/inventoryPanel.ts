// The bag (phase B): BagSlots slots in a grid above the hand bar, with the count. Drag items between the bag,
// the hand slots and the worn slot; tap an item for its menu (ui/itemMenu.ts). Not modal: the game keeps running.
import { ITEMS, itemDef, type ItemTuning } from '../data/itemTypes';
import type { Inventory } from '../game/items/inventory';
import { el, onTap, setText } from './dom';
import type { ItemDrag } from './itemDrag';
import { itemSlot, type ItemSlotView } from './itemSlot';

const SLOT = 112; // UI units
const COLUMNS = 5;
const GAP = 12;
const PAD = 22;

export class InventoryPanel {
  readonly element: HTMLElement;
  private count: HTMLElement;
  private slots: ItemSlotView[] = [];
  isOpen = false;

  constructor(parent: HTMLElement, private inv: Inventory, drag: ItemDrag, private t: ItemTuning = ITEMS) {
    this.element = el('div', 'panel bag-panel', parent);
    this.element.id = 'bag';
    const head = el('div', 'bag-head', this.element);
    el('div', 'bag-title', head, 'Bag');
    this.count = el('div', 'bag-count', head);
    const close = el('button', 'round bag-close', head, '×');
    onTap(close, () => this.close());
    el('div', 'bag-hint', this.element, 'Drag items to your hand slots · tap an item for its menu');
    const grid = el('div', 'bag-grid', this.element);
    grid.style.gridTemplateColumns = `repeat(${COLUMNS}, ${SLOT}px)`;
    grid.style.gap = `${GAP}px`;
    for (let i = 0; i < t.BagSlots; i++) {
      const s = itemSlot(grid, { area: 'bag', index: i }, SLOT);
      drag.bind(s.root);
      this.slots.push(s);
    }
    this.element.style.padding = `${PAD}px`;
    this.close();
  }

  get width(): number {
    return COLUMNS * SLOT + (COLUMNS - 1) * GAP + PAD * 2;
  }

  /** Centred above the hand bar. */
  place(centreX: number, bottomY: number): void {
    this.element.style.left = `${centreX - this.width / 2}px`;
    this.element.style.top = '';
    this.element.style.bottom = '';
    this.element.style.transform = 'translateY(-100%)';
    this.element.style.top = `${bottomY}px`;
  }

  open(): void {
    this.isOpen = true;
    this.element.style.display = 'block';
    this.element.parentElement?.classList.add('bag-open');
    this.refresh();
  }

  close(): void {
    this.isOpen = false;
    this.element.style.display = 'none';
    this.element.parentElement?.classList.remove('bag-open');
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  refresh(): void {
    if (!this.isOpen) return;
    this.slots.forEach((s, i) => {
      const id = this.inv.bag[i];
      s.set(id ? { name: itemDef(this.t, id).Name, icon: itemDef(this.t, id).Icon } : null, false);
    });
    setText(this.count, `${this.inv.bag.filter((x) => !!x).length} / ${this.inv.bag.length}`);
  }
}
