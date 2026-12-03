// Contextual popup for the selected object (port of UInteractionPanelWidget): category icon,
// name, category, description or Inspect / Analyze details, close button and a 2-column grid of
// the actions that apply. Greyed buttons stay tappable and say why they cannot run.
import type { DataStore } from '../data/dataStore';
import { evaluateActions, type ActionView, type TreeContext } from '../game/actionEvaluator';
import type { Interactable } from '../game/interactable';
import { UE_TO_M } from '../wasm/coreBridge';
import { el, onTap, setText } from './dom';
import { createIcon, setIcon } from './icons';

const ICON_LARGE = 64;
const ICON_MEDIUM = 52;
const ICON_SMALL = 40;

interface ActionCell {
  root: HTMLElement;
  icon: SVGSVGElement;
  label: HTMLElement;
  detail: HTMLElement;
  actionId: string;
}

export function buildBodyText(data: DataStore, target: Interactable, tree: TreeContext, details: boolean): string {
  const def = target.definition;
  if (!def) return '';
  let body: string;
  if (!details) body = def.Description;
  else {
    body = def.InspectText;
    if (target.isAnalyzed()) {
      const holds = (def.Holds ?? [])
        .map((h) => `${data.resource(h.Resource).DisplayName} ${Math.floor(target.amount(h.Resource))}/${Math.round(target.capacity(h.Resource))}`)
        .join(', ');
      body += `\nHolds: ${holds || 'nothing you can use'}`;
      if (target.maxHealth() > 0) body += `  |  Health ${Math.ceil(target.getHealth())}/${Math.round(target.maxHealth())}`;
    } else body += '\nHolds: unknown - Analyze to reveal';
  }
  const beyond = target.horizontalDistanceFrom(tree.trunk[0], tree.trunk[2]) - data.tuning.Interaction.RootReach * UE_TO_M;
  if (beyond > 0) body += `\n${beyond.toFixed(1)} m beyond root reach`;
  if (target.isProtected()) body += '\nSheltered by your leaves';
  return body;
}

export class InteractionPanel {
  readonly element: HTMLElement;
  private categoryIcon: SVGSVGElement;
  private name: HTMLElement;
  private category: HTMLElement;
  private body: HTMLElement;
  private grid: HTMLElement;
  private cells: ActionCell[] = [];
  visibleActions = 0;

  constructor(parent: HTMLElement, private data: DataStore, private onAction: (id: string) => void, onClose: () => void) {
    this.element = el('div', 'panel hit', parent);
    this.element.id = 'panel';
    this.element.addEventListener('pointerdown', (e) => e.stopPropagation());
    const header = el('div', 'p-header', this.element);
    this.categoryIcon = createIcon('Plant', ICON_LARGE);
    header.appendChild(this.categoryIcon);
    const titles = el('div', 'p-titles', header);
    this.name = el('div', 'p-name', titles);
    this.category = el('div', 'p-category', titles);
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close');
    close.appendChild(createIcon('Close', ICON_SMALL));
    onTap(close, onClose);
    this.body = el('div', 'p-body', this.element);
    this.grid = el('div', 'p-grid', this.element);
  }

  private cell(i: number): ActionCell {
    while (this.cells.length <= i) {
      const root = el('button', 'action', this.grid);
      const icon = createIcon('Inspect', ICON_MEDIUM);
      root.appendChild(icon);
      const texts = el('div', 'a-texts', root);
      const c: ActionCell = { root, icon, label: el('div', 'a-label', texts), detail: el('div', 'a-detail', texts), actionId: '' };
      onTap(root, () => c.actionId && this.onAction(c.actionId));
      this.cells.push(c);
    }
    return this.cells[i];
  }

  private setView(c: ActionCell, v: ActionView): void {
    c.actionId = v.actionId;
    const available = v.state === 'available';
    const locked = v.state === 'locked';
    c.root.classList.toggle('unavailable', !available && !locked);
    c.root.classList.toggle('locked', locked);
    setIcon(c.icon, locked ? 'Lock' : v.icon);
    c.icon.style.color = available ? 'var(--accent)' : locked ? 'var(--locked)' : 'var(--text-disabled)';
    setText(c.label, v.label);
    setText(c.detail, available ? (v.statusText ? `${v.description} (${v.statusText})` : v.description) : v.statusText);
  }

  /** Re-reads everything; cells are pooled, never recreated while visible. */
  refresh(target: Interactable, tree: TreeContext, details: boolean): void {
    const def = target.definition;
    if (!def) return;
    setIcon(this.categoryIcon, def.CategoryIcon);
    setText(this.name, def.DisplayName);
    setText(this.category, def.Category.toUpperCase());
    setText(this.body, buildBodyText(this.data, target, tree, details));
    const views = evaluateActions(this.data, target, tree);
    this.visibleActions = views.length;
    views.forEach((v, i) => this.setView(this.cell(i), v));
    this.cells.forEach((c, i) => (c.root.style.display = i < views.length ? '' : 'none'));
  }
}
