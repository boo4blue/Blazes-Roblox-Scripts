// Combined limbs (user 2026-12-12): while steering a limb (the lead), the player adds other limbs of the same kind.
// The group grows as one bundle along the lead's path, so the part grown while combined is one bigger limb:
//  - ThicknessPerLimb m thicker (diameter) per extra limb, and ExtraLengthPerLimb m more of the length budget used per
//    metre grown per extra limb (3 limbs: 1.4 m per metre);
//  - Nature Energy per metre: the steered limb pays its own; every other member pays for its own real growth;
//  - damage and max health = the members' summed (equal limbs: N × damage, N × health).
// The other members grow for real (pileFollow.ts): from where they are over to the steered limb, then coiling along it.
// The limb you started combining on is the MAIN; you can steer the pile from any member (new thick growth goes on that
// one). Uncombine on a member pulls it back home to where it joined; on the main (or leaving control) every member
// goes home. The thick part grown stays on the limb that grew it (Limb.bulk*) until it is pulled back past where it
// started. Numbers: growthTuning.json `Combine`.
import type { CombineTuning } from '../../data/growthTypes';
import type { GroupBoost, Limb } from './limb';
import { costPerMetre } from './growthCosts';
import { startFollow, type FollowState } from './pileFollow';

/** Pure: what a group of `members` (the lead first) gives the lead. */
export function groupBoost(c: CombineTuning, members: readonly Limb[]): GroupBoost {
  const n = members.length;
  const lead = members[0];
  let health = 0;
  for (const m of members) if (m !== lead) health += m.t.MaxHealth * m.healthFactor;
  return {
    size: n,
    health,
    strength: n,
    energyPerMetre: costPerMetre(lead.t, lead.baseRadius), // the others pay for their own real growth (pileFollow.ts)
    lengthRate: c.ExtraLengthPerLimb * (n - 1),
    radiusAdd: (c.ThicknessPerLimb * (n - 1)) / 2,
  };
}

export class LimbGroup {
  /** Tap-to-add mode (the Combine button is lit): taps on limbs add / drop them. */
  picking = false;
  /** The limb combining started on: Uncombine there ends the whole pile. */
  main: Limb | null = null;
  /** The limb being steered (gets the boost and the new thick growth). */
  steer: Limb | null = null;
  private list: Limb[] = []; // every member, the main first
  /** m along each member where it joined (it goes back there when it leaves). */
  private joinedAt = new Map<Limb, number>();
  /** Where each member that is not steered is on its coil round the steered limb. */
  private follow = new Map<Limb, FollowState>();
  private flagged = new Set<Limb>();

  constructor(private c: CombineTuning) {}

  get size(): number {
    return this.list.length;
  }

  members(): Limb[] {
    return [...this.list];
  }

  has(l: Limb): boolean {
    return this.list.includes(l);
  }

  /** Members other than the steered one, with their coil state (pileFollow.ts). */
  followers(): { limb: Limb; state: FollowState }[] {
    const out: { limb: Limb; state: FollowState }[] = [];
    for (const l of this.list) {
      const st = this.follow.get(l);
      if (l !== this.steer && st) out.push({ limb: l, state: st });
    }
    return out;
  }

  /** Why `l` cannot join the group steered by `lead` ('' = it can). */
  joinBlock(lead: Limb, l: Limb): string {
    if (l === lead) return 'That is the limb you steer';
    if (l.kind !== lead.kind) return `Only another ${lead.kind} can combine with ${lead.name}`;
    if (l.sealed) return `${l.name} has split - pick one of its tips`;
    if (l.withered) return `${l.name} is withered`;
    if (this.steer === lead && this.size >= this.c.MaxLimbs && !this.has(l)) return `At most ${this.c.MaxLimbs} limbs combine`;
    return '';
  }

