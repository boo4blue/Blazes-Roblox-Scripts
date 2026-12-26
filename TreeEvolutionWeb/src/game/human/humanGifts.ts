// What the tree can give the waiting villager to win them over (ui/humanCard.ts shows these as buttons):
// a fruit, a spirit fruit (both from the fruit stock) or Life Essence (Arrival.EssenceGiftCost). Each adds trust
// (humanArrival.ts); at Arrival.TrustToJoin they join. Pure rules: the host spends the stock and the essence.
import type { HumanArrivalTuning } from '../../data/humanTypes';
import type { HumanGift } from './humanArrival';

export interface HumanGiftView {
  id: HumanGift;
  label: string;
  detail: string;
  enabled: boolean;
}

export interface HumanGiftHost {
  /** '' when a gift can be given now, else why not (humanArrival.giftBlock). */
  block(): string;
  trust(): number;
  giftTrust(g: HumanGift): number;
  /** Gives the gift (trust); true when it made them join. */
  give(g: HumanGift): boolean;
  name(): string;
  fruit(): { normal: number; spirit: number };
  takeFruit(spirit: boolean): boolean;
  essence(): number;
  spendEssence(n: number): boolean;
}

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

export class HumanGifts {
  constructor(
    private t: HumanArrivalTuning,
    private h: HumanGiftHost,
  ) {}

  private trustText(g: HumanGift): string {
    const now = this.h.trust();
    const next = Math.min(this.t.TrustToJoin, now + this.h.giftTrust(g));
    return `+${f1(this.h.giftTrust(g))} trust → ${f1(next)} / ${f1(this.t.TrustToJoin)}`;
  }

  actions(): HumanGiftView[] {
    const block = this.h.block();
    const fr = this.h.fruit();
    const ess = this.h.essence();
    const cost = this.t.EssenceGiftCost;
    const view = (id: HumanGift, label: string, missing: string): HumanGiftView => ({
      id,
      label,
      detail: block || missing || this.trustText(id),
      enabled: !block && !missing,
    });
    return [
      view('fruit', `Give Fruit (${fr.normal})`, fr.normal <= 0 ? 'No fruit in the stock' : ''),
      view('spirit_fruit', `Give Spirit Fruit (${fr.spirit})`, fr.spirit <= 0 ? 'No spirit fruit in the stock' : ''),
      view('essence', `Give Life Essence (${f1(cost)})`, ess < cost ? `Needs ${f1(cost)} Life Essence (${f1(ess)})` : ''),
    ];
  }

  /** Gives the gift, paying for it. Returns the toast text. */
  act(id: HumanGift): string {
    const block = this.h.block();
    if (block) return block;
    if (id === 'essence') {
      if (!this.h.spendEssence(this.t.EssenceGiftCost)) return `Needs ${f1(this.t.EssenceGiftCost)} Life Essence`;
    } else if (!this.h.takeFruit(id === 'spirit_fruit')) {
      return id === 'spirit_fruit' ? 'No spirit fruit in the stock' : 'No fruit in the stock';
    }
    const what = id === 'fruit' ? 'a fruit' : id === 'spirit_fruit' ? 'a spirit fruit' : 'Life Essence';
    const name = this.h.name();
    if (this.h.give(id)) return `${name} accepts ${what} and joins the tree!`;
    return `${name} accepts ${what} · trust ${f1(this.h.trust())} / ${f1(this.t.TrustToJoin)}`;
  }
}
