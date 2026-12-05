// Contextual popup for the selected object (port of UInteractionPanelWidget): category icon,
// name, category, description or Inspect / Analyze details, close button and a 2-column grid of
// the actions that apply. Greyed buttons stay tappable and say why they cannot run. Systems outside
// the data-driven actions (Life Essence, Step 5) add buttons, hide some and tag the name via PanelExtras.
import type { DataStore } from '../data/dataStore';
import { RANK } from '../data/rankTypes';
import { monsterTier } from '../game/treeRank';
import { evaluateActions, rootReachM, type ActionView, type TreeContext } from '../game/actionEvaluator';
import type { Interactable } from '../game/interactable';
import { formatPoints, killPoints, remainsPoints } from '../game/creatureStats';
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

export interface PanelExtras {
  /** Extra buttons (ids must not clash with data action ids). */
  actions(target: Interactable): ActionView[];
  /** Data action ids to leave out (e.g. Attack on a friendly creature). */
  hidden(target: Interactable): string[];
  /** Appended to the name line, e.g. "Friendly". */
  tag(target: Interactable): string;
  /** Extra body line, e.g. "Trust 1 / 3". */
  note(target: Interactable): string;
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
      const st = target.stats();
      if (!st) body += `\nHolds: ${holds || 'nothing you can use'}`;
      const levelDef = target.levelDef();
      if (st && levelDef) {
        body += `\nHealth ${target.getHealth().toFixed(1)}/${st.maxHealth.toFixed(1)}  |  Defense ${Math.round(st.defense * 100)}%  |  Speed x${st.speed.toFixed(2)}`;
        body += `\nWorth ${formatPoints(killPoints(levelDef, st.level))} Evolution, +${formatPoints(remainsPoints(levelDef, st.level, 1))} from its remains`;
      } else if (target.maxHealth() > 0) body += `  |  Health ${Math.ceil(target.getHealth())}/${Math.round(target.maxHealth())}`;
      else if (levelDef) body += `\nAbsorbing it all gives up to ${formatPoints(remainsPoints(levelDef, target.getLevel(), 1))} Evolution`;
    } else body += '\nHolds: unknown - Analyze to reveal';
  }
  const beyond = target.horizontalDistanceFrom(tree.trunk[0], tree.trunk[2]) - rootReachM(data, tree);
  if (beyond > 0) body += `\n${beyond.toFixed(1)} m beyond root reach`;
  if (target.isProtected()) body += '\nSheltered by your leaves';
  const expires = target.expiresIn();
  if (expires >= 0) body += `\nReturns to the soil in ${Math.floor(expires / 60)}:${String(Math.floor(expires % 60)).padStart(2, '0')}`;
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

  extras: PanelExtras | null = null;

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
    const lv = target.getLevel();
    const ex = this.extras;
    const tag = ex?.tag(target) ?? '';
    setText(this.name, (lv > 0 ? `${def.DisplayName} · Lv ${lv} · Tier ${monsterTier(RANK, lv)}` : def.DisplayName) + (tag ? ` · ${tag}` : ''));
    setText(this.category, def.Category.toUpperCase());
    const note = ex?.note(target) ?? '';
    setText(this.body, buildBodyText(this.data, target, tree, details) + (note ? `\n${note}` : ''));
    const hidden = new Set(ex?.hidden(target) ?? []);
    const views = [...evaluateActions(this.data, target, tree).filter((v) => !hidden.has(v.actionId)), ...(ex?.actions(target) ?? [])];
    this.visibleActions = views.length;
    views.forEach((v, i) => this.setView(this.cell(i), v));
    this.cells.forEach((c, i) => (c.root.style.display = i < views.length ? '' : 'none'));
  }
}
