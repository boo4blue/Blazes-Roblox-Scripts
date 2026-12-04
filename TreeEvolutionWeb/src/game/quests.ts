// Quest log: the main quest chain (always active, one quest at a time) and the daily quests (rolled
// each sunrise; a daily only counts once accepted). Progress comes from quest events; a finished
// quest pays its reward at once (no claim step) and the next main quest starts.
import type { QuestDef, QuestTuning } from '../data/questTypes';
import type { QuestEvent } from './questEvents';

export interface QuestView {
  def: QuestDef;
  kind: 'main' | 'daily';
  progress: number;
  count: number;
  accepted: boolean;
  done: boolean;
}

export type QuestNoticeKind = 'new' | 'progress' | 'complete';

export interface QuestHooks {
  reward(def: QuestDef): void;
  notice(kind: QuestNoticeKind, q: QuestView): void;
  hasSkill(): boolean;
  tier(): number;
}

interface DailyState {
  id: string;
  accepted: boolean;
  progress: number;
  done: boolean;
}

export interface QuestSave {
  mainIndex: number;
  /** Id of the current main quest (absent in older saves, and when the chain is finished). */
  mainId?: string;
  mainProgress: number;
  dailies: DailyState[];
}

/** "3 / 10" — metres and resources are shown as whole numbers, never above the goal. */
export function formatProgress(q: QuestView): string {
  return `${Math.min(Math.floor(q.progress + 1e-6), q.count)} / ${q.count}`;
}

/** Applies one event to a quest's progress; returns the new value (unchanged when it does not match). */
export function applyEvent(def: QuestDef, progress: number, e: QuestEvent): number {
  const o = def.Objective;
  if (e.type !== o.Type) return progress;
  switch (e.type) {
    case 'kill':
      return e.target === o.Target ? progress + 1 : progress;
    case 'absorb':
      return e.resource === o.Target ? progress + e.amount : progress;
    case 'grow':
      return e.kind === o.Target ? progress + e.metres : progress;
    case 'tier':
      return Math.max(progress, e.tier);
    default:
      return progress + 1;
  }
}

export class QuestLog {
  private mainIndex = 0;
  private mainProgress = 0;
  private dailies: DailyState[] = [];

  constructor(
    readonly t: QuestTuning,
    private hooks: QuestHooks,
    private rand: () => number = Math.random,
  ) {}

  get mainDone(): boolean {
    return this.mainIndex >= this.t.Main.length;
  }

  main(): QuestView | null {
    const def = this.t.Main[this.mainIndex];
    return def ? { def, kind: 'main', progress: this.mainProgress, count: def.Objective.Count, accepted: true, done: false } : null;
  }

  dailyViews(): QuestView[] {
    return this.dailies.flatMap((d) => {
      const def = this.t.Daily.find((x) => x.Id === d.id);
      return def ? [{ def, kind: 'daily' as const, progress: d.progress, count: def.Objective.Count, accepted: d.accepted, done: d.done }] : [];
    });
  }

  get mainNumber(): number {
    return Math.min(this.mainIndex + 1, this.t.Main.length);
  }

  /** Call once a new game begins (no save): first main quest and the first dailies. */
  begin(): void {
    this.announceMain(); // the main quest is announced first
    this.rollDailies();
  }

  /** New daily quests (replacing the old ones, finished or not). Called at each sunrise. */
  rollDailies(): void {
    const pool = this.t.Daily.filter((d) => !d.NeedsSkill || this.hooks.hasSkill());
    const picked: DailyState[] = [];
    while (picked.length < this.t.DailyCount && pool.length) {
      const i = Math.min(Math.floor(this.rand() * pool.length), pool.length - 1);
      picked.push({ id: pool[i].Id, accepted: false, progress: 0, done: false });
      pool.splice(i, 1);
    }
    this.dailies = picked;
    for (const v of this.dailyViews()) this.hooks.notice('new', v);
  }

  accept(id: string): boolean {
    const d = this.dailies.find((x) => x.id === id);
    if (!d || d.accepted || d.done) return false;
    d.accepted = true;
    return true;
  }

  handle(e: QuestEvent): void {
    const main = this.main();
    if (main) {
      const next = applyEvent(main.def, this.mainProgress, e);
      if (next !== this.mainProgress) {
        this.mainProgress = next;
        if (next + 1e-9 >= main.count) this.completeMain();
        else this.hooks.notice('progress', this.main()!);
      }
    }
    for (const d of this.dailies) {
      if (!d.accepted || d.done) continue;
      const def = this.t.Daily.find((x) => x.Id === d.id);
      if (!def) continue;
      const next = applyEvent(def, d.progress, e);
      if (next === d.progress) continue;
      d.progress = next;
      const view = (): QuestView => ({ def, kind: 'daily', progress: d.progress, count: def.Objective.Count, accepted: true, done: d.done });
      if (next + 1e-9 >= def.Objective.Count) {
        d.done = true;
        this.hooks.reward(def);
        this.hooks.notice('complete', view());
      } else this.hooks.notice('progress', view());
    }
  }

  private completeMain(): void {
    const def = this.t.Main[this.mainIndex];
    this.hooks.reward(def);
    this.hooks.notice('complete', { def, kind: 'main', progress: def.Objective.Count, count: def.Objective.Count, accepted: true, done: true });
    this.mainIndex++;
    this.mainProgress = 0;
    this.announceMain();
  }

  /** Shows the current main quest; a "reach Tier N" quest already met completes at once. */
  private announceMain(): void {
    const m = this.main();
    if (!m) return;
    if (m.def.Objective.Type === 'tier' && this.hooks.tier() >= m.count) {
      this.mainProgress = m.count;
      this.completeMain();
      return;
    }
    this.hooks.notice('new', m);
  }

  toSave(): QuestSave {
    return { mainIndex: this.mainIndex, mainId: this.t.Main[this.mainIndex]?.Id, mainProgress: this.mainProgress, dailies: this.dailies.map((d) => ({ ...d })) };
  }

  /** Main quest index for a save: by id when it has one, else through the old chain order. */
  private restoreIndex(s: QuestSave): number {
    const main = this.t.Main;
    const byId = s.mainId ? main.findIndex((d) => d.Id === s.mainId) : -1;
    if (byId >= 0) return byId;
    const old = Math.max(Math.round(s.mainIndex), 0);
    const legacy = this.t.LegacyMainOrder ?? [];
    if (!s.mainId && legacy.length) {
      if (old >= legacy.length) return main.length;
      const i = main.findIndex((d) => d.Id === legacy[old]);
      if (i >= 0) return i;
    }
    return Math.min(old, main.length);
  }

  /** Restores a save; returns false when there was nothing valid to restore. */
  restore(s: QuestSave | undefined): boolean {
    if (!s || !Number.isFinite(s.mainIndex)) return false;
    this.mainIndex = this.restoreIndex(s);
    this.mainProgress = Number.isFinite(s.mainProgress) ? Math.max(0, s.mainProgress) : 0;
    this.dailies = (Array.isArray(s.dailies) ? s.dailies : [])
      .filter((d) => this.t.Daily.some((x) => x.Id === d.id))
      .map((d) => ({ id: d.id, accepted: !!d.accepted, progress: Number.isFinite(d.progress) ? Math.max(0, d.progress) : 0, done: !!d.done }));
    return true;
  }
}
