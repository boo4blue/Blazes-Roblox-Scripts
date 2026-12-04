// "Skills" tab of the Tree Status sheet: the open breakthrough choice (pick one skill) and the
// skills already learned, with cost, cooldown and duration.
import { RANK, type SkillDef, type SkillId } from '../data/rankTypes';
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

export class SkillsTab {
  readonly element: HTMLElement;
  private choiceHead: HTMLElement;
  private choiceList: HTMLElement;
  private learnedHead: HTMLElement;
  private learnedList: HTMLElement;
  private empty: HTMLElement;
  private shown = '';

  constructor(parent: HTMLElement, private rank: TreeRank, private onChoose: (id: SkillId) => void) {
    this.element = el('div', 'st-body', parent);
    this.choiceHead = el('div', 'st-section', this.element, 'Breakthrough — choose one new skill');
    this.choiceList = el('div', '', this.element);
    this.learnedHead = el('div', 'st-section', this.element, 'Learned skills');
    this.learnedList = el('div', '', this.element);
    this.empty = el('div', 's-note', this.element, 'Break through to Tier 1 to learn your first skill. Skills are used from the buttons at the bottom left.');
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
      onTap(b, () => this.onChoose(d.Id));
    }
  }

  refresh(): void {
    const key = `${this.rank.choosing}|${this.rank.choices().join(',')}|${this.rank.skills.join(',')}`;
    if (key === this.shown) return;
    this.shown = key;
    this.choiceList.replaceChildren();
    this.learnedList.replaceChildren();
    const defs = (ids: readonly SkillId[]) => ids.map((id) => RANK.Skills.find((s) => s.Id === id)!);
    this.choiceHead.style.display = this.rank.choosing ? '' : 'none';
    if (this.rank.choosing) for (const d of defs(this.rank.choices())) this.row(this.choiceList, d, true);
    const learned = defs(this.rank.skills);
    this.learnedHead.style.display = learned.length ? '' : 'none';
    for (const d of learned) this.row(this.learnedList, d, false);
    this.empty.style.display = learned.length || this.rank.choosing ? 'none' : '';
    setText(this.choiceHead, `Tier ${this.rank.tier} breakthrough — choose one new skill`);
  }
}
