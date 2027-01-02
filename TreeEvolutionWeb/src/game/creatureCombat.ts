// Mortal friends: fights between creatures (the creature AI asks task() before orders, fruit and
// drinking).
//  - A wild creature that a creature hits fights back, until it is too hurt (WildGiveUpFraction): then
//    it flees.
//  - A wild creature attacks a friend of a lower level that comes within AggroRadius, and gives up
//    when the friend gets ChaseRadius from where the fight started or goes to rest at the trunk.
//  - A friend with no order defends itself; one with an order does what the order says.
//  - A friend that fights (attack / guard / hunt order, or defending itself) and drops below
//    RetreatFraction goes back to the trunk, rests there (RestHealFractionPerSecond) until
//    ResumeFraction, then carries on. While it rests no wild creature goes after it.
// Creature hits get past the friend guard (Interactable.applyDamage fromCreature), so friends can die
// here; the tree's own attacks still never hurt them. Fights are not saved: after a reload creatures
// look for them again.
import type { BeastTuning } from '../data/beastTypes';
import type { Interactable } from './interactable';
import { FIGHT_ORDERS, type OrderKind, type OrderTask } from './monsterOrders';

export interface CombatHost {
  /** Living creatures in the clearing (not away). */
  creatures(): Interactable[];
  byIndex(i: number): Interactable | undefined;
  isFriendly(it: Interactable): boolean;
  /** A wild creature that starts no fights with the tree's side (a spared open-world boss that trusts the tree). */
  peaceful?(it: Interactable): boolean;
  /** A wild creature raiding the tree's base (game/bossRaids.ts): it goes for any friend within `aggro` m. */
  raider?(it: Interactable): { aggro: number } | null;
  /** A friend's current order (null = none). */
  order(it: Interactable): OrderKind | null;
  trunk(): { x: number; z: number };
  now(): number;
  /** A friend's strike (kill rewards, provokes the target); true when the target died. */
  friendStrike(it: Interactable, tg: Interactable, cd: { nextStrike: number }): boolean;
  /** Damage of one hit by `it` on `tg` (before tg's defence). */
  damage(it: Interactable, tg: Interactable): number;
  notify(text: string): void;
}

interface Fight {
  foe: number;
  nextStrike: number;
  ax: number; // where the fight started (chase limit)
  az: number;
}

export class CreatureCombat {
  private fights = new Map<number, Fight>();
  private resting = new Set<number>();

  constructor(
    private t: BeastTuning,
    private host: CombatHost,
  ) {}

  private get c() {
    return this.t.Combat;
  }

  /** In a fight right now (its own, not an order's). */
  fighting(it: Interactable): boolean {
    return this.fights.has(it.index);
  }

  /** Index of the creature `it` is fighting (its own fight), or -1. */
  foeIndex(it: Interactable): number {
    return this.fights.get(it.index)?.foe ?? -1;
  }

  /** Going back to the trunk to rest. */
  isResting(it: Interactable): boolean {
    return this.resting.has(it.index);
  }

  /** Should not flee when hit (it fights, or it is on its way to rest). */
  stands(it: Interactable): boolean {
    if (this.fights.has(it.index) || this.resting.has(it.index)) return true;
    const o = this.host.isFriendly(it) ? this.host.order(it) : null;
    return !!o && FIGHT_ORDERS.includes(o);
  }

  private hurt(it: Interactable, fraction: number): boolean {
    return it.getHealth() < fraction * it.maxHealth();
  }

  /** A friend in fights that is badly hurt. */
  private shouldRest(it: Interactable): boolean {
    const o = this.host.order(it);
    return (this.fights.has(it.index) || (!!o && FIGHT_ORDERS.includes(o))) && this.hurt(it, this.c.RetreatFraction);
  }

  /** `victim` is about to be hit by `attacker`: it may fight back. */
  provoked(victim: Interactable, attacker: Interactable): void {
    if (!victim.isCreatureForm() || !victim.isAvailable() || !attacker.isCreatureForm()) return;
    const friend = this.host.isFriendly(victim);
    if (friend === this.host.isFriendly(attacker)) return;
    if (friend && (this.host.order(victim) || this.resting.has(victim.index))) return; // its order steers it
    if (!friend && this.hurt(victim, this.c.WildGiveUpFraction)) return; // too hurt: it flees
    const cur = this.fights.get(victim.index);
    if (cur && this.validFoe(victim, friend, this.host.byIndex(cur.foe), cur)) return;
    const [x, , z] = victim.origin();
    this.fights.set(victim.index, { foe: attacker.index, nextStrike: 0, ax: x, az: z });
  }

  private validFoe(it: Interactable, friend: boolean, foe: Interactable | undefined, f: Fight): foe is Interactable {
    if (!foe || foe === it || !foe.isCreatureForm() || !foe.isAvailable() || foe.untouchable?.()) return false;
    if (this.host.isFriendly(foe) === friend) return false;
    if (!friend && this.resting.has(foe.index)) return false; // the tree shelters a resting friend
    return foe.horizontalDistanceFrom(f.ax, f.az) <= this.c.ChaseRadius;
  }

