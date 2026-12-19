// Spirit Servant forms: she evolves one form at a time at set levels, paid with Spirit Essence
// (spiritProgressTuning.json Forms). Each form multiplies her stats and changes her look (aura colour and
// size, body size); her model stays the same. Forms are never lost.
import type { SpiritFormDef, SpiritProgressTuning } from '../data/spiritProgressTypes';

export class SpiritForms {
  /** Index into Forms (0 = her starting form). */
  index = 0;

  constructor(private t: SpiritProgressTuning['Forms']) {}

  get current(): SpiritFormDef {
    return this.t[this.index];
  }

  /** The next form (null at the last one). */
  get next(): SpiritFormDef | null {
    return this.t[this.index + 1] ?? null;
  }

  all(): SpiritFormDef[] {
    return this.t;
  }

  /** '' when she can evolve now. */
  block(level: number, essence: number): string {
    const n = this.next;
    if (!n) return 'She is in her last form';
    if (level < n.Level) return `Needs Lv ${n.Level} (now ${level})`;
    if (essence + 1e-9 < n.Cost) return `Needs ${n.Cost} Spirit Essence (has ${essence.toFixed(1)})`;
    return '';
  }

  /** Moves to the next form (the caller pays). */
  advance(): SpiritFormDef {
    this.index = Math.min(this.t.length - 1, this.index + 1);
    return this.current;
  }

  restore(i: unknown): void {
    this.index = typeof i === 'number' && Number.isInteger(i) ? Math.max(0, Math.min(this.t.length - 1, i)) : 0;
  }
}
