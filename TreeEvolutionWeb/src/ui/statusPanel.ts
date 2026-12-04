// Tree Status sheet, opened from the day clock box. Four tabs: Status (rank, lifespan, stats,
// breakthrough, rebirth — statusOverview.ts), Upgrades (bought with Evolution points: level, current
// -> next value, cost), Skills (breakthrough choice + learned skills — skillsTab.ts) and Quests
// (main + daily quests — questsTab.ts).
import type { DataStore } from '../data/dataStore';
import type { UpgradeDef } from '../data/types';
import { rootReachM } from '../game/actionEvaluator';
import { formatPoints } from '../game/creatureStats';
import type { DayNightClock } from '../game/dayNight';
import type { SkillId } from '../data/rankTypes';
import type { PowerId } from '../data/beastTypes';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';
import { SkillsTab } from './skillsTab';
import { QuestsTab } from './questsTab';
import { StatusOverview, type StatusSource } from './statusOverview';

export type StatusTab = 'status' | 'upgrades' | 'skills' | 'quests';
const TABS: { id: StatusTab; label: string }[] = [
  { id: 'status', label: 'Status' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'skills', label: 'Skills' },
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
  rebirth(): void;
  accept(questId: string): void;
  closed(): void;
}

export class StatusPanel {
  readonly element: HTMLElement;
  private points: HTMLElement;
  private rows: UpgradeRow[] = [];
  private overview: StatusOverview;
  private skills: SkillsTab;
  private quests: QuestsTab;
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

    this.overview = new StatusOverview(panel, data, clock, src, () => this.h.breakthrough(), () => this.h.rebirth());
    this.bodies.set('status', this.overview.element);
    const upBody = el('div', 'st-body', panel);
    this.bodies.set('upgrades', upBody);
    this.skills = new SkillsTab(panel, src.rank, src.beast, {
      choose: (id) => this.h.choose(id),
      learnSkill: (id) => this.h.learnSkill(id),
      learnPower: (id) => this.h.learnPower(id),
      pickPower: (id) => this.h.pickPower(id),
    }, () => src.tree().evolution.points);
    this.bodies.set('skills', this.skills.element);
    this.quests = new QuestsTab(panel, data, src.quests, (id) => this.h.accept(id));
    this.bodies.set('quests', this.quests.element);

    const info = el('div', 'st-info', upBody);
    const line = el('div', 'st-line', info);
    el('div', 'st-key', line, 'Evolution');
    this.points = el('div', 'st-val', line);
    for (const def of data.tuning.Upgrades ?? []) {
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

  /** "Root reach 16.0 m -> 18.4 m" etc. Uses the live tree so other bonuses are included. */
  private effectText(def: UpgradeDef, maxed: boolean): string {
    const tree = this.src.tree();
    const up = tree.upgrades;
    const fmt = (now: string, next: string) => (maxed ? now : `${now} → ${next}`);
    switch (def.Effect) {
      case 'RootReach': {
        const base = this.data.tuning.Interaction.RootReach / 100;
        const next = base * (1 + up.bonus('RootReach', def.Id));
        return `Root reach ${fmt(`${rootReachM(this.data, tree).toFixed(1)} m`, `${next.toFixed(1)} m`)}`;
      }
      case 'AttackDamage': {
        const base = this.data.findAction('attack')?.Damage ?? 0;
        return `Attack damage ${fmt((base + up.bonus('AttackDamage')).toFixed(2), (base + up.bonus('AttackDamage', def.Id)).toFixed(2))}`;
      }
      case 'EnergyRegen': {
        const base = this.data.resource('NatureEnergy').RegenPerSecond;
        const now = base * (1 + up.bonus('EnergyRegen'));
        const next = base * (1 + up.bonus('EnergyRegen', def.Id));
        return `Nature Energy ${fmt(`+${now.toFixed(2)}/s`, `+${next.toFixed(2)}/s`)}`;
      }
      case 'Capacity': {
        const base = this.data.resource('NatureEnergy').Capacity;
        return `Storage ${fmt(String(Math.round(base + up.bonus('Capacity'))), String(Math.round(base + up.bonus('Capacity', def.Id))))} each`;
      }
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
    this.skillsDot.style.display = this.src.rank.choosing ? '' : 'none';
    if (this.tab === 'status') this.overview.refresh();
    if (this.tab === 'skills') this.skills.refresh();
    if (this.tab === 'quests') this.quests.refresh();
    setText(this.points, formatPoints(tree.evolution.points));
    for (const r of this.rows) {
      const lv = tree.upgrades.level(r.def.Id);
      const maxed = tree.upgrades.isMaxed(r.def.Id);
      setText(r.level, `Lv ${lv}/${r.def.MaxLevel}`);
      setText(r.effect, this.effectText(r.def, maxed));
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
