// Step 6a glue between the command sheet (ui/commandMenu.ts), taps on the world and the creature
// orders (monsterOrders.ts). Flow: friendly creature card → Command → sheet → an order that needs no
// target happens at once; one that needs a spot or an object shows a banner and waits for the next
// tap on the world (or Cancel).
import type { CommandId, CommandMenu, CommandView } from '../ui/commandMenu';
import type { BeastTuning } from '../data/beastTypes';
import type { Interactable } from './interactable';
import { nameOf, type MonsterOrders, type SpotOrder, type TargetOrder } from './monsterOrders';

export interface CommandHost {
  orders: MonsterOrders;
  /** Clears a standing Drink order (orders and drinking do not mix). */
  stopDrinking(it: Interactable): void;
  toast(text: string): void;
  save(): void;
  /** Deselects the object card. */
  deselect(): void;
  /** World slow-down while the sheet is open (true = push, false = release). */
  slow(on: boolean): void;
}

const SPOT: Record<SpotOrder, string> = {
  move: 'Tap the ground where it should go',
  guard: 'Tap the spot it should guard',
};
const TARGET: Record<TargetOrder, string> = {
  follow: 'Tap what it should go to',
  gather: 'Tap a plant, rock or anything that holds resources',
  attack: 'Tap the creature it should attack',
};

export class CommandController {
  private subject: Interactable | null = null;
  private pending: SpotOrder | TargetOrder | null = null;

  constructor(
    private t: BeastTuning,
    private menu: CommandMenu,
    private h: CommandHost,
  ) {}

  /** True while waiting for a tap on the world. */
  get targeting(): boolean {
    return this.pending !== null;
  }

  private views(): CommandView[] {
    const o = this.t.Orders;
    return [
      { id: 'stay', label: 'Stay', detail: 'Wait right here', icon: 'Lock', enabled: true },
      { id: 'move', label: 'Go here', detail: 'Tap a spot, it waits there', icon: 'View', enabled: true },
      { id: 'follow', label: 'Go to', detail: 'Tap something, it stays by it', icon: 'Inspect', enabled: true },
      { id: 'gather', label: 'Gather', detail: `Carries ${o.CarryAmount} at a time to the trunk`, icon: 'Harvest', enabled: true },
      { id: 'attack', label: 'Attack', detail: 'Tap a wild creature', icon: 'Attack', enabled: true },
      { id: 'guard', label: 'Guard', detail: `Fights wild ones in ${o.GuardRadius} m`, icon: 'Protect', enabled: true },
      { id: 'hunt', label: 'Auto Hunt', detail: `Hunts wild ones up to Lv ${this.subject?.getLevel() ?? 1}`, icon: 'Attack', enabled: true },
      { id: 'adventure', label: 'Adventure', detail: `Away ${Math.round(o.AdventureSeconds / 60)} min, brings loot`, icon: 'Seed', enabled: true },
      { id: 'free', label: 'Free', detail: 'No order: it does as it likes', icon: 'Close', enabled: this.subject ? this.h.orders.get(this.subject) !== null : false },
    ];
  }

  private line(it: Interactable): string {
    return this.h.orders.describe(it) || 'No order: it does as it likes';
  }

  openFor(it: Interactable): void {
    this.cancel();
    this.subject = it;
    this.h.deselect();
    this.h.slow(true);
    this.menu.open(`Command your ${nameOf(it)}`, this.line(it), this.views());
  }

  /** The sheet closed (backdrop / ✕ / an order picked). */
  closed(): void {
    this.h.slow(false);
    if (!this.pending) this.subject = null;
  }

  pick(id: CommandId): void {
    const it = this.subject;
    if (!it) return;
    const name = it.definition?.DisplayName ?? 'creature';
    if (id === 'stay' || id === 'adventure' || id === 'hunt' || id === 'free') {
      if (id === 'free') this.h.orders.clear(it);
      else {
        this.h.stopDrinking(it);
        this.h.orders.give(it, id);
      }
      this.h.toast(id === 'stay' ? `Your ${name} stays put` : id === 'adventure' ? `Your ${name} sets off on an adventure` : id === 'hunt' ? `Your ${name} goes hunting` : `Your ${name} is free to roam`);
      this.subject = null;
      this.menu.close();
      this.h.save();
      return;
    }
    this.pending = id;
    this.menu.close();
    this.menu.showBanner(id === 'move' || id === 'guard' ? SPOT[id] : TARGET[id]);
  }

  /**
   * A tap on the world while targeting. `pick` gives the object under the tap, `ground` the ground
   * point; returns true when the tap was used (or refused with a message) and should not select anything.
   */
  tap(pick: () => Interactable | null, ground: () => { x: number; z: number } | null): boolean {
    const it = this.subject;
    const kind = this.pending;
    if (!it || !kind) return false;
    const name = it.definition?.DisplayName ?? 'creature';
    if (!it.isAvailable() || !it.isCreatureForm()) {
      this.cancel();
      return true;
    }
    if (kind === 'move' || kind === 'guard') {
      const g = ground();
      if (!g) {
        this.h.toast('Tap the ground');
        return true;
      }
      this.h.stopDrinking(it);
      this.h.orders.giveSpot(it, kind, g.x, g.z);
      this.h.toast(kind === 'move' ? `Your ${name} heads there` : `Your ${name} guards the spot`);
    } else {
      const target = pick();
      if (!target) {
        this.h.toast(TARGET[kind]);
        return true;
      }
      const why = this.h.orders.targetBlock(kind, it, target);
      if (why) {
        this.h.toast(why);
        return true;
      }
      this.h.stopDrinking(it);
      this.h.orders.giveTarget(it, kind, target);
      const tn = nameOf(target);
      this.h.toast(kind === 'follow' ? `Your ${name} goes to the ${tn}` : kind === 'gather' ? `Your ${name} gathers from the ${tn}` : `Your ${name} attacks the ${tn}!`);
    }
    this.finish();
    this.h.save();
    return true;
  }

  cancel(): void {
    this.finish();
  }

  private finish(): void {
    this.pending = null;
    this.subject = null;
    this.menu.hideBanner();
  }
}
