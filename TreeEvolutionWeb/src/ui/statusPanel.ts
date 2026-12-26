// Tree Status sheet, opened from the day clock box. Five tabs: Status (rank, lifespan, stats,
// breakthrough, rebirth — statusOverview.ts), Upgrades (a drawn tree: tap a part for its upgrades —
// upgradesTab.ts), Skills (breakthrough choice + learned skills — skillsTab.ts) and Quests
// (main + daily quests — questsTab.ts) and Evolution (a summary + 'Open Evolution', evolutionSummary.ts;
// the full species / mutation lists and 3D preview are the evolution screen, part 5).
// Opened from a root / branch / vine (user 2026-12-06: "use all tree menus from the branches and roots and
// vines"), the sheet gets one more tab, first: that limb's card (limbCard.ts, moved in here by attachLimbPage).
import type { DataStore } from '../data/dataStore';
import type { DayNightClock } from '../game/dayNight';
import type { SkillId } from '../data/rankTypes';
import type { PowerId } from '../data/beastTypes';
import { el, onTap } from './dom';
import { createIcon } from './icons';
import { SkillsTab } from './skillsTab';
import { UpgradesTab } from './upgradesTab';
import { QuestsTab } from './questsTab';
import { EvolutionSummary } from './evolutionSummary';
import { StatusOverview, type StatusSource } from './statusOverview';

export type StatusTab = 'limb' | 'status' | 'upgrades' | 'skills' | 'evolution' | 'quests';
const TABS: { id: StatusTab; label: string }[] = [
  { id: 'limb', label: 'Limb' },
  { id: 'status', label: 'Status' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'skills', label: 'Skills' },
  { id: 'evolution', label: 'Evolution' },
  { id: 'quests', label: 'Quests' },
];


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
  private upgradesTab: UpgradesTab;
  private overview: StatusOverview;
  private skills: SkillsTab;
  private quests: QuestsTab;
  private evolution: EvolutionSummary;
  private evolutionDot: HTMLElement;
  private bodies = new Map<StatusTab, HTMLElement>();
  private tabButtons = new Map<StatusTab, HTMLElement>();
  private skillsDot: HTMLElement;
  private tabRow: HTMLElement;
  /** Name on the limb tab while the sheet was opened from a limb (null = no limb tab). */
  limbLabel: string | null = null;
  tab: StatusTab = 'status';
  isOpen = false;

  constructor(parent: HTMLElement, data: DataStore, clock: DayNightClock, private src: StatusSource, private h: StatusHandlers) {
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
    this.tabRow = tabs;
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
    this.upgradesTab = new UpgradesTab(panel, data, () => src.tree(), (id) => this.h.buy(id));
    this.bodies.set('upgrades', this.upgradesTab.element);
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
    this.setLimbTab(null);
  }

  /** Moves the limb card into the sheet as the body of the limb tab (once, at start). */
  attachLimbPage(page: HTMLElement): void {
    const panel = this.tabRow.parentElement!;
    panel.insertBefore(page, this.tabRow.nextSibling);
    this.bodies.set('limb', page);
    page.style.display = this.tab === 'limb' ? '' : 'none';
  }

  /** Shows the limb tab named `label` first in the row, or hides it (null). */
  setLimbTab(label: string | null): void {
    this.limbLabel = label;
    const b = this.tabButtons.get('limb')!;
    b.style.display = label === null ? 'none' : '';
    if (label !== null) b.textContent = label;
    this.tabRow.classList.toggle('with-limb', label !== null);
    if (label === null && this.tab === 'limb') this.show('status');
  }

  show(tab: StatusTab): void {
    if (tab === 'limb' && this.limbLabel === null) tab = 'status';
    this.tab = tab;
    for (const [id, body] of this.bodies) body.style.display = id === tab ? '' : 'none';
    for (const [id, b] of this.tabButtons) b.classList.toggle('on', id === tab);
    this.refresh();
  }

  refresh(): void {
    this.skillsDot.style.display = this.src.rank.choosing || (this.src.manaSense?.questDone && !this.src.manaSense.learned) ? '' : 'none';
    this.evolutionDot.style.display = this.src.species.pending(this.src.rank.tier) ? '' : 'none';
    if (this.tab === 'status') this.overview.refresh();
    if (this.tab === 'skills') this.skills.refresh();
    if (this.tab === 'quests') this.quests.refresh();
    if (this.tab === 'evolution') this.evolution.refresh();
    if (this.tab === 'upgrades') this.upgradesTab.refresh();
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
