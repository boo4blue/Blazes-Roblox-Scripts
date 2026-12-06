// Tree Status sheet, opened from the day clock box. Five tabs: Status (rank, lifespan, stats,
// breakthrough, rebirth — statusOverview.ts), Upgrades (bought with Evolution points: level, current
// -> next value, cost), Skills (breakthrough choice + learned skills — skillsTab.ts) and Quests
// (main + daily quests — questsTab.ts) and Evolution (a summary + 'Open Evolution', evolutionSummary.ts;
// the full species / mutation lists and 3D preview are the evolution screen, part 5).
import type { DataStore } from '../data/dataStore';
import type { UpgradeDef } from '../data/types';
import { upgradeEffectText } from './upgradeText';
import { formatPoints } from '../game/creatureStats';
import type { DayNightClock } from '../game/dayNight';
import type { SkillId } from '../data/rankTypes';
import type { PowerId } from '../data/beastTypes';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';
import { SkillsTab } from './skillsTab';
import { QuestsTab } from './questsTab';
import { EvolutionSummary } from './evolutionSummary';
import { StatusOverview, type StatusSource } from './statusOverview';

export type StatusTab = 'status' | 'upgrades' | 'skills' | 'evolution' | 'quests';
const TABS: { id: StatusTab; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'skills', label: 'Skills' },
  { id: 'evolution', label: 'Evolution' },
  { id: 'quests', label: 'Quests' },
];

interface UpgradeRow {
  def: UpgradeDef;
  level: HTMLElement;
  effect: HTMLElement;
  buy: HTMLButtonElement;
}

export interface StatusHandlers {
  buy(id: string): void;
  breakthrough(): void;
  choose(id: SkillId): void;
  /** Buy a revealed skill with Evolution outside a breakthrough. */
  learnSkill(id: SkillId): void;
  /** Step 6: buy a beast power with Evolution / take one as the breakthrough pick. */
  learnPower(id: PowerId): void;
  pickPower(id: PowerId): void;
  learnSense(): void;
  upgradeSense(): void;
  rebirth(): void;
  accept(questId: string): void;
  /** Advanced Tree Evolution part 5: close this sheet and open the evolution screen. */
  openEvolution(): void;
  closed(): void;
}

export class StatusPanel {
  readonly element: HTMLElement;
  private points: HTMLElement;
  private rows: UpgradeRow[] = [];
  private overview: StatusOverview;
  private skills: SkillsTab;
  private quests: QuestsTab;
  private evolution: EvolutionSummary;
  private evolutionDot: HTMLElement;
  private bodies = new Map<StatusTab, HTMLElement>();
  private tabButtons = new Map<StatusTab, HTMLElement>();
  private skillsDot: HTMLElement;
  tab: StatusTab = 'status';
  isOpen = false;

  constructor(parent: HTMLElement, private data: DataStore, clock: DayNightClock, private src: StatusSource, private h: StatusHandlers) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'status';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Plant', 52));
    el('div', 's-title', header, 'Tree Status');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close status');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const tabs = el('div', 'st-tabs', panel);
    for (const t of TABS) {
      const b = el('button', 'pill st-tab', tabs, t.label);
      b.dataset.tab = t.id;
      onTap(b, () => this.show(t.id));
      this.tabButtons.set(t.id, b);
    }
    this.skillsDot = el('span', 'st-dot', this.tabButtons.get('skills')!);
    this.evolutionDot = el('span', 'st-dot', this.tabButtons.get('evolution')!);

    this.overview = new StatusOverview(panel, data, clock, src, () => this.h.breakthrough(), () => this.h.rebirth());
    this.bodies.set('status', this.overview.element);
    const upBody = el('div', 'st-body', panel);
    this.bodies.set('upgrades', upBody);
    this.skills = new SkillsTab(panel, src.rank, src.beast, {
      choose: (id) => this.h.choose(id),
      learnSkill: (id) => this.h.learnSkill(id),
      learnPower: (id) => this.h.learnPower(id),
      pickPower: (id) => this.h.pickPower(id),
      learnSense: () => this.h.learnSense(),
      upgradeSense: () => this.h.upgradeSense(),
    }, () => src.tree().evolution.points, src.manaSense);
    this.bodies.set('skills', this.skills.element);
    this.quests = new QuestsTab(panel, data, src.quests, (id) => this.h.accept(id), src.manaSense);
    this.bodies.set('quests', this.quests.element);
    this.evolution = new EvolutionSummary(
      panel,
      { species: src.species, mutations: src.mutations, tier: () => src.rank.tier, form: () => src.form() },
      () => this.h.openEvolution(),
    );
    this.bodies.set('evolution', this.evolution.element);

    const info = el('div', 'st-info', upBody);
    const line = el('div', 'st-line', info);
    el('div', 'st-key', line, 'Evolution');
    this.points = el('div', 'st-val', line);
    for (const def of src.tree().upgrades.defs) {
      const row = el('div', 'st-row', upBody);
      const icon = createIcon(def.Icon, 52);
      icon.style.color = 'var(--accent)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid);
      el('span', '', title, def.DisplayName);
      const level = el('span', 'st-level', title);
      const effect = el('div', 'st-effect', mid);
      const buy = el('button', 'pill st-buy', row);
      buy.dataset.upgrade = def.Id;
      onTap(buy, () => this.h.buy(def.Id));
      this.rows.push({ def, level, effect, buy });
    }
  }

  show(tab: StatusTab): void {
    this.tab = tab;
    for (const [id, body] of this.bodies) body.style.display = id === tab ? '' : 'none';
    for (const [id, b] of this.tabButtons) b.classList.toggle('on', id === tab);
    this.refresh();
  }

  refresh(): void {
    const tree = this.src.tree();
    this.skillsDot.style.display = this.src.rank.choosing || (this.src.manaSense?.questDone && !this.src.manaSense.learned) ? '' : 'none';
    this.evolutionDot.style.display = this.src.species.pending(this.src.rank.tier) ? '' : 'none';
    if (this.tab === 'status') this.overview.refresh();
    if (this.tab === 'skills') this.skills.refresh();
    if (this.tab === 'quests') this.quests.refresh();
    if (this.tab === 'evolution') this.evolution.refresh();
    setText(this.points, formatPoints(tree.evolution.points));
    for (const r of this.rows) {
      const lv = tree.upgrades.level(r.def.Id);
      const maxed = tree.upgrades.isMaxed(r.def.Id);
      const max = tree.upgrades.maxLevel(r.def.Id);
      setText(r.level, Number.isFinite(max) ? `Lv ${lv}/${max}` : `Lv ${lv}`);
      setText(r.effect, upgradeEffectText(this.data, tree, r.def, maxed));
      setText(r.buy, maxed ? 'Max' : `Upgrade ${formatPoints(tree.upgrades.nextCost(r.def.Id))}`);
      const can = tree.upgrades.canBuy(r.def.Id, tree.evolution);
      r.buy.classList.toggle('disabled', !can);
      r.buy.setAttribute('aria-disabled', String(!can));
    }
  }

  open(tab: StatusTab = 'status'): void {
    this.isOpen = true;
    this.show(tab);
    this.element.classList.add('open');
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.h.closed();
  }
}
