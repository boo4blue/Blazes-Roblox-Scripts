// "Status" tab of the Tree Status sheet: race, title, Tier rank, lifespan (bar + numbers),
// Evolution, innate talent, root / branch counts, the live stats, lives (rebirths + Legacy), and the
// breakthrough and rebirth buttons.
import type { TreeForm } from '../game/treeForm';
import type { TreeMutations } from '../game/mutations';
import type { DataStore } from '../data/dataStore';
import { RANK, tierDef } from '../data/rankTypes';
import { rootReachM, type TreeContext } from '../game/actionEvaluator';
import { formatPoints } from '../game/creatureStats';
import type { DayNightClock } from '../game/dayNight';
import { formatLife, type LifeState } from '../game/lifespan';
import type { ManaSense } from '../game/manaSense';
import type { TreeRank } from '../game/treeRank';
import type { Rebirths } from '../game/rebirth';
import type { QuestLog } from '../game/quests';
import { el, onTap, setText } from './dom';

import type { BeastPowers } from '../game/beastPowers';

import type { TreeSpecies } from '../game/species';
import type { EvolutionMaterials } from '../game/evolutionMaterials';
import type { PlayRecord } from '../game/playRecord';
export interface StatusSource {
  tree(): TreeContext;
  rank: TreeRank;
  rebirths: Rebirths;
  quests: QuestLog;
  life(): LifeState;
  limbCounts(): { roots: number; branches: number };
  /** Step 6: beast powers (Skills tab). */
  beast: BeastPowers;
  /** Advanced Tree Evolution (Evolution tab). */
  species: TreeSpecies;
  materials: EvolutionMaterials;
  mutations: TreeMutations;
  record: PlayRecord;
  /** Part 5: the tree's current form (Evolution summary). */
  form(): TreeForm;
  /** Mana Sense (Skills tab card, Quests tab unlock quest). */
  manaSense?: ManaSense;
}

export class StatusOverview {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private race: HTMLElement;
  private rank: HTMLElement;
  private life: HTMLElement;
  private lifeFill: HTMLElement;
  private lifeNote: HTMLElement;
  private points: HTMLElement;
  private day: HTMLElement;
  private limbs: HTMLElement;
  private stats: HTMLElement;
  private btTitle: HTMLElement;
  private btNote: HTMLElement;
  private btButton: HTMLButtonElement;
  private lives: HTMLElement;
  private rbNote: HTMLElement;
  private rbButton: HTMLButtonElement;

  constructor(parent: HTMLElement, private data: DataStore, private clock: DayNightClock, private src: StatusSource, onBreakthrough: () => void, onRebirth: () => void) {
    this.element = el('div', 'st-body', parent);
    const info = el('div', 'st-info', this.element);
    const line = (label: string) => {
      const row = el('div', 'st-line', info);
      el('div', 'st-key', row, label);
      return el('div', 'st-val', row);
    };
    this.race = line('Race');
    this.title = line('Title');
    this.rank = line('Rank');
    const lifeRow = el('div', 'st-line', info);
    el('div', 'st-key', lifeRow, 'Life');
    this.life = el('div', 'st-val st-life-val', lifeRow);
    const bar = el('div', 'st-bar', lifeRow);
    this.lifeFill = el('div', 'st-bar-fill', bar);
    this.lifeNote = el('div', 's-note st-life-note', info);
    this.points = line('Evolution');
    this.day = line('Day');
    const talent = line('Talent');
    setText(talent, `${RANK.Talent.Name} — ${RANK.Talent.Description}`);
    talent.classList.add('st-wrap');
    talent.parentElement!.classList.add('st-line-tall');
    this.limbs = line('Body');
    this.lives = line('Lives');
    this.stats = el('div', 's-note', info);
    const ev = data.tuning.Evolution;
    el('div', 's-note', info, `Earn Evolution: +${formatPoints(ev.PointsPerDay)} each sunrise · kills and remains pay by monster level`);

    const row = el('div', 'st-row', this.element);
    const mid = el('div', 'st-mid', row);
    this.btTitle = el('div', 'st-title', mid);
    this.btNote = el('div', 'st-effect', mid);
    this.btButton = el('button', 'pill st-buy', row) as HTMLButtonElement;
    this.btButton.id = 'breakthrough';
    onTap(this.btButton, onBreakthrough);

    const rb = el('div', 'st-row', this.element);
    const rbMid = el('div', 'st-mid', rb);
    el('div', 'st-title', rbMid, 'Rebirth');
    this.rbNote = el('div', 'st-effect st-wrap', rbMid);
    this.rbButton = el('button', 'pill st-buy', rb, 'Rebirth…') as HTMLButtonElement;
    this.rbButton.id = 'rebirth-open';
    onTap(this.rbButton, onRebirth);
  }

