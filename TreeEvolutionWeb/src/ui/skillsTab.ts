// "Skills" tab of the Tree Status sheet: the open breakthrough choice (pick one revealed skill, or a
// beast power), revealed skills ready to learn for Evolution, the skills already learned, with cost,
// cooldown and duration, and (Step 6) the beast powers once the tree has had a friendly creature.
// Hidden skills and locked powers do not appear at all.
import { RANK, type SkillDef, type SkillId } from '../data/rankTypes';
import type { PowerDef, PowerId } from '../data/beastTypes';
import type { BeastPowers } from '../game/beastPowers';
import { formatPoints } from '../game/creatureStats';
import type { ManaSense } from '../game/manaSense';
import type { TreeRank } from '../game/treeRank';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

const RESOURCE_NAMES: Record<string, string> = { NatureEnergy: 'Nature Energy', Mana: 'Mana', Water: 'Water', Nutrients: 'Nutrients' };

export function skillSummary(d: SkillDef): string {
  const parts = [`${d.Cost} ${RESOURCE_NAMES[d.CostResource] ?? d.CostResource}`, `cooldown ${d.CooldownSeconds} s`];
  if (d.DurationSeconds > 0) parts.push(`lasts ${d.DurationSeconds} s`);
  if (d.Damage > 0) parts.push(`damage ${d.Damage.toFixed(1)} + attack bonus`);
  if (d.RangeMetres > 0) parts.push(`range ${d.RangeMetres} m`);
  if (d.Radius > 0) parts.push(`radius ${d.Radius} m`);
  return parts.join(' · ');
}

export interface SkillsTabHandlers {
  choose(id: SkillId): void;
  learnSkill(id: SkillId): void;
  learnPower(id: PowerId): void;
  pickPower(id: PowerId): void;
  /** Mana Sense: learn it / buy the next range level. */
  learnSense?(): void;
  upgradeSense?(): void;
}

