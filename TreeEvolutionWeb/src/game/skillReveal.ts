// Which active skills the tree knows exist. Each skill's Reveal rule (rankTuning.json) says when it
// shows up: always, at a Tier, or after doing something related often enough (e.g. hitting creatures).
// Hidden skills are invisible everywhere (Skills tab, breakthrough picks). Once revealed a skill stays
// revealed, also across a rebirth: the save keeps it apart from the rank.
import type { RankTuning, RevealEvent, SkillDef, SkillId } from '../data/rankTypes';

export interface RevealSave {
  counts: Partial<Record<RevealEvent, number>>;
  seen: SkillId[];
}

export class SkillReveal {
  private counts: Partial<Record<RevealEvent, number>> = {};
  /** Revealed and already announced. */
  private seen = new Set<SkillId>();

  constructor(
    private t: RankTuning,
    private tier: () => number,
    private learned: (id: SkillId) => boolean,
  ) {}

  private def(id: SkillId): SkillDef | undefined {
    return this.t.Skills.find((s) => s.Id === id);
  }

  /** The skill's rule is met right now. */
  private met(d: SkillDef): boolean {
    const r = d.Reveal;
    switch (r.Kind) {
      case 'always':
        return true;
      case 'tier':
        return this.tier() >= r.Tier;
      case 'event':
        return (this.counts[r.Event] ?? 0) >= r.Count;
    }
  }

  isRevealed(id: SkillId): boolean {
    const d = this.def(id);
    return !!d && (this.seen.has(id) || this.learned(id) || this.met(d));
  }

  /** Times an event was counted (for tests / debugging). */
  count(e: RevealEvent): number {
    return this.counts[e] ?? 0;
  }

  /** Counts one event; returns the skills it newly revealed. */
  note(e: RevealEvent, n = 1): SkillId[] {
    this.counts[e] = (this.counts[e] ?? 0) + n;
    return this.update();
  }

  /**
   * Marks every skill whose rule is met as seen; returns those newly revealed (to announce).
   * Learned skills are marked silently: the player already has them.
   */
  update(): SkillId[] {
    const fresh: SkillId[] = [];
    for (const d of this.t.Skills) {
      if (this.seen.has(d.Id)) continue;
      if (this.learned(d.Id)) this.seen.add(d.Id);
      else if (this.met(d)) {
        this.seen.add(d.Id);
        fresh.push(d.Id);
      }
    }
    return fresh;
  }

  toSave(): RevealSave {
    return { counts: { ...this.counts }, seen: [...this.seen] };
  }

  restore(s: RevealSave | undefined): void {
    this.counts = {};
    this.seen.clear();
    if (!s) return;
    for (const [k, v] of Object.entries(s.counts ?? {})) if (Number.isFinite(v) && (v as number) > 0) this.counts[k as RevealEvent] = v as number;
    for (const id of Array.isArray(s.seen) ? s.seen : []) if (this.def(id)) this.seen.add(id);
  }
}
