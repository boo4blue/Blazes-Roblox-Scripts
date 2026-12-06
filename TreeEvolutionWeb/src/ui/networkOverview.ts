// "Roots & Branches" overview: a top-down map of every root (brown), branch (green) and vine (teal) around the
// trunk, with buried objects as dots, plus a list of every limb with its numbers. Tapping a row
// selects that limb (its card opens); "Control" jumps straight into steering it. Sub-limbs (from a split) are
// listed right under their parent, indented.
import type { Limb } from '../game/growth/limb';
import type { BuriedObject } from '../world/underground/undergroundField';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface NetworkRow {
  limb: Limb;
  /** 0 on the trunk, 1 for a sub-limb, … (indent). */
  depth: number;
  title: string;
  detail: string;
  warn: boolean;
}

export interface NetworkOverviewHandlers {
  select(limb: Limb): void;
  control(limb: Limb): void;
  close(): void;
}

const MAP_SIZE = 560; // UI units (canvas drawn at 2x for sharpness)
const MAP_PIXELS = MAP_SIZE * 2;
const INDENT = 44; // UI units per sub-limb level in the list
const MAX_INDENT_LEVELS = 4;
const ROW_PAD = 10; // UI units, the row's own left padding (style.css .net-row)
const ROOT_COLOR = '#c79a66';
const BRANCH_COLOR = '#8fd26a';
const VINE_COLOR = '#3fd0a0';
const SELECTED_COLOR = '#9effad';
const TRUNK_COLOR = '#f2f7e6';
const OBJECT_COLORS: Record<string, string> = {
  rock: '#8a847c',
  water: '#4fa3f0',
  mineral: '#e0a54e',
  crystal: '#a98bff',
  deadroot: '#6a4a30',
  seed: '#e3c27a',
  bone: '#efe8d6',
};

interface Row {
  root: HTMLElement;
  title: HTMLElement;
  detail: HTMLElement;
  control: HTMLButtonElement;
  limb: Limb | null;
}

export class NetworkOverview {
  readonly element: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private list: HTMLElement;
  private summary: HTMLElement;
  private rows: Row[] = [];
  isOpen = false;

  constructor(parent: HTMLElement, private h: NetworkOverviewHandlers) {
    this.element = el('div', '', parent);
    this.element.id = 'network';
    const backdrop = el('div', 'backdrop hit', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel hit', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('ConnectRoot', 56));
    el('div', 's-title', header, 'Roots & Branches');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '96px';
    close.setAttribute('aria-label', 'Close');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());
    const body = el('div', 'net-body', panel);
    const left = el('div', 'net-left', body);
    this.canvas = el('canvas', 'net-map', left) as HTMLCanvasElement;
    this.canvas.width = this.canvas.height = MAP_PIXELS;
    this.canvas.style.width = this.canvas.style.height = `${MAP_SIZE}px`;
    this.ctx = this.canvas.getContext('2d');
    this.summary = el('div', 'net-summary', left);
    this.list = el('div', 'net-list', body);
  }

  open(): void {
    this.isOpen = true;
    this.element.classList.add('open');
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.h.close();
  }

  /** Redraws the map and list (call while open). */
  render(limbs: Limb[], rows: NetworkRow[], objects: BuriedObject[], selected: Limb | null, summary: string, mapRadius: number): void {
    setText(this.summary, summary);
    this.drawMap(limbs, objects, selected, mapRadius);
    while (this.rows.length < rows.length) {
      const root = el('div', 'net-row hit', this.list);
      const mid = el('div', 'st-mid', root);
      const title = el('div', 'net-title', mid);
      const detail = el('div', 'st-effect', mid);
      const control = el('button', 'pill', root, 'Control') as HTMLButtonElement;
      const row: Row = { root, title, detail, control, limb: null };
      onTap(root, () => row.limb && this.h.select(row.limb));
      onTap(control, () => row.limb && this.h.control(row.limb));
      this.rows.push(row);
    }
    this.rows.forEach((r, i) => {
      const d = rows[i];
      r.root.style.display = d ? '' : 'none';
      if (!d) return;
      r.limb = d.limb;
      r.root.dataset.limb = String(d.limb.id);
      r.root.style.paddingLeft = `${ROW_PAD + Math.min(d.depth, MAX_INDENT_LEVELS) * INDENT}px`;
      setText(r.title, d.depth > 0 ? `↳ ${d.title}` : d.title);
      setText(r.detail, d.detail);
      r.detail.classList.toggle('warn', d.warn);
      r.root.classList.toggle('on', d.limb === selected);
      r.control.style.visibility = d.limb.sealed ? 'hidden' : '';
    });
  }

  private drawMap(limbs: Limb[], objects: BuriedObject[], selected: Limb | null, radius: number): void {
    const g = this.ctx;
    if (!g) return;
    const s = MAP_PIXELS / (2 * radius);
    const cx = MAP_PIXELS / 2;
    const px = (x: number) => cx + x * s;
    const pz = (z: number) => cx + z * s;
    g.clearRect(0, 0, MAP_PIXELS, MAP_PIXELS);
    g.fillStyle = 'rgba(40, 28, 18, 0.65)';
    g.beginPath();
    g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(cx, cx, cx - 2, 0, Math.PI * 2);
    g.clip();
    for (const o of objects) {
      g.fillStyle = OBJECT_COLORS[o.kind] ?? '#999';
      g.globalAlpha = o.kind === 'rock' ? 0.55 : 0.9;
      g.beginPath();
      g.arc(px(o.pos.x), pz(o.pos.z), Math.max(o.radius * s, 4), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const pass of [0, 1]) {
      for (const l of limbs) {
        const isSel = l === selected;
        if ((pass === 1) !== isSel) continue;
        g.strokeStyle = isSel ? SELECTED_COLOR : l.withered ? '#5a544c' : l.kind === 'root' ? ROOT_COLOR : l.kind === 'vine' ? VINE_COLOR : BRANCH_COLOR;
        g.lineWidth = Math.max(l.baseRadius * s * 2, isSel ? 7 : 4);
        g.beginPath();
        l.points.forEach((p, i) => (i === 0 ? g.moveTo(px(p.x), pz(p.z)) : g.lineTo(px(p.x), pz(p.z))));
        g.stroke();
        const tip = l.tip();
        if (!l.sealed) {
          g.fillStyle = g.strokeStyle;
          g.beginPath();
          g.arc(px(tip.x), pz(tip.z), isSel ? 11 : 7, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
    g.restore();
    g.fillStyle = TRUNK_COLOR;
    g.beginPath();
    g.arc(cx, cx, 10, 0, Math.PI * 2);
    g.fill();
  }
}
