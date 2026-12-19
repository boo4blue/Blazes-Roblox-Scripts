// Mana Sense: the tree's own reading of monsters. Hidden until its quest is done (absorb Quest.Count Mana), then
// learned in the Skills tab for EvolutionCost and toggled from the skill bar. While on, in the tree's own view,
// every living monster gets a two-line label: name, level, power and distance, then HP / MP / ST with numbers.
// It reads a monster when either
//  - the camera shows it and it is within range() m of the trunk (range grows with the range level), or
//  - it is within LimbRadius m (flat distance) of any point of a root or branch — shown even off screen, pinned.
// Colour = strength against the tree's power level (Spirit Eyes' thresholds and colours). Numbers:
// manaSenseTuning.json. Labels: ui/manaSenseLabels.ts.
import { SPIRIT_EYES } from '../data/spiritEyesTypes';
import type { ManaSenseTuning } from '../data/manaSenseTypes';
import type { Interactable } from './interactable';
import { toneFor } from './spiritEyes';

export interface SenseMark {
  it: Interactable;
  /** "Mire Toad Lv 4 · Power 86 · 23 m" */
  title: string;
  /** "HP 30 / 40 · MP 5 / 10 · ST 20 / 20" */
  stats: string;
  color: string;
  distance: number;
  /** Felt through a root or branch: shown even off screen (pinned to the edge). */
  pinned: boolean;
}

export interface SenseVitals {
  hp: number;
  maxHp: number;
  defense: number;
  mp: number;
  maxMp: number;
  st: number;
  maxSt: number;
}

export interface SenseScanInput {
  all: readonly Interactable[];
  trunk: { x: number; z: number };
  /** The tree's power level (strength colours). */
  viewerLevel: number;
  /** In front of the camera and inside the screen. */
  onScreen(it: Interactable): boolean;
  /** Each root / branch as its points (flat x, z used). */
  limbs: readonly (readonly { x: number; z: number }[])[];
  vitals(it: Interactable): SenseVitals;
  /** Not labelled (e.g. the body the spirit holds). */
  skip?(it: Interactable): boolean;
}

export interface ManaSenseSave {
  progress: number;
  learned: boolean;
  level: number;
  on: boolean;
}

export type SenseLearnResult = 'ok' | 'hidden' | 'known' | 'points';

const n0 = (v: number) => Math.round(v).toString();

export function sensePower(v: SenseVitals, level: number, p: ManaSenseTuning['Power']): number {
  const ehp = v.maxHp / Math.max(1e-6, 1 - Math.min(v.defense, 0.999));
  return Math.round(p.Health * ehp + p.Mana * v.maxMp + p.Stamina * v.maxSt + p.Level * level);
}

/** Flat distance from (x, z) to the nearest point of any limb, or Infinity. */
export function nearestLimb(x: number, z: number, limbs: SenseScanInput['limbs'], within: number): number {
  let best = Infinity;
  for (const pts of limbs) {
    for (const q of pts) {
      const dx = q.x - x;
      if (dx > within || dx < -within) continue;
      const dz = q.z - z;
      if (dz > within || dz < -within) continue;
      const d = Math.hypot(dx, dz);
      if (d < best) best = d;
    }
  }
  return best;
}

export class ManaSense {
  private progressValue = 0;
  private learnedValue = false;
  private levelValue = 0;
  private on = false;

  constructor(readonly t: ManaSenseTuning) {}

  get progress(): number {
    return this.progressValue;
  }

  /** The unlock quest is done: the skill shows in the Skills tab. */
  get questDone(): boolean {
    return this.progressValue + 1e-9 >= this.t.Quest.Count;
  }

  get learned(): boolean {
    return this.learnedValue;
  }

  /** Range level (1 once learned). */
  get level(): number {
    return this.levelValue;
  }

  get active(): boolean {
    return this.on && this.learnedValue;
  }

  range(): number {
    return this.levelValue >= 1 ? this.t.BaseRange + this.t.RangePerLevel * (this.levelValue - 1) : 0;
  }

