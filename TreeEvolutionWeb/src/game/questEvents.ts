// Quest event bus: gameplay code reports what happened (a kill, resources absorbed, metres grown,
// an item delivered to the trunk, ...) without knowing about quests. One shared bus for the game.
import type { ResourceId } from '../core/resourceLedger';

export type QuestEvent =
  /** by: who killed it ('tree' = the tree's own attacks, roots, branches); level: its level (0 = none). */
  | { type: 'kill'; target: string; by?: 'tree' | 'friend'; level?: number }
  /** source: what it came from (a buried kind such as 'crystal', or a prop definition id). */
  | { type: 'absorb'; resource: ResourceId; amount: number; source?: string }
  | { type: 'grow'; kind: 'root' | 'branch'; metres: number }
  /** item: the buried kind or prop definition id taken in at the trunk. */
  | { type: 'deliver'; item?: string }
  | { type: 'upgrade' }
  | { type: 'dawn' }
  | { type: 'skill' }
  | { type: 'tier'; tier: number }
  | { type: 'rebirth' }
  | { type: 'brew' }
  | { type: 'befriend' }
  /** The tree hurt a creature (a strike, an impale, Razor Leaves); counts toward skill reveals. */
  | { type: 'hit'; target?: number }; // target: the creature's index (monster orders: "attack what I attack")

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
