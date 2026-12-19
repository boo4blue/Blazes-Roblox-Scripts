// Spirit Servant quests: always one of each kind (defeat creatures in her own body, fly, carry resources to
// the tree). Progress fills as she does it; a full quest waits for the player to claim it (Spirit Essence
// and XP), then the next one of that kind starts, its target and rewards raised by Quests.GrowthPerDone for
// each one done before. Numbers: spiritProgressTuning.json Quests.
import { SPIRIT_QUEST_KINDS, type SpiritProgressTuning, type SpiritQuestDef, type SpiritQuestKind } from '../data/spiritProgressTypes';

export interface SpiritQuestView {
  kind: SpiritQuestKind;
  title: string;
  progress: number;
  target: number;
  essence: number;
  xp: number;
  done: boolean;
}

export interface QuestsSave {
  progress: Partial<Record<SpiritQuestKind, number>>;
  done: Partial<Record<SpiritQuestKind, number>>;
}

export class SpiritQuests {
  private progress = new Map<SpiritQuestKind, number>();
  private done = new Map<SpiritQuestKind, number>();

  constructor(private t: SpiritProgressTuning['Quests']) {}

  private def(k: SpiritQuestKind): SpiritQuestDef {
    return this.t.Kinds.find((q) => q.Kind === k)!;
  }

  private grow(k: SpiritQuestKind): number {
    return 1 + this.t.GrowthPerDone * (this.done.get(k) ?? 0);
  }

  /** Counts toward the quest of kind `k` (stops at its target). */
  add(k: SpiritQuestKind, n: number): void {
    if (!(n > 0) || !Number.isFinite(n)) return;
    const v = this.view(k);
    this.progress.set(k, Math.min(v.target, v.progress + n));
  }

  view(k: SpiritQuestKind): SpiritQuestView {
    const q = this.def(k);
    const g = this.grow(k);
    const target = Math.round(q.Target * g);
    const progress = Math.min(target, this.progress.get(k) ?? 0);
    const amount = q.Unit ? `${target} ${q.Unit}` : `${target}`;
    return { kind: k, title: `${q.Title} · ${amount}`, progress, target, essence: Math.round(q.Essence * g), xp: Math.round(q.Xp * g), done: progress >= target };
  }

  list(): SpiritQuestView[] {
    return SPIRIT_QUEST_KINDS.map((k) => this.view(k));
  }

  /** Claims a full quest: its rewards (null when not done); the next one of that kind starts. */
  claim(k: SpiritQuestKind): { essence: number; xp: number } | null {
    const v = this.view(k);
    if (!v.done) return null;
    this.done.set(k, (this.done.get(k) ?? 0) + 1);
    this.progress.set(k, 0);
    return { essence: v.essence, xp: v.xp };
  }

  /** Quests claimed of kind `k`. */
  completed(k: SpiritQuestKind): number {
    return this.done.get(k) ?? 0;
  }

  toSave(): QuestsSave {
    const progress: QuestsSave['progress'] = {};
    const done: QuestsSave['done'] = {};
    for (const k of SPIRIT_QUEST_KINDS) {
      if (this.progress.get(k)) progress[k] = this.progress.get(k);
      if (this.done.get(k)) done[k] = this.done.get(k);
    }
    return { progress, done };
  }

  restore(s: QuestsSave | undefined): void {
    this.progress.clear();
    this.done.clear();
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
    for (const k of SPIRIT_QUEST_KINDS) {
      const d = s?.done?.[k];
      if (ok(d)) this.done.set(k, Math.floor(d));
      const p = s?.progress?.[k];
      if (ok(p)) this.progress.set(k, p);
    }
  }
}