  /** Counts absorbed Mana toward the quest; true when this finished it. */
  noteMana(amount: number): boolean {
    if (this.questDone || !(amount > 0)) return false;
    this.progressValue = Math.min(this.t.Quest.Count, this.progressValue + amount);
    return this.questDone;
  }

  learnCheck(points: number): SenseLearnResult {
    if (!this.questDone) return 'hidden';
    if (this.learnedValue) return 'known';
    return points + 1e-9 >= this.t.EvolutionCost ? 'ok' : 'points';
  }

  /** spend: takes Evolution, false when short. */
  learn(points: number, spend: (n: number) => boolean): SenseLearnResult {
    const r = this.learnCheck(points);
    if (r !== 'ok') return r;
    if (this.t.EvolutionCost > 0 && !spend(this.t.EvolutionCost)) return 'points';
    this.learnedValue = true;
    this.levelValue = 1;
    this.on = true;
    return 'ok';
  }

  /** Evolution for the next range level. */
  upgradeCost(): number {
    return this.t.UpgradeBaseCost * Math.pow(this.t.UpgradeCostGrowth, Math.max(0, this.levelValue - 1));
  }

  upgrade(spend: (n: number) => boolean): boolean {
    if (!this.learnedValue || !spend(this.upgradeCost())) return false;
    this.levelValue++;
    return true;
  }

  /** '' when it can be toggled. */
  block(): string {
    return this.learnedValue ? '' : this.questDone ? 'Learn Mana Sense in the Skills tab' : 'Finish the quest "' + this.t.Quest.Title + '"';
  }

  /** Turns it on / off; the toast text. */
  toggle(): string {
    const why = this.block();
    if (why) return why;
    this.on = !this.on;
    return this.on ? `Mana Sense on: sees ${n0(this.range())} m · feels ${n0(this.t.LimbRadius)} m around roots and branches` : 'Mana Sense off';
  }

  /** What it reads now, nearest to the trunk first (empty when off). */
  scan(s: SenseScanInput): SenseMark[] {
    if (!this.active) return [];
    const range = this.range();
    const marks: SenseMark[] = [];
    for (const it of s.all) {
      if (!it.isAvailable() || !it.isCreatureForm() || it.getHealth() <= 0 || s.skip?.(it)) continue;
      const [x, , z] = it.origin();
      const d = it.horizontalDistanceFrom(s.trunk.x, s.trunk.z);
      const felt = nearestLimb(x, z, s.limbs, this.t.LimbRadius) <= this.t.LimbRadius;
      if (!felt && !(d <= range && s.onScreen(it))) continue;
      const lv = it.getLevel();
      const v = s.vitals(it);
      const name = it.definition?.DisplayName ?? it.id;
      const tone = toneFor(lv, s.viewerLevel, SPIRIT_EYES);
      const c = SPIRIT_EYES.Colors;
      marks.push({
        it,
        title: `${name} Lv ${lv} · Power ${sensePower(v, lv, this.t.Power)} · ${n0(d)} m`,
        stats: `HP ${n0(v.hp)} / ${n0(v.maxHp)} · MP ${n0(v.mp)} / ${n0(v.maxMp)} · ST ${n0(v.st)} / ${n0(v.maxSt)}`,
        color: tone === 'stronger' ? c.Stronger : tone === 'weaker' ? c.Weaker : c.Even,
        distance: d,
        pinned: felt,
      });
    }
    marks.sort((a, b) => a.distance - b.distance || a.it.index - b.it.index);
    return marks.slice(0, this.t.MaxLabels);
  }

  toSave(): ManaSenseSave {
    return { progress: this.progressValue, learned: this.learnedValue, level: this.levelValue, on: this.on };
  }

  restore(s: ManaSenseSave | undefined): void {
    this.progressValue = Number.isFinite(s?.progress) ? Math.max(0, Math.min(this.t.Quest.Count, s!.progress)) : 0;
    this.learnedValue = !!s?.learned && this.questDone;
    this.levelValue = this.learnedValue ? Math.max(1, Math.round(Number.isFinite(s?.level) ? s!.level : 1)) : 0;
    this.on = this.learnedValue && !!s?.on;
  }
}
