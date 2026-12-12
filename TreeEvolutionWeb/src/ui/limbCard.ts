// Card for a selected root or branch (same look as the object popup): name, kind / type and what it
// is doing, its numbers (length, thickness, health, speed, energy per metre, absorb efficiency,
// upgrade bonuses) and its actions: Control, Split, Retract / Stop, Inspect, and for branches Type
// (choose Thorn / Fruit / Mana / Sensory). Greyed actions stay tappable and say why.
import type { IconName } from '../data/types';
import type { BranchType, Limb } from '../game/growth/limb';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

export interface LimbCardAction {
  id: string;
  label: string;
  detail: string;
  icon: IconName;
  enabled: boolean;
}

export interface LimbCardContent {
  title: string;
  category: string;
  icon: IconName;
  body: string;
  actions: LimbCardAction[];
}

export interface LimbCardHandlers {
  action(id: string): void;
  close(): void;
}

interface Cell {
  root: HTMLElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  id: string;
}

const ICON_LARGE = 64;
const ICON_MEDIUM = 52;
const ICON_SMALL = 40;

export class LimbCard {
  readonly element: HTMLElement;
  private icon: SVGSVGElement;
  private name: HTMLElement;
  private category: HTMLElement;
  private body: HTMLElement;
  private grid: HTMLElement;
  private cells: Cell[] = [];
  visibleActions = 0;
  limb: Limb | null = null;
  /** Showing the branch-type chooser instead of the normal actions. */
  choosingType = false;
  showDetails = false;

  constructor(parent: HTMLElement, private h: LimbCardHandlers) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'limbcard';
    this.element.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.element.addEventListener('pointerup', (e) => e.stopPropagation());
    this.element.classList.add('hit');
    const header = el('div', 'p-header', this.element);
    this.icon = createIcon('Plant', ICON_LARGE);
    header.appendChild(this.icon);
    const titles = el('div', 'p-titles', header);
    this.name = el('div', 'p-name', titles);
    this.category = el('div', 'p-category', titles);
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close');
    close.appendChild(createIcon('Close', ICON_SMALL));
    onTap(close, () => this.h.close());
    this.body = el('div', 'p-body', this.element);
    this.grid = el('div', 'p-grid', this.element);
  }

  get isOpen(): boolean {
    return this.limb !== null;
  }

  open(limb: Limb): void {
    if (this.limb !== limb) {
      this.choosingType = false;
      this.showDetails = false;
    }
    this.limb = limb;
    this.element.classList.add('open');
  }

  close(): void {
    this.limb = null;
    this.choosingType = false;
    this.element.classList.remove('open');
  }

  render(c: LimbCardContent): void {
    setIcon(this.icon, c.icon);
    setText(this.name, c.title);
    setText(this.category, c.category);
    setText(this.body, c.body);
    while (this.cells.length < c.actions.length) {
      const root = el('button', 'action', this.grid);
      const icon = createIcon('None', ICON_MEDIUM);
      root.appendChild(icon);
      const texts = el('div', 'a-texts', root);
      const label = el('div', 'a-label', texts);
      const detail = el('div', 'a-detail', texts);
      const cell: Cell = { root, icon, label, detail, id: '' };
      onTap(root, () => this.h.action(cell.id));
      this.cells.push(cell);
    }
    this.cells.forEach((cell, i) => {
      const a = c.actions[i];
      cell.root.style.display = a ? '' : 'none';
      if (!a) return;
      cell.id = a.id;
      setIcon(cell.icon, a.icon);
      setText(cell.label, a.label);
      setText(cell.detail, a.detail);
      cell.root.classList.toggle('unavailable', !a.enabled);
      cell.root.setAttribute('aria-disabled', String(!a.enabled));
      cell.root.dataset.action = a.id;
    });
    this.visibleActions = c.actions.length;
  }
}

export const TYPE_CHOICES: BranchType[] = ['thorn', 'fruit', 'mana', 'sensory', 'spirit'];
