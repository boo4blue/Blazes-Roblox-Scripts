// Spirit Servant HUD: while the player steers her it takes the place of the tree's resource panel
// (top left; the day clock under it hides meanwhile). Her Health and XP, her own storage (one bar per
// resource, value / cap; a full one turns amber; low Health / Stamina / Mana too), her height while flying in her own body (m / Fly.MaxHeight), and in a creature body that body's Health, Stamina, Mana and how close it is to
// being her servant: a two-column grid of small bars (icon, short label, value) so it fits a phone held
// sideways. The game builds the numbers (SpiritHudModel, app.ts); this only draws them. Cells are rebuilt
// when the set of bars changes.
import type { IconName } from '../data/types';
import { el, setText } from './dom';
import { createIcon } from './icons';

const ICON_SIZE = 26;

export interface HudBar {
  /** Stable id of the row ("health", "store:Mana"). */
  key: string;
  /** Short label next to the icon ('' = the icon says it: resources). */
  label: string;
  icon: IconName;
  value: number;
  max: number;
  /** CSS colour of the fill. */
  color: string;
  /** Replaces "value / max" (servant progress). */
  text?: string;
  /** At its cap (her storage): the number turns amber and the track gets an outline. */
  full?: boolean;
  /** Low Health / Stamina / Mana (Hud.LowHealthFraction / LowEnergyFraction): the number turns amber too. */
  low?: boolean;
}

export interface SpiritHudModel {
  title: string;
  self: HudBar[];
  store: HudBar[];
  /** '' when she is in her own body. */
  bodyTitle: string;
  body: HudBar[];
}

interface Row {
  cell: HTMLElement;
  fill: HTMLElement;
  value: HTMLElement;
}

export class SpiritHud {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private list: HTMLElement;
  private rows = new Map<string, Row>();
  private shape = '';
  private shown = false;

  constructor(parent: HTMLElement) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'spirit-hud';
    this.title = el('div', 'sh-title', this.element);
    this.list = el('div', 'sh-list', this.element);
    this.element.style.display = 'none';
  }

  get isShown(): boolean {
    return this.shown;
  }

  show(on: boolean): void {
    this.shown = on;
    this.element.style.display = on ? 'block' : 'none';
  }

  /** Same place and width as the tree's resource panel. */
  place(x: number, y: number, w: number): void {
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;
    this.element.style.width = `${w}px`;
  }

  private build(m: SpiritHudModel): void {
    this.list.textContent = '';
    this.rows.clear();
    const section = (text: string, bars: HudBar[]) => {
      if (!bars.length) return;
      if (text) el('div', 'sh-section', this.list, text);
      const grid = el('div', 'sh-grid', this.list);
      for (const b of bars) {
        const cell = el('div', 'sh-cell', grid);
        cell.dataset.key = b.key;
        const line = el('div', 'sh-line', cell);
        const icon = createIcon(b.icon, ICON_SIZE);
        icon.style.color = b.color;
        line.appendChild(icon);
        if (b.label) el('div', 'sh-label', line, b.label);
        const value = el('div', 'sh-value', line);
        const track = el('div', 'res-track', cell);
        const fill = el('div', 'res-fill', track);
        fill.style.background = b.color;
        this.rows.set(b.key, { cell, fill, value });
      }
    };
    section('', m.self);
    section('Her storage', m.store);
    section(m.bodyTitle, m.body);
  }

  update(m: SpiritHudModel): void {
    if (!this.shown) return;
    const all = [...m.self, ...m.store, ...m.body];
    const shape = `${m.bodyTitle}|${all.map((b) => b.key).join(',')}`;
    if (shape !== this.shape) {
      this.shape = shape;
      this.build(m);
    }
    setText(this.title, m.title);
    for (const b of all) {
      const r = this.rows.get(b.key);
      if (!r) continue;
      const max = Math.max(b.max, 1e-6);
      r.fill.style.width = `${100 * Math.min(Math.max(b.value / max, 0), 1)}%`;
      setText(r.value, b.text ?? `${formatValue(b.value)} / ${formatValue(b.max)}`);
      r.cell.classList.toggle('full', !!b.full);
      r.cell.classList.toggle('low', !!b.low);
    }
  }
}

/** Rounded down to one decimal (like the tree's panel, which rounds down); whole numbers and 100+ show no decimal. */
export function formatValue(v: number): string {
  if (!Number.isFinite(v)) return '0';
  if (Math.abs(v) >= 100) return String(Math.floor(v + 1e-6));
  const t = Math.floor(v * 10 + 1e-6) / 10;
  return Number.isInteger(t) ? String(t) : t.toFixed(1);
}

/** Fill colours of her own and the body's bars (resources use their own colour). */
export const HUD_COLORS = {
  health: '#ff7b7b',
  xp: '#ffd66b',
  stamina: '#ffc773',
  servant: '#c8a2ff',
  height: '#8fd3ff',
} as const;
