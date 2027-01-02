// One item slot square (phase B), shared by the hand slots, the worn slot and the bag: the item's icon and
// name, or an empty frame. data-slot says which slot it is (ui/itemDrag.ts).
import type { IconName } from '../data/types';
import { el, setText } from './dom';
import { createIcon, setIcon } from './icons';
import { slotAttr, type SlotKey } from './itemDrag';

export interface ItemSlotView {
  root: HTMLElement;
  set(item: { name: string; icon: IconName } | null, selected: boolean): void;
}

export function itemSlot(parent: HTMLElement, slot: SlotKey, size: number, caption = ''): ItemSlotView {
  const root = el('div', 'item-slot', parent);
  root.dataset.slot = slotAttr(slot);
  root.style.width = root.style.height = `${size}px`;
  const icon = createIcon('None', Math.round(size * 0.42));
  root.appendChild(icon);
  const name = el('div', 'is-name', root);
  const cap = caption ? el('div', 'is-cap', root, caption) : null;
  return {
    root,
    set(item, selected) {
      root.classList.toggle('empty', !item);
      root.classList.toggle('on', selected);
      icon.style.visibility = item ? '' : 'hidden';
      if (item) setIcon(icon, item.icon);
      setText(name, item?.name ?? '');
      if (cap) cap.style.display = item ? 'none' : '';
    },
  };
}
