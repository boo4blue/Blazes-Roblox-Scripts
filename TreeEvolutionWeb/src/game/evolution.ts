// Evolution points ledger: earned from each dawn, kills and absorbing remains. Spending comes in a
// later step, so for now it only grows. Listeners get the amount and why it was gained.
export type EvolutionReason = 'dawn' | 'kill' | 'absorb';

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

  onGain(listener: (amount: number, reason: EvolutionReason) => void): void {
    this.listeners.push(listener);
  }

  restore(points: number): void {
    if (Number.isFinite(points) && points >= 0) this.value = points;
  }
}
