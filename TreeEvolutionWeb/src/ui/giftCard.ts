// Open world step C part 4c: a boss's gift (user: "If you're a crap ton stronger they will send gifts instead and
// you can accept them or attack the gifter follower and it starts a war with them"). While the gift bearer waits
// within Gift.CardReach of the trunk, a card shows what it carries and how long it waits: Accept (the Life Essence
// and Nutrients are added) or Attack (war with its boss: game/bossRaids.ts). Closing hides it for this gift.
import type { AreaLifeTuning } from '../data/areaLifeTypes';
import type { Gift } from '../game/bossRaids';
import { TapActionCard } from './tapActionCard';

export interface GiftCardHost {
  gift(): Readonly<Gift> | null;
  /** Where the bearer stands (null: no body). */
  bearerAt(): { x: number; z: number } | null;
  trunk(): { x: number; z: number };
  bossName(areaId: string): string;
  bearerName(): string;
  accept(): void;
  attack(): void;
  /** Another card fills the same spot (a creature's card is open): wait until it closes. */
  covered(): boolean;
}

export class GiftCard {
  readonly card: TapActionCard;
  private dismissed: Readonly<Gift> | null = null;

  constructor(
    parent: HTMLElement,
    private t: AreaLifeTuning,
    private h: GiftCardHost,
  ) {
    this.card = new TapActionCard(parent, { pick: (id) => this.pick(id), close: () => this.close() }, 'giftcard');
  }

  /** Called every panel refresh: opens, updates or closes the card. */
  refresh(): void {
    const g = this.h.gift();
    if (this.dismissed && this.dismissed !== g) this.dismissed = null;
    const p = g ? this.h.bearerAt() : null;
    const tr = this.h.trunk();
    const d = p ? Math.hypot(p.x - tr.x, p.z - tr.z) : Infinity;
    if (!g || g === this.dismissed || !(d <= this.t.Gift.CardReach) || this.h.covered()) {
      if (this.card.isOpen) this.card.close();
      return;
    }
    const left = Math.max(0, g.left);
    const wait = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const line = `Life Essence +${g.essence} · Nutrients +${g.nutrients} · waits ${wait} · ${d.toFixed(1)} m from your tree`;
    const boss = this.h.bossName(g.area);
    const actions = [
      { id: 'accept', label: 'Accept', detail: `Take the gift · the ${this.h.bearerName()} goes home`, icon: 'Harvest' as const, enabled: true },
      { id: 'attack', label: 'Attack', detail: `War with the ${boss} · it raids now, then every ${this.t.War.EveryDays} days`, icon: 'Attack' as const, enabled: true },
    ];
    if (this.card.isOpen) this.card.render(line, actions, '');
    else this.card.open(`Gift from the ${boss}`, line, actions, '');
  }

  private pick(id: string): void {
    if (id === 'accept') this.h.accept();
    else if (id === 'attack') this.h.attack();
    else return;
    this.card.close();
  }

  private close(): void {
    this.dismissed = this.h.gift();
    this.card.close();
  }
}
