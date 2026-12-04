// "Skills" tab of the Tree Status sheet: the open breakthrough choice (pick one skill, or a beast
// power), the skills already learned, with cost, cooldown and duration, and (Step 6) the beast
// powers: shown once the tree has had a friendly creature, learned for Evolution.
import { RANK, type SkillDef, type SkillId } from '../data/rankTypes';
import type { PowerDef, PowerId } from '../data/beastTypes';
import type { BeastPowers } from '../game/beastPowers';
import { formatPoints } from '../game/creatureStats';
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
  learnPower(id: PowerId): void;
  pickPower(id: PowerId): void;
}

export class SkillsTab {
  readonly element: HTMLElement;
  private choiceHead: HTMLElement;
  private choiceList: HTMLElement;
  private learnedHead: HTMLElement;
  private learnedList: HTMLElement;
  private empty: HTMLElement;
  private beastNote: HTMLElement;
  private beastList: HTMLElement;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private rank: TreeRank,
    private beast: BeastPowers,
    private h: SkillsTabHandlers,
    private points: () => number,
  ) {
    this.element = el('div', 'st-body', parent);
    this.choiceHead = el('div', 'st-section', this.element, 'Breakthrough — choose one new skill');
    this.choiceList = el('div', '', this.element);
    this.learnedHead = el('div', 'st-section', this.element, 'Learned skills');
    this.learnedList = el('div', '', this.element);
    this.empty = el('div', 's-note', this.element, 'Break through to Tier 1 to learn your first skill. Skills are used from the buttons at the bottom left.');
    el('div', 'st-section', this.element, 'Beast powers');
    this.beastNote = el('div', 's-note', this.element);
    this.beastList = el('div', '', this.element);
  }

  private row(parent: HTMLElement, d: SkillDef, choose: boolean): void {
    const row = el('div', 'st-row st-skill', parent);
    row.dataset.skill = d.Id;
    const icon = createIcon(d.Icon, 52);
    icon.style.color = 'var(--accent)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    el('div', 'st-title', mid, d.Name);
    el('div', 'st-effect st-wrap', mid, d.Description);
    el('div', 'st-effect st-wrap', mid, skillSummary(d));
    if (choose) {
      const b = el('button', 'pill st-buy', row, 'Learn');
      onTap(b, () => this.h.choose(d.Id));
    }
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
      el('div', 'st-effect st-wrap', mid, 'Learned · use it from a friendly creature\'s card');
      return;
    }
    if (mode === 'buy') el('div', 'st-effect st-wrap', mid, `Costs ${formatPoints(d.EvolutionCost)} Evolution (you have ${formatPoints(this.points())})`);
    const b = el('button', 'pill st-buy', row, mode === 'pick' ? 'Take' : `Learn ${formatPoints(d.EvolutionCost)}`);
    if (mode === 'buy' && this.points() + 1e-9 < d.EvolutionCost) b.classList.add('disabled');
    onTap(b, () => (mode === 'pick' ? this.h.pickPower(d.Id) : this.h.learnPower(d.Id)));
  }

  refresh(): void {
    const offer = this.rank.choosing ? (this.beast.unlearned()[0] ?? null) : null;
    const key = [
      this.rank.choosing,
      this.rank.choices().join(','),
      this.rank.skills.join(','),
      offer,
      this.beast.unlocked,
      this.beast.powers.join(','),
      formatPoints(this.points()),
    ].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.choiceList.replaceChildren();
    this.learnedList.replaceChildren();
    this.beastList.replaceChildren();
    const defs = (ids: readonly SkillId[]) => ids.map((id) => RANK.Skills.find((s) => s.Id === id)!);
    this.choiceHead.style.display = this.rank.choosing ? '' : 'none';
    if (this.rank.choosing) {
      for (const d of defs(this.rank.choices())) this.row(this.choiceList, d, true);
      if (offer) this.powerRow(this.choiceList, this.beast.def(offer), 'pick');
    }
    const learned = defs(this.rank.skills);
    this.learnedHead.style.display = learned.length ? '' : 'none';
    for (const d of learned) this.row(this.learnedList, d, false);
    this.empty.style.display = learned.length || this.rank.choosing ? 'none' : '';
    setText(this.choiceHead, `Tier ${this.rank.tier} breakthrough — choose one`);

    const known = this.beast.powers;
    const showAll = this.beast.unlocked;
    for (const p of this.beast.t.Powers) {
      if (known.includes(p.Id)) this.powerRow(this.beastList, p, 'known');
      else if (showAll && p.Id !== offer) this.powerRow(this.beastList, p, 'buy');
    }
    setText(this.beastNote, showAll || known.length ? '' : 'Befriend a creature (Feed Essence on its card) to unlock beast powers.');
    this.beastNote.style.display = showAll || known.length ? 'none' : '';
  }
}
