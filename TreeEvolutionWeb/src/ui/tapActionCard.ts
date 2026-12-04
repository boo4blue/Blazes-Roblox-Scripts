// Small card shown when something is tapped while controlling a root or branch: what it is, how far
// the tip is from it, and what this limb can do with it (each with its cost, how far it would grow
// and the Energy that takes). Picking one makes the limb grow there and do it.
import type { IconName } from '../data/types';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

export interface TapCardAction {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

interface Cell {
  root: HTMLButtonElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  id: string | null;
}

export class TapActionCard {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private grid: HTMLElement;
  private empty: HTMLElement;
  private cells: Cell[] = [];
  isOpen = false;

  constructor(
    parent: HTMLElement,
    private h: { pick(id: string): void; close(): void },
    id = 'tapcard',
  ) {
    this.element = el('div', 'panel hit tapcard', parent);
    this.element.id = id;
    this.element.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.element.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 'tc-header', this.element);
    this.title = el('div', 'tc-title', header);
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '84px';
    close.setAttribute('aria-label', 'Close actions');
    close.appendChild(createIcon('Close', 34));
    onTap(close, () => this.h.close());
    this.line = el('div', 'tc-line', this.element);
    this.grid = el('div', 'tc-grid', this.element);
    this.empty = el('div', 's-note', this.element);
  }

  open(title: string, line: string, actions: TapCardAction[], emptyText: string): void {
    setText(this.title, title);
    this.render(line, actions, emptyText);
    this.isOpen = true;
    this.element.classList.add('open');
  }

  /** Updates distances and costs while open. */
  render(line: string, actions: TapCardAction[], emptyText: string): void {
    setText(this.line, line);
    actions.forEach((a, i) => {
      const c = this.cell(i);
      c.id = a.id;
      c.root.dataset.tap = a.id;
      c.root.style.display = '';
      c.root.classList.toggle('unavailable', !a.enabled);
      setIcon(c.icon, a.icon);
      setText(c.label, a.label);
      setText(c.detail, a.detail);
    });
    for (let i = actions.length; i < this.cells.length; i++) this.cells[i].root.style.display = 'none';
    setText(this.empty, emptyText);
    this.empty.style.display = actions.length ? 'none' : '';
  }

  private cell(i: number): Cell {
    while (this.cells.length <= i) {
      const root = el('button', 'action', this.grid);
      const icon = createIcon('Inspect', 40);
      root.appendChild(icon);
      const texts = el('div', 'a-texts', root);
      const c: Cell = { root, icon, label: el('div', 'a-label', texts), detail: el('div', 'a-detail', texts), id: null };
      onTap(root, () => c.id && this.h.pick(c.id));
      this.cells.push(c);
    }
    return this.cells[i];
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
  }
}
