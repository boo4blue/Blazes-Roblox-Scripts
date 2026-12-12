// Combined limbs (user 2026-12-12): while steering a limb (the lead), the player adds other limbs of the same kind.
// The group grows as one bundle along the lead's path, so the part grown while combined is one bigger limb:
//  - ThicknessPerLimb m thicker (diameter) per extra limb, and ExtraLengthPerLimb m more of the length budget used per
//    metre grown per extra limb (3 limbs: 1.4 m per metre);
//  - Nature Energy per metre = the members' own costs summed;
//  - damage and max health = the members' summed (equal limbs: N × damage, N × health).
// The members themselves do not move. The group ends on Uncombine or leaving control; the thick part stays on the lead
// (Limb.bulk*) until it is pulled back past where it started. Numbers: growthTuning.json `Combine`.
import type { CombineTuning } from '../../data/growthTypes';
import type { GroupBoost, Limb } from './limb';
import { costPerMetre } from './growthCosts';

/** Pure: what a group of `members` (the lead first) gives the lead. */
export function groupBoost(c: CombineTuning, members: readonly Limb[]): GroupBoost {
  const n = members.length;
  const lead = members[0];
  let health = 0;
  let energy = 0;
  for (const m of members) {
    energy += costPerMetre(m.t, m.baseRadius);
    if (m !== lead) health += m.t.MaxHealth * m.healthFactor;
  }
  return {
    size: n,
    health,
    strength: n,
    energyPerMetre: energy,
    lengthRate: c.ExtraLengthPerLimb * (n - 1),
    radiusAdd: (c.ThicknessPerLimb * (n - 1)) / 2,
  };
}

export class LimbGroup {
  /** Tap-to-add mode (the Combine button is lit): taps on limbs add / drop them. */
  picking = false;
  private lead: Limb | null = null;
  private others: Limb[] = [];

  constructor(private c: CombineTuning) {}

  get size(): number {
    return this.lead ? 1 + this.others.length : 0;
  }

  members(): Limb[] {
    return this.lead ? [this.lead, ...this.others] : [];
  }

  has(l: Limb): boolean {
    return l === this.lead || this.others.includes(l);
  }

  /** Why `l` cannot join the group led by `lead` ('' = it can). */
  joinBlock(lead: Limb, l: Limb): string {
    if (l === lead) return 'That is the limb you steer';
    if (l.kind !== lead.kind) return `Only another ${lead.kind} can combine with ${lead.name}`;
    if (l.sealed) return `${l.name} has split - pick one of its tips`;
    if (l.withered) return `${l.name} is withered`;
    if (this.lead === lead && this.size >= this.c.MaxLimbs && !this.others.includes(l)) return `At most ${this.c.MaxLimbs} limbs combine`;
    return '';
  }

  /** Adds `l` to the group led by `lead`, or drops it if already in. Returns the toast text. */
  toggle(lead: Limb, l: Limb): string {
    if (this.lead !== lead) {
      const picking = this.picking;
      this.clear();
      this.lead = lead;
      this.picking = picking; // a new lead keeps tap-to-add on
    }
    const i = this.others.indexOf(l);
    if (i >= 0) {
      this.others.splice(i, 1);
      return `${l.name} leaves the group · ${this.size} combined`;
    }
    const why = this.joinBlock(lead, l);
    if (why) return why;
    this.others.push(l);
    // Their current health joins the lead's (the lead's max grows by theirs this frame).
    this.apply();
    lead.health = Math.min(lead.maxHealth, lead.health + l.health);
    return `${l.name} combines with ${lead.name} · ${this.size} combined`;
  }

  /** Ends the group (Uncombine / leaving control). The lead keeps its own health up to its own max. */
  clear(): void {
    if (this.lead) {
      this.lead.group = null;
      this.lead.health = Math.min(this.lead.health, this.lead.maxHealth);
    }
    this.lead = null;
    this.others = [];
    this.picking = false;
  }

  /** Every frame: drops members that died / split / were removed, and sets the lead's boost. */
  apply(alive: (l: Limb) => boolean = () => true): void {
    if (!this.lead) return;
    if (!alive(this.lead)) {
      this.clear();
      return;
    }
    this.others = this.others.filter((l) => alive(l) && !l.sealed && !l.withered);
    this.lead.group = this.others.length > 0 ? groupBoost(this.c, [this.lead, ...this.others]) : null;
  }
}
