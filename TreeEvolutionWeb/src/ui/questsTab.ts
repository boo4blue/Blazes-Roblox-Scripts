// "Quests" tab of the Tree Status sheet: the current main quest and today's daily quests, each with
// progress (bar + numbers) and its reward. Dailies need an Accept tap; rewards pay automatically.
import { BEAST } from '../data/beastTypes';
import type { DataStore } from '../data/dataStore';
import type { QuestDef } from '../data/questTypes';
import { formatPoints } from '../game/creatureStats';
import type { ManaSense } from '../game/manaSense';
import { formatProgress, type QuestLog, type QuestView } from '../game/quests';
import { el, onTap, setText } from './dom';

export function rewardText(data: DataStore, def: QuestDef): string {
  const parts: string[] = [];
  if (def.Reward.Evolution > 0) parts.push(`Evolution +${formatPoints(def.Reward.Evolution)}`);
  for (const r of def.Reward.Resources) parts.push(`${data.resource(r.Resource).DisplayName} +${r.Amount}`);
  if (def.Reward.Power) parts.push(`Power: ${BEAST.Powers.find((p) => p.Id === def.Reward.Power)?.Name ?? def.Reward.Power}`);
  return parts.length ? `Reward: ${parts.join(' · ')}` : '';
}

interface Card {
  root: HTMLElement;
  title: HTMLElement;
  desc: HTMLElement;
  fill: HTMLElement;
  count: HTMLElement;
  reward: HTMLElement;
  button: HTMLButtonElement;
  id: string;
}

export class QuestsTab {
  readonly element: HTMLElement;
  private mainHead: HTMLElement;
  private main: Card;
  private finished: HTMLElement;
  private dailies: Card[] = [];
  private dailyList: HTMLElement;
  private dailyNote: HTMLElement;
  private senseHead: HTMLElement;
  private senseCard: Card;

  constructor(parent: HTMLElement, private data: DataStore, private log: QuestLog, private onAccept: (id: string) => void, private sense?: ManaSense) {
    this.element = el('div', 'st-body', parent);
    this.mainHead = el('div', 'st-section', this.element, 'Main quest');
    this.main = this.card(this.element, false);
    this.finished = el('div', 's-note', this.element, 'Every main quest is complete.');
    // Mana Sense's unlock quest (game/manaSense.ts): always counting, gone once done.
    this.senseHead = el('div', 'st-section', this.element, 'Skill quest');
    this.senseCard = this.card(this.element, false);
    el('div', 'st-section', this.element, 'Daily quests');
    this.dailyList = el('div', '', this.element);
    this.dailyNote = el('div', 's-note', this.element, 'New daily quests arrive at every sunrise. Accept one to start counting.');
  }

  private card(parent: HTMLElement, daily: boolean): Card {
    const root = el('div', 'st-row quest-card', parent);
    const mid = el('div', 'st-mid', root);
    const title = el('div', 'st-title', mid);
    const desc = el('div', 'st-effect st-wrap', mid);
    const prog = el('div', 'quest-prog', mid);
    const bar = el('div', 'st-bar', prog);
    const fill = el('div', 'st-bar-fill', bar);
    const count = el('div', 'quest-count', prog);
    const reward = el('div', 'st-effect quest-reward', mid);
    const button = el('button', 'pill st-buy', root, 'Accept') as HTMLButtonElement;
    const card: Card = { root, title, desc, fill, count, reward, button, id: '' };
    if (daily) onTap(button, () => card.id && this.onAccept(card.id));
    else button.style.display = 'none';
    return card;
  }

  private fillCard(c: Card, q: QuestView): void {
    c.id = q.def.Id;
    c.root.dataset.quest = q.def.Id;
    setText(c.title, q.def.Title);
    setText(c.desc, q.def.Description);
    c.fill.style.width = `${Math.min(q.progress / q.count, 1) * 100}%`;
    setText(c.count, q.done ? 'Done ✓' : formatProgress(q));
    setText(c.reward, rewardText(this.data, q.def));
    if (q.kind === 'daily') {
      setText(c.button, q.done ? 'Done' : q.accepted ? 'Active' : 'Accept');
      const can = !q.accepted && !q.done;
      c.button.classList.toggle('disabled', !can);
      c.button.setAttribute('aria-disabled', String(!can));
    }
    c.root.classList.toggle('done', q.done);
  }

  refresh(): void {
    const m = this.log.main();
    setText(this.mainHead, m ? `Main quest ${this.log.mainNumber} / ${this.log.t.Main.length}` : 'Main quests');
    this.main.root.style.display = m ? '' : 'none';
    this.finished.style.display = m ? 'none' : '';
    if (m) this.fillCard(this.main, m);
    const ds = this.log.dailyViews();
    while (this.dailies.length < ds.length) this.dailies.push(this.card(this.dailyList, true));
    this.dailies.forEach((c, i) => {
      c.root.style.display = ds[i] ? '' : 'none';
      if (ds[i]) this.fillCard(c, ds[i]);
    });
    this.dailyNote.style.display = '';
    const s = this.sense;
    const open = !!s && !s.questDone;
    this.senseHead.style.display = open ? '' : 'none';
    this.senseCard.root.style.display = open ? '' : 'none';
    if (s && open) {
      const q = s.t.Quest;
      const c = this.senseCard;
      c.id = q.Id;
      c.root.dataset.quest = q.Id;
      setText(c.title, q.Title);
      setText(c.desc, `${q.Description} (${q.Count} Mana)`);
      c.fill.style.width = `${Math.min(s.progress / q.Count, 1) * 100}%`;
      setText(c.count, `${Math.min(Math.floor(s.progress + 1e-6), q.Count)} / ${q.Count}`);
      setText(c.reward, 'Reward: reveals the Mana Sense skill (Skills tab)');
    }
  }
}
