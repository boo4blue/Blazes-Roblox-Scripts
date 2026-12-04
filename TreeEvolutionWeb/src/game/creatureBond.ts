// Bonds with creatures through Life Essence. Feeding a creature heals it fully. The first
// TrustToBefriend feedings build trust; then it is friendly: it no longer flees and nothing can hurt
// it (Interactable.guard). Feeding a friendly creature makes it evolve (+EvolveLevels, up to MaxLevel).
// Levels only rise once a creature is friendly, so essence cannot fatten up prey for the kill.
import type { EssenceTuning } from '../data/essenceTypes';
import type { Interactable } from './interactable';
import type { LifeEssence } from './lifeEssence';

export interface Bond {
  trust: number;
  friendly: boolean;
}

export type BondSave = Record<string, Bond>;

export class CreatureBonds {
  private bonds = new Map<number, Bond>();

  constructor(private t: EssenceTuning) {}

  /** Lets befriended creatures ignore damage. Call once per creature interactable. */
  attach(it: Interactable): void {
    it.guard = () => this.isFriendly(it);
  }

  get(it: Interactable): Bond {
    return this.bonds.get(it.index) ?? { trust: 0, friendly: false };
  }

  isFriendly(it: Interactable): boolean {
    return it.isCreatureForm() && !!this.bonds.get(it.index)?.friendly;
  }

  /** Whether the object is something essence can be fed to (a living creature with levels). */
  feedable(it: Interactable): boolean {
    return it.isAvailable() && it.isCreatureForm();
  }

  /** '' when feeding is possible, otherwise why not. */
  feedBlock(it: Interactable, essence: LifeEssence, inReach: boolean): string {
    if (!this.feedable(it)) return 'Only living creatures';
    const b = this.t.Bond;
    if (this.isFriendly(it) && it.getLevel() >= b.MaxLevel) return `Already at Lv ${b.MaxLevel}`;
    if (!inReach) return 'Out of root reach';
    if (!essence.has(b.FeedCost)) return `Needs ${b.FeedCost} Life Essence`;
    return '';
  }

  /** What the next feeding does (button text). */
  feedDetail(it: Interactable): string {
    const b = this.t.Bond;
    if (this.isFriendly(it)) return `Evolve to Lv ${Math.min(it.getLevel() + b.EvolveLevels, b.MaxLevel)} · ${b.FeedCost} Essence`;
    return `Heal + trust ${this.get(it).trust + 1}/${b.TrustToBefriend} · ${b.FeedCost} Essence`;
  }

  feed(it: Interactable, essence: LifeEssence, inReach: boolean): { ok: boolean; message: string; befriended: boolean } {
    const why = this.feedBlock(it, essence, inReach);
    if (why) return { ok: false, message: why, befriended: false };
    const b = this.t.Bond;
    essence.spend(b.FeedCost);
    it.heal();
    const name = it.definition?.DisplayName ?? 'creature';
    const bond = this.get(it);
    if (bond.friendly) {
      const lv = Math.min(it.getLevel() + b.EvolveLevels, b.MaxLevel);
      it.setLevel(lv);
      it.heal();
      return { ok: true, message: `The ${name} evolves · Lv ${lv}`, befriended: false };
    }
    bond.trust = Math.min(bond.trust + 1, b.TrustToBefriend);
    bond.friendly = bond.trust >= b.TrustToBefriend;
    this.bonds.set(it.index, bond);
    if (bond.friendly) return { ok: true, message: `The ${name} trusts you now · Friendly`, befriended: true };
    return { ok: true, message: `The ${name} drinks the essence · trust ${bond.trust}/${b.TrustToBefriend}`, befriended: false };
  }

  /** A creature that is gone for good (died and came back as a new one) starts over. */
  forget(it: Interactable): void {
    this.bonds.delete(it.index);
  }

  get friendlyCount(): number {
    let n = 0;
    for (const b of this.bonds.values()) if (b.friendly) n++;
    return n;
  }

  toSave(): BondSave {
    const out: BondSave = {};
    for (const [i, b] of this.bonds) out[i] = { ...b };
    return out;
  }

  restore(s: BondSave | undefined): void {
    this.bonds.clear();
    if (!s) return;
    for (const [k, b] of Object.entries(s)) {
      const i = Number(k);
      if (!Number.isInteger(i) || !b) continue;
      const trust = Number.isFinite(b.trust) ? Math.max(0, Math.round(b.trust)) : 0;
      this.bonds.set(i, { trust, friendly: !!b.friendly });
    }
  }
}
