// HUD while controlling a root or branch. Only what matters here is shown: a status line (name,
// length / max, energy per metre, activity and why growth stopped), the left joystick, hold
// buttons to climb (▲) and dig (▼), Split and Stop, previous / next limb, the network overview,
// Exit, and a row of action buttons for whatever is in reach of the tip. Also the dark "dive"
// overlay used by camera glides through the surface.
import { HudMetrics } from '../core/hudLayout';
import type { IconName } from '../data/types';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

export interface ControlAction {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

export interface ControlHudHandlers {
  joystick(x: number, y: number): void;
  vertical(up: boolean, down: boolean): void;
  split(): void;
  stop(): void;
  exit(): void;
  network(): void;
  cycle(step: number): void;
  action(id: string): void;
}

const JOY_BASE = 330; // UI units
const JOY_KNOB = 136;
const SIDE_BUTTON = 128;
const ACTION_W = 340;
const ACTION_H = 128;
const MAX_ACTIONS = 8;

interface Cell {
  root: HTMLButtonElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  id: string;
}

export class ControlHud {
  readonly element: HTMLElement;
  readonly fadeOverlay: HTMLElement;
  private status: HTMLElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private warn: HTMLElement;
  private joyBase: HTMLElement;
  private knob: HTMLElement;
  private actions: HTMLElement;
  private cells: Cell[] = [];
  private right: HTMLElement;
  private topRight: HTMLElement;
  private splitButton: HTMLButtonElement;
  private upButton: HTMLButtonElement;
  private downButton: HTMLButtonElement;
  private joyPointer: number | null = null;
  private upHeld = false;
  private downHeld = false;
  private scale = 1;
  visible = false;

  constructor(parent: HTMLElement, fadeParent: HTMLElement, private radiusUnits: number, private h: ControlHudHandlers) {
    this.element = el('div', '', parent);
    this.element.id = 'control';
    this.fadeOverlay = el('div');
    fadeParent.insertBefore(this.fadeOverlay, fadeParent.firstChild); // darkens the scene, not the HUD
    this.fadeOverlay.id = 'dive-fade';

    this.status = el('div', 'panel', this.element);
    this.status.id = 'ctl-status';
    this.title = el('div', 'ctl-title', this.status);
    this.line = el('div', 'ctl-line', this.status);
    this.warn = el('div', 'ctl-warn', this.status);

    // Top right: previous / next limb, network, exit.
    this.topRight = el('div', 'ctl-top', this.element);
    const textButton = (parentEl: HTMLElement, text: string, label: string, handler: () => void, cls = '') => {
      const b = el('button', `round ctl-btn ${cls}`, parentEl, text);
      b.style.width = b.style.height = `${HudMetrics.topButtonSize}px`;
      b.setAttribute('aria-label', label);
      onTap(b, handler);
      return b;
    };
    textButton(this.topRight, '‹', 'Previous', () => this.h.cycle(-1));
    textButton(this.topRight, '›', 'Next', () => this.h.cycle(1));
    const net = el('button', 'round ctl-btn', this.topRight);
    net.id = 'ctl-network';
    net.style.width = net.style.height = `${HudMetrics.topButtonSize}px`;
    net.setAttribute('aria-label', 'Roots and branches');
    net.appendChild(createIcon('ConnectRoot', 56));
    onTap(net, () => this.h.network());
    const exit = el('button', 'round ctl-btn', this.topRight);
    exit.id = 'ctl-exit';
    exit.style.width = exit.style.height = `${HudMetrics.topButtonSize}px`;
    exit.setAttribute('aria-label', 'Exit control');
    exit.appendChild(createIcon('Close', 48));
    onTap(exit, () => this.h.exit());

    // Joystick.
    this.joyBase = el('div', 'hit', this.element);
    this.joyBase.id = 'joystick';
    this.joyBase.style.width = this.joyBase.style.height = `${JOY_BASE}px`;
    this.knob = el('div', '', this.joyBase);
    this.knob.id = 'joy-knob';
    this.knob.style.width = this.knob.style.height = `${JOY_KNOB}px`;
    el('div', 'joy-hint joy-up', this.joyBase, 'GROW');
    el('div', 'joy-hint joy-down', this.joyBase, 'PULL BACK');
    this.joyBase.addEventListener('pointerdown', this.joyDown);
    this.joyBase.addEventListener('pointermove', this.joyMove);
    this.joyBase.addEventListener('pointerup', this.joyUp);
    this.joyBase.addEventListener('pointercancel', this.joyUp);

    // Right column: Stop, Split, climb, dig.
    this.right = el('div', 'ctl-right', this.element);
    const stop = textButton(this.right, 'Stop', 'Stop', () => this.h.stop(), 'ctl-pill');
    stop.id = 'ctl-stop';
    this.splitButton = textButton(this.right, 'Split', 'Split the tip', () => this.h.split(), 'ctl-pill');
    this.splitButton.id = 'ctl-split';
    this.upButton = this.holdButton('▲', 'Climb', (v) => (this.upHeld = v));
    this.upButton.id = 'ctl-up';
    this.downButton = this.holdButton('▼', 'Dig', (v) => (this.downHeld = v));
    this.downButton.id = 'ctl-down';
    for (const b of [stop, this.splitButton, this.upButton, this.downButton]) b.style.width = b.style.height = `${SIDE_BUTTON}px`;

    this.actions = el('div', 'ctl-actions', this.element);
  }

