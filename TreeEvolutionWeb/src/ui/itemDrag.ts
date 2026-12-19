// Dragging items between the hand slots, the bag and the worn slot (phase B). Any element with
// data-slot="hand:2" / "bag:5" / "worn:0" is a slot. Press and move past DRAG_START_PX to drag (a ghost icon follows
// the finger); release over a slot to drop there. A press that does not move is a tap. The 3D canvas never sees
// these touches.
import type { IconName } from '../data/types';
import { createIcon, setIcon } from './icons';

export type SlotKey = { area: 'hand' | 'bag'; index: number } | 'worn';

export interface ItemDragHandlers {
  tap(slot: SlotKey, element: HTMLElement): void;
  drop(from: SlotKey, to: SlotKey): void;
  /** The icon of the item in a slot (null = empty: nothing to drag). */
  icon(slot: SlotKey): IconName | null;
}

const DRAG_START_PX = 12; // CSS px the finger moves before a press becomes a drag
const GHOST_PX = 64;

export function parseSlot(v: string | undefined): SlotKey | null {
  if (!v) return null;
  const [area, n] = v.split(':');
  if (area === 'worn') return 'worn';
  const index = Number(n);
  if ((area !== 'hand' && area !== 'bag') || !Number.isInteger(index)) return null;
  return { area, index };
}

export function slotAttr(s: SlotKey): string {
  return s === 'worn' ? 'worn:0' : `${s.area}:${s.index}`;
}

export class ItemDrag {
  private ghost: HTMLElement;
  private ghostIcon: SVGSVGElement;
  /** True while an item is being dragged (the HUD keeps slots visible). */
  dragging = false;

  constructor(private h: ItemDragHandlers) {
    this.ghost = document.createElement('div');
    this.ghost.className = 'item-ghost';
    this.ghostIcon = createIcon('None', 44);
    this.ghost.appendChild(this.ghostIcon);
    this.ghost.style.width = this.ghost.style.height = `${GHOST_PX}px`;
    document.body.appendChild(this.ghost);
  }

  /** Makes a slot element tappable and draggable. */
  bind(slotEl: HTMLElement): void {
    slotEl.classList.add('hit');
    let start: { x: number; y: number; id: number } | null = null;
    let from: SlotKey | null = null;
    const end = () => {
      start = null;
      from = null;
      this.dragging = false;
      this.ghost.style.display = 'none';
      slotEl.classList.remove('pressed');
    };
    slotEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      from = parseSlot(slotEl.dataset.slot);
      slotEl.classList.add('pressed');
      slotEl.setPointerCapture?.(e.pointerId);
    });
    slotEl.addEventListener('pointermove', (e) => {
      if (!start || !from || e.pointerId !== start.id) return;
      if (!this.dragging) {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_START_PX) return;
        const icon = this.h.icon(from);
        if (!icon) return;
        this.dragging = true;
        setIcon(this.ghostIcon, icon);
        this.ghost.style.display = 'flex';
      }
      this.ghost.style.left = `${e.clientX - GHOST_PX / 2}px`;
      this.ghost.style.top = `${e.clientY - GHOST_PX / 2}px`;
    });
    slotEl.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      if (!start || !from) return end();
      const f = from;
      if (this.dragging) {
        const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const to = parseSlot((under?.closest('[data-slot]') as HTMLElement | null)?.dataset.slot);
        end();
        if (to) this.h.drop(f, to);
        return;
      }
      end();
      this.h.tap(f, slotEl);
    });
    slotEl.addEventListener('pointercancel', end);
  }
}