  /** What `it` (at x, z) should do for a fight now, or null (orders, food, drinking...). */
  task(it: Interactable, x: number, z: number): OrderTask | null {
    if (!it.isCreatureForm() || !it.isAvailable()) {
      this.forget(it);
      return null;
    }
    const friend = this.host.isFriendly(it);
    if (friend) {
      const rest = this.restTask(it);
      if (rest) return rest;
      if (this.host.order(it)) {
        this.fights.delete(it.index); // an order runs its fights
        return null;
      }
    } else this.resting.delete(it.index);
    let fight = this.fights.get(it.index);
    if (fight && !this.validFoe(it, friend, this.host.byIndex(fight.foe), fight)) {
      this.fights.delete(it.index);
      fight = undefined;
    }
    if (fight && !friend && this.hurt(it, this.c.WildGiveUpFraction)) {
      this.fights.delete(it.index);
      it.events.damaged?.(); // no longer standing its ground: it flees
      return null;
    }
    if (!fight && !friend && !this.hurt(it, this.c.WildGiveUpFraction)) {
      const prey = this.preyFor(it, x, z);
      if (prey) {
        fight = { foe: prey.index, nextStrike: 0, ax: x, az: z };
        this.fights.set(it.index, fight);
      }
    }
    if (!fight) return null;
    return this.chase(it, friend, fight);
  }

  /** A lower-level friend close enough for a wild creature to attack. */
  private preyFor(it: Interactable, x: number, z: number): Interactable | undefined {
    if (this.host.peaceful?.(it)) return undefined;
    const raid = this.host.raider?.(it) ?? null; // raiders attack friends of any level, from farther away
    let best = raid ? raid.aggro : this.c.AggroRadius;
    let out: Interactable | undefined;
    for (const f of this.host.creatures()) {
      if (f === it || !this.host.isFriendly(f) || this.resting.has(f.index) || f.untouchable?.() || (!raid && f.getLevel() >= it.getLevel())) continue;
      const d = f.horizontalDistanceFrom(x, z);
      if (d <= best) {
        best = d;
        out = f;
      }
    }
    return out;
  }

  private chase(it: Interactable, friend: boolean, fight: Fight): OrderTask {
    const foe = this.host.byIndex(fight.foe)!;
    const [fx, , fz] = foe.origin();
    const reach = foe.footprintRadius + this.t.Orders.TargetReachExtra;
    return {
      x: fx,
      z: fz,
      reach,
      act: (_dt, cx, cz) => {
        if (this.fights.get(it.index) !== fight || !this.validFoe(it, friend, foe, fight)) return false;
        if (foe.horizontalDistanceFrom(cx, cz) > reach + this.t.Orders.ArriveReach) return false; // catch up
        if (friend ? this.shouldRest(it) : this.hurt(it, this.c.WildGiveUpFraction)) return false; // task() decides
        if (this.hit(it, foe, fight, friend)) {
          this.fights.delete(it.index);
          return false;
        }
        return true;
      },
    };
  }

  /** One strike on a cooldown; true when the foe died. */
  private hit(it: Interactable, foe: Interactable, fight: Fight, friend: boolean): boolean {
    if (friend) return this.host.friendStrike(it, foe, fight);
    const now = this.host.now();
    if (now < fight.nextStrike) return false;
    fight.nextStrike = now + this.t.Orders.AttackIntervalSeconds;
    const dmg = this.host.damage(it, foe);
    this.provoked(foe, it);
    return foe.applyDamage(dmg, true).killed;
  }

  /** A badly hurt friend heads for the trunk and rests there. */
  private restTask(it: Interactable): OrderTask | null {
    if (!this.resting.has(it.index)) {
      if (!this.shouldRest(it)) return null;
      this.resting.add(it.index);
      this.fights.delete(it.index);
      this.host.notify(`Your ${it.definition?.DisplayName ?? 'creature'} is badly hurt and goes back to the tree to rest`);
    }
    if (!this.hurt(it, this.c.ResumeFraction)) {
      this.resting.delete(it.index);
      return null;
    }
    const tr = this.host.trunk();
    return {
      x: tr.x,
      z: tr.z,
      reach: this.t.Orders.TrunkReach,
      act: (dt) => {
        it.healBy(this.c.RestHealFractionPerSecond * it.maxHealth() * dt);
        if (this.hurt(it, this.c.ResumeFraction)) return true;
        this.resting.delete(it.index);
        return false;
      },
    };
  }

  /** Card line ('' = not fighting or resting). */
  describe(it: Interactable): string {
    if (this.resting.has(it.index)) return `Resting at the tree until ${Math.round(this.c.ResumeFraction * 100)}% health`;
    const f = this.fights.get(it.index);
    const foe = f ? this.host.byIndex(f.foe) : undefined;
    return foe ? `Fighting the ${foe.definition?.DisplayName ?? 'creature'} Lv ${foe.getLevel()}` : '';
  }

  forget(it: Interactable): void {
    this.fights.delete(it.index);
    this.resting.delete(it.index);
  }
}