  /** Adds `l` to the group steered by `lead`, or sends it home if already in. Returns the toast text. */
  toggle(lead: Limb, l: Limb): string {
    if (this.steer !== lead) {
      const picking = this.picking;
      this.clear();
      this.main = this.steer = lead;
      this.list = [lead];
      this.picking = picking; // a new lead keeps tap-to-add on
    }
    if (this.has(l)) return this.leave(l);
    const why = this.joinBlock(lead, l);
    if (why) return why;
    this.list.push(l);
    if (!this.joinedAt.has(l)) this.joinedAt.set(l, l.length);
    l.retractTo = -1;
    l.autoRetract = false;
    this.restartFollow();
    // Their current health joins the lead's (the lead's max grows by theirs this frame).
    this.apply();
    lead.health = Math.min(lead.maxHealth, lead.health + l.health);
    return `${l.name} combines with ${lead.name} · ${this.size} combined`;
  }

  /** Steer the pile from member `l` (it gets the boost; the old steered limb now follows). false if not a member. */
  setSteer(l: Limb): boolean {
    if (!this.has(l) || l === this.steer) return this.has(l);
    const old = this.steer;
    const frac = old && old.maxHealth > 0 ? old.health / old.maxHealth : 1;
    if (old && !this.joinedAt.has(old)) this.joinedAt.set(old, old.length);
    this.steer = l;
    l.retractTo = -1;
    this.restartFollow();
    this.apply();
    if (old) old.health = Math.min(old.health, old.maxHealth);
    l.health = Math.max(l.health, frac * l.maxHealth);
    return true;
  }

  /** Member `l` leaves and pulls back home; the main leaving (or the pile dropping to one) ends it all. Toast text. */
  leave(l: Limb): string {
    if (!this.has(l)) return `${l.name} is not combined`;
    if (l === this.main || this.size <= 2) {
      const n = this.size;
      this.clear();
      return `The ${n} limbs uncombine and go back home`;
    }
    this.sendHome(l);
    this.list = this.list.filter((m) => m !== l);
    if (this.steer === l) this.steer = this.main;
    this.restartFollow();
    this.apply();
    return `${l.name} uncombines and goes back home · ${this.size} combined`;
  }

  /** Ends the group (Uncombine on the main / leaving control): every member but a steered main goes back home. */
  clear(): void {
    for (const l of this.list) if (!(l === this.main && l === this.steer)) this.sendHome(l);
    if (this.steer) this.steer.health = Math.min(this.steer.health, this.steer.t.MaxHealth * this.steer.healthFactor);
    for (const l of this.flagged) {
      l.group = null;
      l.inPile = false;
    }
    this.flagged.clear();
    this.main = this.steer = null;
    this.list = [];
    this.joinedAt.clear();
    this.follow.clear();
    this.picking = false;
  }

  /** Every frame: drops members that died / split / were removed, and sets the steered limb's boost. */
  apply(alive: (l: Limb) => boolean = () => true): void {
    if (!this.steer) return;
    if (!alive(this.steer)) {
      this.clear();
      return;
    }
    const gone = this.list.filter((l) => !alive(l) || l.sealed || l.withered);
    if (gone.length > 0) {
      this.list = this.list.filter((l) => !gone.includes(l));
      if (this.main && !this.list.includes(this.main)) this.main = this.steer;
      for (const l of gone) this.unflag(l);
      this.restartFollow();
    }
    if (this.list.length < 2) {
      this.clear();
      return;
    }
    for (const l of this.list) {
      l.inPile = true;
      if (l !== this.steer) l.group = null;
      this.flagged.add(l);
    }
    this.steer.group = groupBoost(this.c, [this.steer, ...this.list.filter((l) => l !== this.steer)]);
  }

  private unflag(l: Limb): void {
    l.group = null;
    l.inPile = false;
    this.flagged.delete(l);
  }

  private sendHome(l: Limb): void {
    const at = this.joinedAt.get(l);
    this.unflag(l);
    if (at !== undefined && l.length > at + 1e-3) l.retractTo = at;
  }

  /** m along `l` where it joined the pile (it never pulls back past that with the pile). */
  joinedLength(l: Limb): number {
    return this.joinedAt.get(l) ?? 0;
  }

  /** Every follower starts its coil afresh round the steered limb (after it joined, the steered limb changed, or the
   *  pile was pulled back). */
  restartFollow(): void {
    this.follow.clear();
    if (!this.steer) return;
    const others = this.list.filter((l) => l !== this.steer);
    others.forEach((l, i) => this.follow.set(l, startFollow(this.steer!, l, i, others.length)));
  }
}
