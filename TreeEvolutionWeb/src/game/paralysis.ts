// Creatures paralysed by branch strikes (Wild Boughs upgrade): frozen in place until world time
// passes `until`. A module-wide store like questBus; app.ts sets `now` to the world clock.
import type { Interactable } from './interactable';

class Paralysis {
  now: () => number = () => 0;
  private until = new Map<number, number>();

  stun(it: Interactable, seconds: number): void {
    if (!(seconds > 0) || !it.isCreatureForm()) return;
    this.until.set(it.index, Math.max(this.until.get(it.index) ?? 0, this.now() + seconds));
  }

  isStunned(it: Interactable): boolean {
    const u = this.until.get(it.index);
    if (u === undefined) return false;
    if (this.now() < u) return true;
    this.until.delete(it.index);
    return false;
  }

  /** After a branch hit that did not kill: paralyses for `seconds` and returns the text to add. */
  afterHit(it: Interactable, seconds: number, killed: boolean): string {
    if (killed || !(seconds > 0) || !it.isCreatureForm() || it.guard?.()) return ''; // friends are never hit
    this.stun(it, seconds);
    return ` · paralysed ${seconds.toFixed(1)} s`;
  }

  clear(): void {
    this.until.clear();
  }
}

export const paralysis = new Paralysis();
