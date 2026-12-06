// Evolution points ledger: earned from each dawn, kills and absorbing remains; spent on tree
// upgrades; quest rewards pay into it too. Gain listeners get the amount and why it was gained.
export type EvolutionReason = 'dawn' | 'kill' | 'absorb' | 'quest';

export class Evolution {
  private value = 0;
  private listeners: ((amount: number, reason: EvolutionReason) => void)[] = [];

  get points(): number {
    return this.value;
  }

  add(amount: number, reason: EvolutionReason): void {
    if (!(amount > 0)) return;
    this.value += amount;
    for (const l of this.listeners) l(amount, reason);
  }

  /** Spends if there are enough points (with a tiny tolerance for float dust). */
  spend(amount: number): boolean {
    if (!(amount > 0) || this.value + 1e-9 < amount) return false;
    this.value = Math.max(0, this.value - amount);
    return true;
  }

  onGain(listener: (amount: number, reason: EvolutionReason) => void): void {
    this.listeners.push(listener);
  }

  restore(points: number): void {
    if (Number.isFinite(points) && points >= 0) this.value = points;
  }
}
