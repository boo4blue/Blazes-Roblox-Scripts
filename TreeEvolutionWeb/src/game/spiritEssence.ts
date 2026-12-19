// Spirit Essence: the Spirit Servant's own currency (not the tree's Life Essence). She earns it from her
// kills, from resources she carries to the tree and from her quests; she spends it to evolve and on her
// upgrades. Numbers: spiritProgressTuning.json Essence.
import type { SpiritProgressTuning } from '../data/spiritProgressTypes';

export class SpiritEssence {
  amount = 0;

  constructor(private t: SpiritProgressTuning['Essence']) {}

  add(n: number): number {
    if (!(n > 0) || !Number.isFinite(n)) return 0;
    this.amount += n;
    return n;
  }

  /** False (and nothing spent) when she has too little. */
  spend(n: number): boolean {
    if (!(n >= 0) || this.amount + 1e-9 < n) return false;
    this.amount = Math.max(0, this.amount - n);
    return true;
  }

  /** Essence for a kill of a creature of `level`. */
  forKill(level: number): number {
    return this.t.PerKill + this.t.PerKillLevel * Math.max(0, level);
  }

  /** Essence for `units` of resources brought to the tree. */
  forDelivery(units: number): number {
    return this.t.PerDeliveredUnit * Math.max(0, units);
  }

  restore(n: unknown): void {
    this.amount = typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
  }
}

/** "12.5 Spirit Essence" */
export function essenceText(n: number): string {
  return `${n.toFixed(1)} Spirit Essence`;
}
