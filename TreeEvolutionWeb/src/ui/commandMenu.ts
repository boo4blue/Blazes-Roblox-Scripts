// Step 6a: the command sheet for a friendly creature (opened from its card's Command button) and the
// banner shown while the player taps a spot or an object for an order ("Tap the ground…  Cancel").
import type { IconName } from '../data/types';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

export type CommandId = 'stay' | 'move' | 'follow' | 'gather' | 'attack' | 'guard' | 'hunt' | 'adventure' | 'free';

export interface CommandView {
  id: CommandId;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

export interface CommandMenuHandlers {
  pick(id: CommandId): void;
  cancelTarget(): void;
  closed(): void;
}

interface Cell {
  root: HTMLElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  id: CommandId | null;
}

export class CommandMenu {
  readonly element: HTMLElement;
  readonly banner: HTMLElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private grid: HTMLElement;
  private cells: Cell[] = [];
  private bannerText: HTMLElement;
  isOpen = false;

  constructor(parent: HTMLElement, private h: CommandMenuHandlers) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'command';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Influence', 52));
    this.title = el('div', 's-title', header);
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close commands');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());
    this.line = el('div', 's-note cmd-line', panel);
    this.grid = el('div', 'cmd-grid', panel);

    this.banner = el('div', 'panel hit', parent);
    this.banner.id = 'cmd-banner';
    this.bannerText = el('div', 'cmd-banner-text', this.banner);
    const cancel = el('button', 'pill', this.banner, 'Cancel');
    cancel.id = 'cmd-cancel';
    onTap(cancel, () => this.h.cancelTarget());
  }

  open(title: string, line: string, views: CommandView[]): void {
    setText(this.title, title);
    this.render(line, views);
    if (this.isOpen) return;
    this.isOpen = true;
    this.element.classList.add('open');
  }

  /** Updates the order line and buttons while open. */
  render(line: string, views: CommandView[]): void {
    setText(this.line, line);
    views.forEach((v, i) => {
      const c = this.cell(i);
      c.id = v.id;
      c.root.dataset.cmd = v.id;
      c.root.style.display = '';
      c.root.classList.toggle('unavailable', !v.enabled);
      setIcon(c.icon, v.icon);
      setText(c.label, v.label);
      setText(c.detail, v.detail);
    });
    for (let i = views.length; i < this.cells.length; i++) this.cells[i].root.style.display = 'none';
  }

  private cell(i: number): Cell {
    while (this.cells.length <= i) {
      const root = el('button', 'action', this.grid);
      const icon = createIcon('Inspect', 44);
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
    this.h.closed();
  }

  showBanner(text: string): void {
    setText(this.bannerText, text);
    this.banner.classList.add('open');
  }

  hideBanner(): void {
    this.banner.classList.remove('open');
  }

  get bannerOpen(): boolean {
    return this.banner.classList.contains('open');
  }
}
