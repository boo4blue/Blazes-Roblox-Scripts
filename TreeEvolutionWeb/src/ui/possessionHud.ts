// Step 6b: HUD while possessing a creature or sharing its sight: a status panel (who, Mana and its drain
// per second, distance from the trunk, health / low-Mana warnings), the label of the nearest thing in
// view, Return and the Eye / Behind toggle, and (Possession only) the joystick and the Eat / Drink /
// Attack buttons.
import { HudMetrics } from '../core/hudLayout';
import type { PossessAction } from '../game/possession';
import type { ViewMode } from '../game/possessionCamera';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';
import { Joystick } from './joystick';

export interface PossessionHudHandlers {
  joystick(x: number, y: number): void;
  exit(): void;
  toggleView(): void;
  action(id: string): void;
  /** The status panel was tapped (while steering the Spirit Servant: her menu). */
  statusTap?(): void;
}

const JOY_BASE = 330; // UI units
const JOY_KNOB = 136;
const PILL_W = 220;
const ACTION_W = 340;
const ACTION_H = 128;

interface Cell {
  root: HTMLButtonElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  id: string;
}

export class PossessionHud {
  readonly element: HTMLElement;
  private status: HTMLElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private warn: HTMLElement;
  private seen: HTMLElement;
  private top: HTMLElement;
  private viewButton: HTMLButtonElement;
  private joystick: Joystick;
  private actions: HTMLElement;
  private cells: Cell[] = [];
  visible = false;

  constructor(parent: HTMLElement, radiusUnits: number, private h: PossessionHudHandlers) {
    this.element = el('div', '', parent);
    this.element.id = 'possess';
    this.status = el('div', 'panel', this.element);
    this.status.id = 'pos-status';
    this.title = el('div', 'ctl-title pos-title', this.status);
    this.line = el('div', 'pos-line', this.status);
    this.warn = el('div', 'pos-warn', this.status);
    onTap(this.status, () => {
      if (this.status.classList.contains('sm-open')) this.h.statusTap?.();
    });
    this.seen = el('div', 'panel', this.element);
    this.seen.id = 'pos-seen';

    this.top = el('div', 'ctl-top', this.element);
    this.viewButton = el('button', 'round ctl-btn ctl-pill', this.top, 'Eyes');
    this.viewButton.id = 'pos-view';
    this.viewButton.setAttribute('aria-label', 'Switch between behind and eye view');
    onTap(this.viewButton, () => this.h.toggleView());
    const exit = el('button', 'round ctl-btn ctl-pill', this.top);
    exit.id = 'pos-return';
    exit.setAttribute('aria-label', 'Return to the tree');
    exit.appendChild(createIcon('Close', 40));
    el('span', '', exit, 'Return');
    onTap(exit, () => this.h.exit());
    for (const b of [this.viewButton, exit]) {
      b.style.width = `${PILL_W}px`;
      b.style.height = `${HudMetrics.topButtonSize}px`;
    }

    this.joystick = new Joystick(this.element, JOY_BASE, JOY_KNOB, radiusUnits, 'MOVE', (x, y) => this.h.joystick(x, y));
    this.joystick.element.id = 'pos-joystick';
    this.actions = el('div', 'ctl-actions', this.element);
    this.actions.id = 'pos-actions';
  }

  show(on: boolean, canMove: boolean): void {
    this.visible = on;
    this.element.classList.toggle('open', on);
    this.joystick.element.style.display = canMove ? '' : 'none';
    this.actions.style.display = canMove ? '' : 'none';
    if (!on) this.joystick.release();
  }

  releaseAll(): void {
    this.joystick.release();
  }

  layout(scale: number, safe: { x: number; y: number; w: number; h: number }, resourceRight: number): void {
    this.joystick.scale = scale;
    const m = HudMetrics.margin;
    const top = safe.y + m;
    const right = safe.x + safe.w - m;
    const bottom = safe.y + safe.h - m;
    const topW = PILL_W * 2 + HudMetrics.gap;
    this.top.style.left = `${right - topW}px`;
    this.top.style.top = `${top}px`;
    const statusLeft = resourceRight + HudMetrics.gap;
    this.status.style.left = `${statusLeft}px`;
    this.status.style.top = `${top + HudMetrics.topButtonSize + HudMetrics.gap}px`;
    this.status.style.maxWidth = `${Math.max(right - statusLeft, 300)}px`;
    this.seen.style.left = `${safe.x + safe.w / 2}px`;
    this.seen.style.top = `${top + HudMetrics.topButtonSize * 2 + HudMetrics.gap * 4}px`;
    const joy = this.joystick.element;
    joy.style.left = `${safe.x + m + 20}px`;
    joy.style.top = `${bottom - JOY_BASE - 10}px`;
    const actionsLeft = safe.x + m + JOY_BASE + 60;
    this.actions.style.left = `${actionsLeft}px`;
    this.actions.style.width = `${Math.max(right - actionsLeft, ACTION_W)}px`;
    this.actionsBottom = bottom;
    this.actions.style.top = `${bottom - ACTION_H - this.lift}px`;
    this.actions.style.height = `${ACTION_H}px`;
  }

  private lift = 0;
  private actionsBottom = 0;
  /** Raises the action buttons (UI units), e.g. above the human's hand bar. */
  setActionLift(units: number): void {
    this.lift = units;
    this.actions.style.top = `${this.actionsBottom - ACTION_H - this.lift}px`;
  }

  /** The status panel opens the spirit's menu (tappable, with a hint line). */
  setStatusTap(on: boolean): void {
    this.status.classList.toggle('hit', on);
    this.status.classList.toggle('sm-open', on);
  }

  setStatus(title: string, line: string, warn: string, seen: string, view: ViewMode): void {
    setText(this.title, title);
    setText(this.line, line);
    setText(this.warn, warn);
    setText(this.seen, seen ? `Sees: ${seen}` : '');
    this.seen.style.display = seen ? '' : 'none';
    setText(this.viewButton, view === 'eye' ? 'Behind' : 'Eyes');
  }

  setActions(list: PossessAction[]): void {
    while (this.cells.length < list.length) {
      const root = el('button', 'action ctl-action', this.actions);
      root.style.width = `${ACTION_W}px`;
      root.style.height = `${ACTION_H}px`;
      const icon = createIcon('None', 44);
      root.appendChild(icon);
      const texts = el('div', 'a-texts', root);
      const label = el('div', 'a-label', texts);
      const detail = el('div', 'a-detail', texts);
      const cell: Cell = { root, icon, label, detail, id: '' };
      onTap(root, () => this.h.action(cell.id));
      this.cells.push(cell);
    }
    this.cells.forEach((c, i) => {
      const a = list[i];
      c.root.style.display = a ? '' : 'none';
      if (!a) return;
      c.id = a.id;
      c.root.dataset.action = a.id;
      setIcon(c.icon, a.icon);
      setText(c.label, a.label);
      setText(c.detail, a.detail);
      c.root.classList.toggle('unavailable', !a.enabled);
    });
  }
}