  private holdButton(text: string, label: string, set: (v: boolean) => void): HTMLButtonElement {
    const b = el('button', 'round ctl-btn hit', this.right, text);
    b.setAttribute('aria-label', label);
    const on = (e: PointerEvent) => {
      e.stopPropagation();
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        /* gone */
      }
      b.classList.add('pressed');
      set(true);
      this.h.vertical(this.upHeld, this.downHeld);
    };
    const off = (e: PointerEvent) => {
      e.stopPropagation();
      b.classList.remove('pressed');
      set(false);
      this.h.vertical(this.upHeld, this.downHeld);
    };
    b.addEventListener('pointerdown', on);
    b.addEventListener('pointerup', off);
    b.addEventListener('pointercancel', off);
    return b;
  }

  private joyVector(e: PointerEvent): [number, number] {
    const r = this.joyBase.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const radiusPx = this.radiusUnits * this.scale;
    let x = (e.clientX - cx) / radiusPx;
    let y = (e.clientY - cy) / radiusPx;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return [x, y];
  }

  private setKnob(x: number, y: number): void {
    this.knob.style.transform = `translate(calc(-50% + ${x * this.radiusUnits}px), calc(-50% + ${y * this.radiusUnits}px))`;
  }

  private joyDown = (e: PointerEvent) => {
    e.stopPropagation();
    if (this.joyPointer !== null) return;
    this.joyPointer = e.pointerId;
    try {
      this.joyBase.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
    this.joyMove(e);
  };

  private joyMove = (e: PointerEvent) => {
    if (e.pointerId !== this.joyPointer) return;
    e.stopPropagation();
    const [x, y] = this.joyVector(e);
    this.setKnob(x, y);
    this.h.joystick(x, y);
  };

  private joyUp = (e: PointerEvent) => {
    if (e.pointerId !== this.joyPointer) return;
    e.stopPropagation();
    this.joyPointer = null;
    this.setKnob(0, 0);
    this.h.joystick(0, 0);
  };

  /** Releases every held control (mode change, tab hidden). */
  releaseAll(): void {
    this.joyPointer = null;
    this.setKnob(0, 0);
    this.upHeld = this.downHeld = false;
    this.upButton.classList.remove('pressed');
    this.downButton.classList.remove('pressed');
    this.h.joystick(0, 0);
    this.h.vertical(false, false);
  }

  show(on: boolean): void {
    this.visible = on;
    this.element.classList.toggle('open', on);
    if (!on) this.releaseAll();
  }

  /** Layout in HUD units (call on resize). */
  layout(widthUnits: number, heightUnits: number, scale: number, safe: { x: number; y: number; w: number; h: number }, resourceRight: number): void {
    this.scale = scale;
    const m = HudMetrics.margin;
    const top = safe.y + m;
    const right = safe.x + safe.w - m;
    const bottom = safe.y + safe.h - m;
    const topW = HudMetrics.topButtonSize * 4 + HudMetrics.gap * 3;
    this.topRight.style.left = `${right - topW}px`;
    this.topRight.style.top = `${top}px`;
    const statusLeft = resourceRight + HudMetrics.gap;
    this.status.style.left = `${statusLeft}px`;
    this.status.style.top = `${top + HudMetrics.topButtonSize + HudMetrics.gap}px`; // the toast keeps the top band
    this.status.style.maxWidth = `${Math.max(right - topW - HudMetrics.gap - statusLeft, 300)}px`;
    this.joyBase.style.left = `${safe.x + m + 20}px`;
    this.joyBase.style.top = `${bottom - JOY_BASE - 10}px`;
    this.right.style.left = `${right - SIDE_BUTTON * 2 - HudMetrics.gap}px`;
    this.right.style.top = `${bottom - SIDE_BUTTON * 2 - HudMetrics.gap}px`;
    this.right.style.width = `${SIDE_BUTTON * 2 + HudMetrics.gap}px`;
    const actionsLeft = safe.x + m + JOY_BASE + 60;
    const actionsRight = right - SIDE_BUTTON * 2 - HudMetrics.gap * 2;
    this.actions.style.left = `${actionsLeft}px`;
    this.actions.style.width = `${Math.max(actionsRight - actionsLeft, ACTION_W)}px`;
    this.actions.style.top = `${bottom - ACTION_H * 2 - HudMetrics.gap}px`;
    this.actions.style.height = `${ACTION_H * 2 + HudMetrics.gap}px`;
    void widthUnits;
    void heightUnits;
  }

  setStatus(title: string, line: string, warning: string, canSplit: boolean, splitHint: string): void {
    setText(this.title, title);
    setText(this.line, line);
    setText(this.warn, warning);
    this.splitButton.classList.toggle('disabled', !canSplit);
    this.splitButton.title = splitHint;
  }

  setActions(list: ControlAction[]): void {
    const shown = list.slice(0, MAX_ACTIONS);
    while (this.cells.length < shown.length) {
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
      const a = shown[i];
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

  setFade(alpha: number): void {
    this.fadeOverlay.style.opacity = alpha.toFixed(3);
    this.fadeOverlay.style.display = alpha > 0.002 ? 'block' : 'none';
  }
}