  refresh(): void {
    const tree = this.src.tree();
    const rank = this.src.rank;
    const d = rank.def;
    setText(this.title, d.Title);
    setText(this.rank, `Tier ${rank.tier} · ${d.Name}`);
    const life = this.src.life();
    setText(this.life, formatLife(life));
    this.lifeFill.style.width = `${Math.min(life.age / life.cap, 1) * 100}%`;
    this.lifeFill.classList.toggle('warn', life.withered || life.warning);
    setText(
      this.lifeNote,
      life.withered
        ? `Your lifespan is spent: the tree withers (Nature Energy regen much lower) and dies in ${life.graceLeft.toFixed(1)} years unless you break through.`
        : life.warning
          ? `Only ${life.left.toFixed(1)} years left — break through to extend your life.`
          : `1 day = ${RANK.Lifespan.YearsPerDay} year · a breakthrough raises your lifespan`,
    );
    this.lifeNote.classList.toggle('warn', life.withered || life.warning);
    setText(this.race, this.src.species.current ? `${RANK.Race} · ${this.src.species.current.Name}` : RANK.Race);
    setText(this.points, formatPoints(tree.evolution.points));
    setText(this.day, `${this.clock.dayNumber} · ${this.clock.isDay ? 'day' : 'night'}`);
    const c = this.src.limbCounts();
    setText(this.limbs, `Roots ×${c.roots} · Branches ×${c.branches}`);
    const rbs = this.src.rebirths;
    setText(this.lives, rbs.count > 0 ? `Reborn ×${rbs.count} · Legacy ${rbs.legacy}` : 'First life');
    const canRebirth = rbs.canChoose(rank.tier);
    setText(
      this.rbNote,
      canRebirth
        ? 'Start a new life as a sapling and keep one thing: a Legacy bonus, part of your Evolution, or a skill.'
        : `Unlocks at Tier ${RANK.Rebirth.MinTier}. If your life runs out, rebirth is forced.`,
    );
    this.rbButton.classList.toggle('disabled', !canRebirth);
    this.rbButton.setAttribute('aria-disabled', String(!canRebirth));
    const up = tree.upgrades;
    const attack = (this.data.findAction('attack')?.Damage ?? 0) + up.bonus('AttackDamage');
    const regen = this.data.resource('NatureEnergy').RegenPerSecond * (1 + up.bonus('EnergyRegen'));
    const cap = this.data.resource('NatureEnergy').Capacity + up.bonus('Capacity');
    setText(this.stats, `Root reach ${rootReachM(this.data, tree).toFixed(1)} m · Attack ${attack.toFixed(2)} · Energy +${Math.max(regen, 0).toFixed(2)}/s · Storage ${Math.round(cap)}`);

    if (rank.isMax) {
      setText(this.btTitle, 'Highest tier reached');
      setText(this.btNote, `Lifespan ${d.LifespanYears} years`);
      setText(this.btButton, 'Max');
    } else {
      const next = tierDef(RANK, rank.tier + 1);
      setText(this.btTitle, `Break through to Tier ${next.Tier} · ${next.Name}`);
      const extra = `${next.SkillChoices > 0 ? ' · new skill' : ''}${next.Tier <= 2 ? ' · species pick' : ''}`;
      const block = rank.check(tree.evolution);
      setText(
        this.btNote,
        rank.choosing ? 'Choose your new skill first (Skills tab)' : block === 'species' ? 'Choose your species first (Evolution tab)' : `Life ${d.LifespanYears} → ${next.LifespanYears} yrs · stronger${extra}`,
      );
      setText(this.btButton, `Break through ${formatPoints(rank.nextCost)}`);
    }
    const can = rank.check(tree.evolution) === 'ok';
    this.btButton.classList.toggle('disabled', !can);
    this.btButton.setAttribute('aria-disabled', String(!can));
  }
}