export class SkillsTab {
  readonly element: HTMLElement;
  private choiceHead: HTMLElement;
  private choiceList: HTMLElement;
  private readyHead: HTMLElement;
  private readyList: HTMLElement;
  private learnedHead: HTMLElement;
  private learnedList: HTMLElement;
  private empty: HTMLElement;
  private beastHead: HTMLElement;
  private beastList: HTMLElement;
  private senseHead: HTMLElement;
  private senseList: HTMLElement;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private rank: TreeRank,
    private beast: BeastPowers,
    private h: SkillsTabHandlers,
    private points: () => number,
    private sense?: ManaSense,
  ) {
    this.element = el('div', 'st-body', parent);
    this.choiceHead = el('div', 'st-section', this.element, 'Breakthrough — choose one new skill');
    this.choiceList = el('div', '', this.element);
    this.readyHead = el('div', 'st-section', this.element, 'Ready to learn');
    this.readyList = el('div', '', this.element);
    this.learnedHead = el('div', 'st-section', this.element, 'Learned skills');
    this.learnedList = el('div', '', this.element);
    this.empty = el('div', 's-note', this.element, 'No skills yet. New ones reveal themselves as the tree grows and fights. Skills are used from the buttons at the bottom left.');
    this.senseHead = el('div', 'st-section', this.element, 'Senses');
    this.senseList = el('div', '', this.element);
    this.beastHead = el('div', 'st-section', this.element, 'Beast powers');
    this.beastList = el('div', '', this.element);
  }

  /** mode: 'pick' = free breakthrough pick, 'buy' = for Evolution, 'known' = learned. */
  private row(parent: HTMLElement, d: SkillDef, mode: 'pick' | 'buy' | 'known'): void {
    const row = el('div', 'st-row st-skill', parent);
    row.dataset.skill = d.Id;
    const icon = createIcon(d.Icon, 52);
    icon.style.color = 'var(--accent)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    el('div', 'st-title', mid, d.Name);
    el('div', 'st-effect st-wrap', mid, d.Description);
    el('div', 'st-effect st-wrap', mid, skillSummary(d));
    if (mode === 'known') return;
    if (mode === 'buy') el('div', 'st-effect st-wrap', mid, `Costs ${formatPoints(d.EvolutionCost)} Evolution (you have ${formatPoints(this.points())})`);
    const b = el('button', 'pill st-buy', row, mode === 'pick' ? 'Learn' : `Learn ${formatPoints(d.EvolutionCost)}`);
    if (mode === 'buy' && this.points() + 1e-9 < d.EvolutionCost) b.classList.add('disabled');
    onTap(b, () => (mode === 'pick' ? this.h.choose(d.Id) : this.h.learnSkill(d.Id)));
  }

  /** mode: 'pick' = free breakthrough pick, 'buy' = for Evolution, 'known' = learned. */
  private powerRow(parent: HTMLElement, d: PowerDef, mode: 'pick' | 'buy' | 'known'): void {
    const row = el('div', 'st-row st-skill', parent);
    row.dataset.power = d.Id;
    const icon = createIcon(d.Icon, 52);
    icon.style.color = 'var(--accent)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    el('div', 'st-title', mid, mode === 'pick' ? `${d.Name} (beast power)` : d.Name);
    el('div', 'st-effect st-wrap', mid, d.Description);
    if (mode === 'known') {
      el('div', 'st-effect st-wrap', mid, d.Id === 'spirit_servant' ? 'Learned · open her card from the Spirit button at the top' : 'Learned · use it from a friendly creature\'s card');
      return;
    }
    if (mode === 'buy') el('div', 'st-effect st-wrap', mid, `Costs ${formatPoints(d.EvolutionCost)} Evolution (you have ${formatPoints(this.points())})`);
    const b = el('button', 'pill st-buy', row, mode === 'pick' ? 'Take' : `Learn ${formatPoints(d.EvolutionCost)}`);
    if (mode === 'buy' && this.points() + 1e-9 < d.EvolutionCost) b.classList.add('disabled');
    onTap(b, () => (mode === 'pick' ? this.h.pickPower(d.Id) : this.h.learnPower(d.Id)));
  }

  /** Mana Sense card: hidden until its quest is done; then Learn, then range upgrades (no highest level). */
  private senseRow(s: ManaSense): void {
    const row = el('div', 'st-row st-skill', this.senseList);
    row.dataset.sense = 'mana_sense';
    const icon = createIcon('Mana', 52);
    icon.style.color = 'var(--accent)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    el('div', 'st-title', mid, s.learned ? `Mana Sense · Lv ${s.level}` : 'Mana Sense');
    el('div', 'st-effect st-wrap', mid, 'Read the monsters you look at, and any near your roots and branches: level, power, Health, Mana and Stamina. Toggle it from its button at the bottom left.');
    const t = s.t;
    if (s.learned) {
      el('div', 'st-effect st-wrap', mid, `Sees ${s.range().toFixed(0)} m from the trunk · feels ${t.LimbRadius} m around roots and branches · ${s.active ? 'On' : 'Off'}`);
      el('div', 'st-effect st-wrap', mid, `Next: Lv ${s.level + 1} sees ${(s.range() + t.RangePerLevel).toFixed(0)} m · costs ${formatPoints(s.upgradeCost())} Evolution (you have ${formatPoints(this.points())})`);
      const b = el('button', 'pill st-buy', row, `Range ${formatPoints(s.upgradeCost())}`);
      b.dataset.senseUpgrade = '1';
      if (this.points() + 1e-9 < s.upgradeCost()) b.classList.add('disabled');
      onTap(b, () => this.h.upgradeSense?.());
      return;
    }
    el('div', 'st-effect st-wrap', mid, `Sees ${t.BaseRange} m from the trunk · feels ${t.LimbRadius} m around roots and branches · costs ${formatPoints(t.EvolutionCost)} Evolution (you have ${formatPoints(this.points())})`);
    const b = el('button', 'pill st-buy', row, `Learn ${formatPoints(t.EvolutionCost)}`);
    if (this.points() + 1e-9 < t.EvolutionCost) b.classList.add('disabled');
    onTap(b, () => this.h.learnSense?.());
  }

  refresh(): void {
    const s = this.sense;
    const offer = this.rank.choosing ? (this.beast.unlearned()[0] ?? null) : null;
    const key = [
      this.rank.choosing,
      this.rank.choices().join(','),
      this.rank.learnable().join(','),
      this.rank.skills.join(','),
      offer,
      this.beast.unlocked,
      this.beast.powers.join(','),
      formatPoints(this.points()),
      s ? [s.questDone, s.learned, s.level, s.active].join(',') : '',
    ].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.choiceList.replaceChildren();
    this.readyList.replaceChildren();
    this.learnedList.replaceChildren();
    this.beastList.replaceChildren();
    this.senseList.replaceChildren();
    const senseShown = !!s && s.questDone;
    this.senseHead.style.display = senseShown ? '' : 'none';
    if (s && senseShown) this.senseRow(s);
    const defs = (ids: readonly SkillId[]) => ids.map((id) => RANK.Skills.find((s) => s.Id === id)!);
    this.choiceHead.style.display = this.rank.choosing ? '' : 'none';
    if (this.rank.choosing) {
      for (const d of defs(this.rank.choices())) this.row(this.choiceList, d, 'pick');
      if (offer) this.powerRow(this.choiceList, this.beast.def(offer), 'pick');
    }
    const offered = this.rank.choosing ? this.rank.choices() : [];
    const ready = defs(this.rank.learnable().filter((id) => !offered.includes(id)));
    this.readyHead.style.display = ready.length ? '' : 'none';
    for (const d of ready) this.row(this.readyList, d, 'buy');
    const learned = defs(this.rank.skills);
    this.learnedHead.style.display = learned.length ? '' : 'none';
    for (const d of learned) this.row(this.learnedList, d, 'known');
    this.empty.style.display = learned.length || ready.length || this.rank.choosing || senseShown ? 'none' : '';
    setText(this.choiceHead, `Tier ${this.rank.tier} breakthrough — choose one`);

    const known = this.beast.powers;
    const showAll = this.beast.unlocked;
    for (const p of this.beast.t.Powers) {
      if (known.includes(p.Id)) this.powerRow(this.beastList, p, 'known');
      else if ((showAll || p.AlwaysOffered) && p.Id !== offer) this.powerRow(this.beastList, p, 'buy');
    }
    this.beastHead.style.display = showAll || known.length || this.beast.t.Powers.some((p) => p.AlwaysOffered) ? '' : 'none';
  }
}
