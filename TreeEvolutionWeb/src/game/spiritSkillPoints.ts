// Spirit Servant skill points: Points.PerLevel per level above her start level, spent on Health, Power,
// Defense, Speed, Fly speed and Dash (spiritProgressTuning.json Points). Points earned are worked out from
// her level, so only the points spent are saved. Auto: each free point goes to the stat with the fewest
// points (list order breaks ties), now and on every level up.
import { SPIRIT_STAT_IDS, type SpiritProgressTuning, type SpiritStatDef, type SpiritStatId } from '../data/spiritProgressTypes';

export interface PointsSave {
  spent: Partial<Record<SpiritStatId, number>>;
  auto: boolean;
}

export class SpiritSkillPoints {
  private spent = new Map<SpiritStatId, number>();
  auto = false;

  constructor(
    private t: SpiritProgressTuning['Points'],
    private startLevel: number,
  ) {}

  def(id: SpiritStatId): SpiritStatDef {
    return this.t.Stats.find((s) => s.Id === id)!;
  }

  points(id: SpiritStatId): number {
    return this.spent.get(id) ?? 0;
  }

  earned(level: number): number {
    return Math.max(0, level - this.startLevel) * this.t.PerLevel;
  }

  free(level: number): number {
    let used = 0;
    for (const v of this.spent.values()) used += v;
    return Math.max(0, this.earned(level) - used);
  }

  /** '' when a point can go into `id`; `defense` is the defense she has now (it stops at MaxDefense). */
  block(id: SpiritStatId, level: number, defense: number): string {
    if (this.free(level) <= 0) return 'No free points: they come with each level';
    if (this.points(id) >= (this.def(id).MaxPoints ?? Infinity)) return 'At its most';
    if (id === 'defense' && defense >= this.t.MaxDefense - 1e-9) return `Defense is at its most (${Math.round(this.t.MaxDefense * 100)}%)`;
    return '';
  }

  spend(id: SpiritStatId, level: number, defense: number): string {
    const why = this.block(id, level, defense);
    if (why) return why;
    this.spent.set(id, this.points(id) + 1);
    return '';
  }

  /** Auto: puts every free point where she has the fewest; `defense` gives her defense now. */
  autoSpend(level: number, defense: () => number): number {
    if (!this.auto) return 0;
    let n = 0;
    while (this.free(level) > 0) {
      const open = SPIRIT_STAT_IDS.filter((id) => !this.block(id, level, defense()));
      if (!open.length) break;
      open.sort((a, b) => this.points(a) - this.points(b));
      this.spent.set(open[0], this.points(open[0]) + 1);
      n++;
    }
    return n;
  }

  /** Multiplier from points (health, power, speed, fly, dash): 1 + PerPoint × points. */
  scale(id: SpiritStatId): number {
    return 1 + this.def(id).PerPoint * this.points(id);
  }

  /** Defense points as a fraction added to her defense. */
  defenseBonus(): number {
    return this.def('defense').PerPoint * this.points('defense');
  }

  toSave(): PointsSave {
    const spent: PointsSave['spent'] = {};
    for (const [k, v] of this.spent) if (v > 0) spent[k] = v;
    return { spent, auto: this.auto };
  }

  restore(s: PointsSave | undefined): void {
    this.spent.clear();
    this.auto = !!s?.auto;
    for (const id of SPIRIT_STAT_IDS) {
      const v = s?.spent?.[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) this.spent.set(id, Math.min(Math.floor(v), this.def(id).MaxPoints ?? Infinity));
    }
  }
}
