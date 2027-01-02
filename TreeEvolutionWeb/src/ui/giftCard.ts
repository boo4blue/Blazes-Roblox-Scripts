// Open world step C part 4c: a boss's gift (user: "If you're a crap ton stronger they will send gifts instead and
// you can accept them or attack the gifter follower and it starts a war with them"). While the gift bearer waits
// within Gift.CardReach of the trunk, a card shows what it carries and how long it waits: Accept (the Life Essence
// and Nutrients are added) or Attack (war with its boss: game/bossRaids.ts). Closing hides it for this gift.
// Several gifts can wait at once (a chain of weaker bosses): the card shows the one nearest the tree, then the next.
import type { AreaLifeTuning } from '../data/areaLifeTypes';
import type { Gift } from '../game/bossRaids';
import { TapActionCard } from './tapActionCard';

export interface GiftCardHost {
  gifts(): readonly Readonly<Gift>[];
  /** Where the bearer stands (null: no body). */
  bearerAt(g: Readonly<Gift>): { x: number; z: number } | null;
  trunk(): { x: number; z: number };
  bossName(areaId: string): string;
  bearerName(g: Readonly<Gift>): string;
  accept(g: Readonly<Gift>): void;
  attack(g: Readonly<Gift>): void;
  /** Another card fills the same spot (a creature's card is open): wait until it closes. */
  covered(): boolean;
}

export class GiftCard {
  readonly card: TapActionCard;
  private dismissed = new Set<Readonly<Gift>>();
  private shown: Readonly<Gift> | null = null;

  constructor(
    parent: HTMLElement,
    private t: AreaLifeTuning,
    private h: GiftCardHost,
  ) {
    this.card = new TapActionCard(parent, { pick: (id) => this.pick(id), close: () => this.close() }, 'giftcard');
  }

  /** Called every panel refresh: opens, updates or closes the card. */
  refresh(): void {
    const all = this.h.gifts();
    for (const x of [...this.dismissed]) if (!all.includes(x)) this.dismissed.delete(x);
    const tr = this.h.trunk();
    let g: Readonly<Gift> | null = null;
    let d = Infinity;
    for (const x of all) {
      if (this.dismissed.has(x)) continue;
      const p = this.h.bearerAt(x);
      const dx = p ? Math.hypot(p.x - tr.x, p.z - tr.z) : Infinity;
      if (dx <= this.t.Gift.CardReach && dx < d) {
        g = x;
        d = dx;
      }
    }
    if (g !== this.shown && this.card.isOpen) this.card.close(); // another gift: re-open with its title
    this.shown = g;
    if (!g || this.h.covered()) {
      if (this.card.isOpen) this.card.close();
      return;
    }
    const left = Math.max(0, g.left);
    const wait = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const more = all.length - 1;
    const line = `Life Essence +${g.essence} · Nutrients +${g.nutrients} · waits ${wait} · ${d.toFixed(1)} m from your tree${more > 0 ? ` · ${more} more gift${more === 1 ? '' : 's'} waiting` : ''}`;
    const boss = this.h.bossName(g.area);
    const actions = [
      { id: 'accept', label: 'Accept', detail: `Take the gift · the ${this.h.bearerName(g)} goes home`, icon: 'Harvest' as const, enabled: true },
      { id: 'attack', label: 'Attack', detail: `War with the ${boss} · it raids now, then every ${this.t.War.EveryDays} days`, icon: 'Attack' as const, enabled: true },
    ];
    if (this.card.isOpen) this.card.render(line, actions, '');
    else this.card.open(`Gift from the ${boss}`, line, actions, '');
  }

  private pick(id: string): void {
    const g = this.shown;
    if (!g) return;
    if (id === 'accept') this.h.accept(g);
    else if (id === 'attack') this.h.attack(g);
    else return;
    this.shown = null;
    this.card.close();
    this.refresh(); // the next gift waiting, if any
  }

  private close(): void {
    if (this.shown) this.dismissed.add(this.shown);
    this.shown = null;
    this.card.close();
  }
}
