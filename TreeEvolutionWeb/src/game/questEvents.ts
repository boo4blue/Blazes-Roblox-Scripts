// Quest event bus: gameplay code reports what happened (a kill, resources absorbed, metres grown,
// an item delivered to the trunk, ...) without knowing about quests. One shared bus for the game.
import type { ResourceId } from '../core/resourceLedger';

export type QuestEvent =
  | { type: 'kill'; target: string }
  | { type: 'absorb'; resource: ResourceId; amount: number }
  | { type: 'grow'; kind: 'root' | 'branch'; metres: number }
  | { type: 'deliver' }
  | { type: 'upgrade' }
  | { type: 'dawn' }
  | { type: 'skill' }
  | { type: 'tier'; tier: number }
  | { type: 'rebirth' }
  | { type: 'brew' }
  | { type: 'befriend' }
  /** The tree hurt a creature (a strike, an impale, Razor Leaves); counts toward skill reveals. */
  | { type: 'hit' };

type Listener = (e: QuestEvent) => void;

class QuestBus {
  private listeners: Listener[] = [];

  on(l: Listener): () => void {
    this.listeners.push(l);
    return () => {
      this.listeners = this.listeners.filter((x) => x !== l);
    };
  }

  emit(e: QuestEvent): void {
    for (const l of this.listeners) l(e);
  }
}

export const questBus = new QuestBus();
