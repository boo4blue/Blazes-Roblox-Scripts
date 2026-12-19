// HUD Vision's side menu (phase B): sits beside the creature or villager it is about and follows it on screen.
// Header: name, a line under it, minimize (collapses to an arrow beside the target; tap the arrow to bring it
// back) and ×. Tabs (game/vision/visionTargets.ts): Info, Actions, the target's own tabs (Talk, later Shop /
// Trade), Skills, Quests. Buttons work live. Content is rebuilt only when it changes, so presses are not lost.
import type { VisionTuning } from '../data/itemTypes';
import type { VisionView } from '../game/vision/visionTargets';
import { el, onTap, setText } from './dom';

const ARROW = 84; // UI units

export interface VisionMenuHandlers {
  tab(id: string): void;
  button(id: string): void;
  minimize(): void;
  expand(): void;
  close(): void;
}

export class VisionMenu {
  readonly element: HTMLElement;
  readonly arrow: HTMLButtonElement;
  private title: HTMLElement;
  private sub: HTMLElement;
  private tabs: HTMLElement;
  private body: HTMLElement;
  private shown = '';
  private side: 'right' | 'left' = 'right';

  constructor(parent: HTMLElement, private v: VisionTuning, private h: VisionMenuHandlers) {
    this.element = el('div', 'panel vision-menu', parent);
    this.element.id = 'vision-menu';
    this.element.style.width = `${v.MenuWidth}px`;
    const head = el('div', 'vm-head', this.element);
    const names = el('div', 'vm-names', head);
    this.title = el('div', 'vm-title', names);
    this.sub = el('div', 'vm-sub', names);
    const min = el('button', 'round vm-min', head, '–');
    min.id = 'vision-min';
    onTap(min, () => this.h.minimize());
    const close = el('button', 'round vm-close', head, '×');
    close.id = 'vision-close';
    onTap(close, () => this.h.close());
    this.tabs = el('div', 'vm-tabs', this.element);
    this.body = el('div', 'vm-body', this.element);
    this.arrow = el('button', 'round vision-arrow', parent);
    this.arrow.id = 'vision-arrow';
    this.arrow.style.width = this.arrow.style.height = `${ARROW}px`;
    onTap(this.arrow, () => this.h.expand());
    this.hide();
  }

  get isOpen(): boolean {
    return this.element.style.display !== 'none' || this.arrow.style.display !== 'none';
  }

  hide(): void {
    this.element.style.display = 'none';
    this.arrow.style.display = 'none';
    this.shown = '';
  }

  /** Shows the menu (or its arrow) for a target whose anchor is at (ax, ay) in UI units. */
  show(view: VisionView, tab: string, minimized: boolean, ax: number, ay: number, screenW: number, screenH: number): void {
    const V = this.v;
    const W = V.MenuWidth;
    const rightRoom = screenW - V.EdgeMargin - (ax + V.MenuGap);
    this.side = rightRoom >= W || ax < screenW / 2 ? 'right' : 'left';
    if (minimized) {
      this.element.style.display = 'none';
      this.arrow.style.display = 'flex';
      this.arrow.textContent = this.side === 'right' ? '›' : '‹';
      const x = this.side === 'right' ? ax + V.MenuGap : ax - V.MenuGap - ARROW;
      this.arrow.style.left = `${clamp(x, V.EdgeMargin, screenW - V.EdgeMargin - ARROW)}px`;
      this.arrow.style.top = `${clamp(ay - ARROW / 2, V.EdgeMargin, screenH - V.BottomReserve - ARROW)}px`;
      return;
    }
    this.arrow.style.display = 'none';
    this.element.style.display = 'block';
    const current = view.tabs.find((t) => t.id === tab) ?? view.tabs[0];
    // the shape (tabs, rows, buttons): rebuilt only when it changes; texts update in place (presses survive)
    const shape = JSON.stringify([view.tabs.map((t) => t.id), current.id, current.rows?.length ?? 0, !!current.note, (current.buttons ?? []).map((b) => b.id)]);
    if (shape !== this.shown) {
      this.shown = shape;
      this.render(view, current.id);
    } else this.fill(view, current.id);
    const H = this.element.offsetHeight;
    const x = this.side === 'right' ? ax + V.MenuGap : ax - V.MenuGap - W;
    this.element.style.left = `${clamp(x, V.EdgeMargin, screenW - V.EdgeMargin - W)}px`;
    this.element.style.top = `${clamp(ay - H / 2, V.EdgeMargin, Math.max(V.EdgeMargin, screenH - V.BottomReserve - H))}px`;
  }

  /** Same shape as shown: only texts and enabled states change. */
  private fill(view: VisionView, tab: string): void {
    setText(this.title, view.title);
    setText(this.sub, view.subtitle);
    const current = view.tabs.find((t) => t.id === tab)!;
    const rows = this.body.querySelectorAll<HTMLElement>('.vm-row');
    (current.rows ?? []).forEach((r, i) => {
      setText(rows[i].firstElementChild as HTMLElement, r.label);
      setText(rows[i].lastElementChild as HTMLElement, r.value);
    });
    const note = this.body.querySelector<HTMLElement>('.vm-note');
    if (note && current.note) setText(note, current.note);
    const btns = this.body.querySelectorAll<HTMLElement>('.vm-btn');
    (current.buttons ?? []).forEach((b, i) => {
      setText(btns[i].querySelector<HTMLElement>('.a-label')!, b.label);
      setText(btns[i].querySelector<HTMLElement>('.a-detail')!, b.detail);
      btns[i].classList.toggle('unavailable', !b.enabled);
      this.enabled.set(b.id, b.enabled);
    });
  }

  private enabled = new Map<string, boolean>();

  private render(view: VisionView, tab: string): void {
    setText(this.title, view.title);
    setText(this.sub, view.subtitle);
    const current = view.tabs.find((t) => t.id === tab) ?? view.tabs[0];
    this.tabs.textContent = '';
    for (const t of view.tabs) {
      const b = el('button', 'vm-tab', this.tabs, t.label);
      b.dataset.tab = t.id;
      b.classList.toggle('on', t.id === current.id);
      onTap(b, () => this.h.tab(t.id));
    }
    this.body.textContent = '';
    for (const r of current.rows ?? []) {
      const row = el('div', 'vm-row', this.body);
      el('div', 'vm-label', row, r.label);
      el('div', 'vm-value', row, r.value);
    }
    if (current.note) el('div', 'vm-note', this.body, current.note);
    for (const b of current.buttons ?? []) {
      const btn = el('button', 'action vm-btn', this.body);
      btn.dataset.visionAction = b.id;
      const texts = el('div', 'a-texts', btn);
      el('div', 'a-label', texts, b.label);
      el('div', 'a-detail', texts, b.detail);
      btn.classList.toggle('unavailable', !b.enabled);
      this.enabled.set(b.id, b.enabled);
      onTap(btn, () => {
        if (this.enabled.get(b.id)) this.h.button(b.id);
      });
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
