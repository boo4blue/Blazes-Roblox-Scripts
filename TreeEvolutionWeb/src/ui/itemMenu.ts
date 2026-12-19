// An item's pop-up menu (phase B): its name, what it does and its own buttons (game/items/itemActions.ts),
// shown just above the slot you tapped. Closes after a button, with ×, or when the item is gone.
import type { ItemDef } from '../data/itemTypes';
import type { ItemButton } from '../game/items/itemActions';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

const WIDTH = 520; // UI units
const GAP = 16;

export class ItemMenu {
  readonly element: HTMLElement;
  private icon: SVGSVGElement;
  private title: HTMLElement;
  private desc: HTMLElement;
  private buttons: HTMLElement;
  isOpen = false;

  constructor(parent: HTMLElement, private onButton: (id: ItemButton['id']) => void) {
    this.element = el('div', 'panel item-menu', parent);
    this.element.id = 'item-menu';
    this.element.style.width = `${WIDTH}px`;
    const head = el('div', 'im-head', this.element);
    this.icon = createIcon('None', 48);
    head.appendChild(this.icon);
    this.title = el('div', 'im-title', head);
    const close = el('button', 'round im-close', head, '×');
    onTap(close, () => this.close());
    this.desc = el('div', 'im-desc', this.element);
    this.buttons = el('div', 'im-buttons', this.element);
    this.close();
  }

  /** Opens above a slot (its rect in UI units). */
  open(def: ItemDef, list: ItemButton[], anchor: { x: number; y: number; w: number }, screenW: number): void {
    this.isOpen = true;
    setIcon(this.icon, def.Icon);
    setText(this.title, def.Name);
    setText(this.desc, def.Description);
    this.buttons.textContent = '';
    for (const b of list) {
      const btn = el('button', 'action im-btn', this.buttons);
      btn.dataset.itemAction = b.id;
      const texts = el('div', 'a-texts', btn);
      el('div', 'a-label', texts, b.label);
      el('div', 'a-detail', texts, b.detail);
      btn.classList.toggle('unavailable', !b.enabled);
      onTap(btn, () => {
        if (b.enabled) this.onButton(b.id);
      });
    }
    const left = Math.min(Math.max(anchor.x + anchor.w / 2 - WIDTH / 2, GAP), screenW - WIDTH - GAP);
    this.element.style.left = `${left}px`;
    this.element.style.top = `${anchor.y - GAP}px`;
    this.element.style.display = 'block';
  }

  close(): void {
    this.isOpen = false;
    this.element.style.display = 'none';
  }
}
