// Bonds with creatures through Life Essence. Feeding a creature heals it fully. The first
// TrustToBefriend feedings build trust; then it is friendly: it no longer flees from the tree and the
// tree's own attacks cannot hurt it (Interactable.guard). Other creatures can still hurt and kill it
// (creatureCombat.ts, fallenFriends.ts). Feeding a friendly creature makes it evolve (+EvolveLevels).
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
  /** Extra trust on every trust gain (species perk BondTrust). */
  extraTrust: () => number = () => 0;
  /** Counts a creature as on the tree's side without a bond (the body the Spirit Servant is in). */
  extraFriend: (it: Interactable) => boolean = () => false;
  /** Trust it needs to become friendly (open-world bosses need more; game/areaBosses.ts). */
  trustNeeded: (it: Interactable) => number = () => this.t.Bond.TrustToBefriend;
  /** '' when it can gain trust, otherwise why not (a boss that was not spared). */
  trustBlock: (it: Interactable) => string = () => '';

  constructor(private t: EssenceTuning) {}

  /** Lets befriended creatures ignore the tree's attacks. Call once per creature interactable. */
  attach(it: Interactable): void {
    it.guard = () => this.isFriendly(it);
  }

  get(it: Interactable): Bond {
    return this.bonds.get(it.index) ?? { trust: 0, friendly: false };
  }

  /** On the tree's side: bonded, or a body the Spirit Servant is in. */
  isFriendly(it: Interactable): boolean {
    return this.isBonded(it) || (it.isCreatureForm() && this.extraFriend(it));
  }

  /** Befriended through trust (a real friend, not just a body the spirit holds). */
  isBonded(it: Interactable): boolean {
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
    if (!inReach) return 'Out of root reach';
    if (!essence.has(b.FeedCost)) return `Needs ${b.FeedCost} Life Essence`;
    if (!this.isBonded(it)) return this.trustBlock(it);
    return '';
  }

  /** What the next feeding does (button text). */
  feedDetail(it: Interactable): string {
    const b = this.t.Bond;
    if (this.isFriendly(it)) return `Evolve to Lv ${it.getLevel() + b.EvolveLevels} · ${b.FeedCost} Essence`;
    return `Heal + trust ${Math.min(this.get(it).trust + 1 + this.bonus(), this.trustNeeded(it))}/${this.trustNeeded(it)} · ${b.FeedCost} Essence`;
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
      const lv = it.getLevel() + b.EvolveLevels;
      it.setLevel(lv);
      it.heal();
      return { ok: true, message: `The ${name} evolves · Lv ${lv}`, befriended: false };
    }
    const need = this.trustNeeded(it);
    bond.trust = Math.min(bond.trust + 1 + this.bonus(), need);
    bond.friendly = bond.trust >= need;
    this.bonds.set(it.index, bond);
    if (bond.friendly) return { ok: true, message: `The ${name} trusts you now · Friendly`, befriended: true };
    return { ok: true, message: `The ${name} drinks the essence · trust ${bond.trust}/${need}`, befriended: false };
  }

  /** Trust from something other than essence (eating fruit). Returns true when it just became friendly. */
  addTrust(it: Interactable, n: number): boolean {
    const bond = this.get(it);
    if (bond.friendly || n <= 0 || this.trustBlock(it)) return false;
    const need = this.trustNeeded(it);
    bond.trust = Math.min(bond.trust + n + this.bonus(), need);
    bond.friendly = bond.trust >= need;
    this.bonds.set(it.index, bond);
    return bond.friendly;
  }

  /** Friendly at once, whatever its trust (the spirit's servant, a boss's followers, a way-stronger tame).
   *  Returns true when it just became friendly. */
  befriendNow(it: Interactable): boolean {
    const bond = this.get(it);
    if (bond.friendly) return false;
    bond.trust = Math.max(bond.trust, this.trustNeeded(it));
    bond.friendly = true;
    this.bonds.set(it.index, bond);
    return true;
  }

  private bonus(): number {
    return Math.max(0, Math.floor(this.extraTrust()));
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
