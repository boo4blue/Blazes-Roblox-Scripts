// Beast powers (Step 6): powers over friendly creatures. Each can be
//  - learned for Evolution in the Skills tab, once the tree has had a friendly creature (unlocked),
//  - picked instead of a skill at a breakthrough,
//  - given by a quest.
import type { BeastTuning, PowerDef, PowerId } from '../data/beastTypes';
import type { Evolution } from './evolution';

export interface BeastSave {
  learned: PowerId[];
  unlocked: boolean;
}

export type LearnResult = 'ok' | 'known' | 'locked' | 'points';

export class BeastPowers {
  private learned: PowerId[] = [];
  /** True once the tree has had a friendly creature: powers show up for sale. */
  unlocked = false;
  private listeners: (() => void)[] = [];

  constructor(readonly t: BeastTuning) {}

  def(id: PowerId): PowerDef {
    return this.t.Powers.find((p) => p.Id === id)!;
  }

  has(id: PowerId): boolean {
    return this.learned.includes(id);
  }

  get powers(): readonly PowerId[] {
    return this.learned;
  }

  /** Powers not learned yet, in tuning order. */
  unlearned(): PowerId[] {
    // Hidden until the first friendly creature: not offered as a breakthrough pick before that.
    // AlwaysOffered powers can still be bought in the Skills tab before that.
    if (!this.unlocked) return [];
    return this.t.Powers.map((p) => p.Id).filter((id) => !this.has(id));
  }

  /** Returns true when this revealed the powers (the first friendly). */
  noteFriendly(): boolean {
    if (this.unlocked) return false;
    this.unlocked = true;
    this.changed();
    return true;
  }

  /** Buy with Evolution. */
  learn(id: PowerId, evolution: Evolution): LearnResult {
    if (this.has(id)) return 'known';
    if (!this.unlocked && !this.def(id).AlwaysOffered) return 'locked';
    const cost = this.def(id).EvolutionCost;
    if (cost > 0 && !evolution.spend(cost)) return 'points';
    this.learned.push(id);
    this.changed();
    return 'ok';
  }

  /** Free (breakthrough or quest). False when already known. */
  grant(id: PowerId): boolean {
    if (this.has(id) || !this.t.Powers.some((p) => p.Id === id)) return false;
    this.learned.push(id);
    this.changed();
    return true;
  }

  onChange(l: () => void): void {
    this.listeners.push(l);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  toSave(): BeastSave {
    return { learned: [...this.learned], unlocked: this.unlocked };
  }

  restore(s: BeastSave | undefined): void {
    this.learned = [];
    this.unlocked = false;
    if (s) {
      const known = new Set(this.t.Powers.map((p) => p.Id));
      this.learned = Array.isArray(s.learned) ? s.learned.filter((id, i, a) => known.has(id) && a.indexOf(id) === i) : [];
      this.unlocked = !!s.unlocked;
    }
    this.changed();
  }
}
