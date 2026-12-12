// "Attack what I attack" (monster orders `assist`): the creature the player last hit, with whatever the
// player controls now (the tree's attacks and skills, the Spirit Servant while controlled, a body the tree or
// she possesses). It counts for Orders.AssistMemorySeconds of world time after the last hit, and is dropped
// once it dies, leaves, or becomes a friend.
import type { Interactable } from './interactable';

export class PlayerFocus {
  private it: Interactable | null = null;
  private until = 0;

  constructor(
    private memorySeconds: number,
    private now: () => number,
    private isFriendly: (it: Interactable) => boolean,
  ) {}

  /** Called on every mark (fight slow-mo, game/bulletTime.ts). */
  onMark: ((it: Interactable) => void) | null = null;

  /** The player just hit `it`. */
  mark(it: Interactable): void {
    this.onMark?.(it);
    this.it = it;
    this.until = this.now() + this.memorySeconds;
  }

  /** The current foe, or null. */
  foe(): Interactable | null {
    const it = this.it;
    if (!it) return null;
    if (this.now() > this.until || !it.isAvailable() || !it.isCreatureForm() || this.isFriendly(it)) {
      this.it = null;
      return null;
    }
    return it;
  }
}
