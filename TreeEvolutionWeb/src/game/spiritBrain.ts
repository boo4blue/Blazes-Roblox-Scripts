// Spirit Servant auto behaviour (when the player is not steering her). Her card picks the mode:
//  - smart: defends the tree first, then hunts and takes bodies, and manages her servants;
//  - guard: stays by the tree and fights anything that comes within Brain.GuardRadius of the trunk;
//  - hunt: goes after creatures, weakens them with Spirit Bolt and takes them (hunt order in a body);
//  - gather: takes a body (a friend may be taken too) and gathers resources to the trunk with it;
//  - manage: stays by the tree and keeps her servants busy (guard / hunt / gather).
// In a body she uses the existing friend orders (monsterOrders.ts) so the body fights and gathers like
// a commanded friend, and she adds her spirit skills on top. Servants: every Brain.ManageSeconds each
// servant with no order (or one she gave) gets guard / hunt / gather. Orders the player gave are kept.
// Passive (a switch on top of the mode; user: "turn the spirit to passive and not kill everything"):
// she starts no fights. Spirit Bolt / Haunt only go at defendFrom() — creatures angry at her, and
// wild creatures fighting a friend, the body she is in, or raiding the base (near the trunk or her).
// She still takes bodies that can be taken without weakening them first, but never hunts: a body she
// is in gathers (or waits by the tree), and turns on an attacker only while one is there. Servants
// she manages get guard / gather, never hunt.
import type { OrderKind } from './monsterOrders';
import type { Interactable } from './interactable';
import type { SpiritServant } from './spiritServant';
import { SpiritFlight } from './spiritFlight';

export interface BrainApi {
  now(): number;
  trunk(): { x: number; z: number };
  where(it: Interactable): { x: number; y: number; z: number } | null;
  creatures(): Interactable[];
  isBonded(it: Interactable): boolean;
  isFallen(it: Interactable): boolean;
  /** Bodies she does not take on her own (an open-world boss: only by the player's choice). */
  notForBrain?(it: Interactable): boolean;
  orderOf(it: Interactable): OrderKind | null;
  giveHunt(it: Interactable): void;
  giveGuard(it: Interactable, x: number, z: number): void;
  /** Gather from the nearest thing that holds resources; false when there is none. */
  giveGather(it: Interactable): boolean;
  /** A wild creature fighting the tree's side (a friend or the body she holds) or raiding the base. */
  attacksUs?(it: Interactable): boolean;
  /** Attack order on one creature; false when it cannot be given. */
  giveAttack?(it: Interactable, foe: Interactable): boolean;
  /** Move order: go to (x, z) and hold there. */
  giveMove?(it: Interactable, x: number, z: number): void;
}

export class SpiritBrain {
  private think = 0;
  private manage = 0;
  /** Servants whose current order she gave (she may change those). */
  private managed = new Map<number, OrderKind>();
  /** World s she has had nowhere to go while flying on her own. */
  private idleAir = 0;

  constructor(
    private s: SpiritServant,
    private api: BrainApi,
  ) {}

  tick(dt: number): void {
    const s = this.s;
    if (!s.summoned) return;
    this.manage -= dt;
    if (this.manage <= 0) {
      this.manage = s.t.Brain.ManageSeconds;
      if (s.mode === 'smart' || s.mode === 'manage') this.manageServants();
    }
    this.autoFly(dt);
    this.think -= dt;
    if (this.think > 0 || s.faded || s.controlled) return;
    this.think = s.t.Brain.ThinkSeconds;
    if (s.host >= 0) this.inBody();
    else this.ownBody();
  }

  /** Fly mode on her own: take off for far goals (and in AutoFlyModes), land after AutoLandSeconds idle. */
  private autoFly(dt: number): void {
    const s = this.s;
    if (s.controlled || s.faded || s.host >= 0) {
      this.idleAir = 0;
      return;
    }
    const F = s.t.Fly;
    const d = s.goal ? Math.hypot(s.goal.x - s.x, s.goal.z - s.z) : null;
    if (SpiritFlight.autoWant(F, s.mode, d)) {
      this.idleAir = 0;
      s.fly(true);
      return;
    }
    if (d !== null || !s.flight.airborne) {
      this.idleAir = 0;
      return;
    }
    this.idleAir += dt;
    if (this.idleAir >= F.AutoLandSeconds) {
      this.idleAir = 0;
      s.fly(false);
    }
  }

  /** Wild creatures within GuardRadius of the trunk. */
  private threats(): Interactable[] {
    const tr = this.api.trunk();
    return this.s.foesNear(tr.x, tr.z, this.s.t.Brain.GuardRadius).map((f) => f.it);
  }

  /** Passive: who she may fight back at, nearest to her first. */
  defendFrom(): Interactable[] {
    const s = this.s;
    const me = s.position() ?? { x: s.x, z: s.z };
    const tr = this.api.trunk();
    const B = s.t.Brain;
    const seen = new Map<number, { it: Interactable; d: number }>();
    const add = (it: Interactable, needNear: boolean) => {
      if (seen.has(it.index) || this.api.isBonded(it) || s.holds(it)) return;
      const p = this.api.where(it);
      if (!p) return;
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      if (needNear && d > B.HuntRadius && Math.hypot(p.x - tr.x, p.z - tr.z) > B.GuardRadius) return;
      seen.set(it.index, { it, d });
    };
    for (const a of s.attackers()) add(a, false);
    if (this.api.attacksUs) for (const c of this.api.creatures()) if (this.api.attacksUs(c)) add(c, true);
    return [...seen.values()].sort((a, b) => a.d - b.d).map((f) => f.it);
  }

  private trySkills(): void {
    const s = this.s;
    const me = s.position();
    if (!me) return;
    if (s.host < 0 && s.health < s.t.Brain.WardHealthFraction * s.maxHealth() && s.attackers().length && !s.skillBlock('wisp_ward')) s.useSkill('wisp_ward');
    const haunt = s.skill('haunt');
    if (s.passive) {
      const foes = this.defendFrom();
      const inHaunt = foes.filter((f) => {
        const p = this.api.where(f);
        return !!p && Math.hypot(p.x - me.x, p.z - me.z) <= haunt.Range;
      });
      if (inHaunt.length >= 2 && !s.skillBlock('haunt')) s.useSkill('haunt');
      const tg = foes.find((f) => !s.skillBlock('spirit_bolt', { target: f }));
      if (tg) s.useSkill('spirit_bolt', tg);
      return;
    }
    if (s.foesNear(me.x, me.z, haunt.Range).length >= 2 && !s.skillBlock('haunt')) s.useSkill('haunt');
    if (!s.skillBlock('spirit_bolt')) s.useSkill('spirit_bolt');
  }

  /** Walk toward a creature until it is within `range`. */
  private approach(it: Interactable, range: number): boolean {
    const p = this.api.where(it);
    if (!p) return false;
    const d = Math.hypot(p.x - this.s.x, p.z - this.s.z);
    this.s.goal = d > range ? { x: p.x, z: p.z } : null;
    return d <= range;
  }

  private follow(): void {
    const tr = this.api.trunk();
    const s = this.s;
    const d = Math.hypot(s.x - tr.x, s.z - tr.z);
    const want = s.t.Brain.FollowDistance;
    if (d > want * s.t.Brain.FollowSlack) {
      const a = Math.atan2(s.z - tr.z, s.x - tr.x);
      s.goal = { x: tr.x + Math.cos(a) * want, z: tr.z + Math.sin(a) * want };
    } else s.goal = null;
  }

  /** Nearest body she could take (ignoring reach); wild ones only unless `friends`. */
  private bodyToTake(friends: boolean): Interactable | null {
    const s = this.s;
    let best: Interactable | null = null;
    let bestD = s.t.Brain.HuntRadius;
    for (const c of this.api.creatures()) {
      if (!friends && this.api.isBonded(c)) continue;
      if (this.api.isBonded(c) && s.isServant(c)) continue; // leave her working servants alone
      if (this.api.notForBrain?.(c) || s.possessBlock(c, true)) continue;
      const p = this.api.where(c);
      if (!p) continue;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private goTake(it: Interactable): boolean {
    if (this.approach(it, this.s.t.Possess.Reach * this.s.t.Brain.TakeReachFraction)) return !this.s.possess(it);
    return true;
  }

  private ownBody(): void {
    const s = this.s;
    const bolt = s.skill('spirit_bolt').Range;
    // A body the player sent her to take comes first.
    if (s.sendTarget >= 0) {
      const tg = this.api.creatures().find((c) => c.index === s.sendTarget);
      const why = tg ? s.possessBlock(tg, true) : 'gone';
      if (!tg || why) s.sendTarget = -1;
      else {
        this.goTake(tg);
        return;
      }
    }
    this.trySkills();
    const fightAt = (foe: Interactable) => {
      this.approach(foe, bolt * s.t.Brain.BoltApproachFraction);
    };
    if (s.passive) {
      const foe = this.defendFrom()[0];
      if (foe) return fightAt(foe);
      if (s.mode === 'guard' || s.mode === 'manage') return this.follow();
      const body = this.bodyToTake(s.mode === 'gather');
      if (body) {
        this.goTake(body);
        return;
      }
      return this.follow();
    }
    const threats = this.threats();
    if ((s.mode === 'smart' || s.mode === 'guard') && threats.length) return fightAt(threats[0]);
    if (s.mode === 'guard' || s.mode === 'manage') return this.follow();
    // hunt / gather / smart: take a body, weakening one first when none can be taken yet
    const body = this.bodyToTake(s.mode === 'gather');
    if (body) {
      this.goTake(body);
      return;
    }
    if (s.mode === 'hunt' || s.mode === 'smart') {
      const prey = s.foesNear(s.x, s.z, s.t.Brain.HuntRadius)[0];
      if (prey) return fightAt(prey.it);
    }
    this.follow();
  }

  private inBody(): void {
    const s = this.s;
    const h = s.hostIt();
    if (!h) return;
    this.trySkills();
    const tr = this.api.trunk();
    if (s.passive) return this.passiveBody(h, tr);
    const want = (): 'guard' | 'hunt' | 'gather' => {
      if (s.mode === 'guard' || s.mode === 'manage') return 'guard';
      if (s.mode === 'gather') return 'gather';
      return s.mode === 'smart' && this.threats().length ? 'guard' : 'hunt';
    };
    const w = want();
    const now = this.api.orderOf(h);
    if (w === now) return;
    if (w === 'gather' && this.api.giveGather(h)) return;
    if (w === 'guard') this.api.giveGuard(h, tr.x, tr.z);
    else this.api.giveHunt(h);
  }

  /** Passive in a body: turn on an attacker while there is one, else gather, else wait by the tree. */
  private passiveBody(h: Interactable, tr: { x: number; z: number }): void {
    const now = this.api.orderOf(h);
    const foe = this.defendFrom()[0];
    if (foe) {
      if (now !== 'attack' && this.api.giveAttack?.(h, foe)) return;
      if (now !== 'attack' && now !== 'guard') this.api.giveGuard(h, tr.x, tr.z);
      return;
    }
    if (now === 'gather') return;
    if (this.api.giveGather(h)) return;
    if (now !== 'move') this.api.giveMove?.(h, tr.x, tr.z);
  }

  private manageServants(): void {
    const s = this.s;
    const tr = this.api.trunk();
    const threat = s.passive ? this.defendFrom().length > 0 : this.threats().length > 0;
    for (const i of s.servants) {
      const c = this.api.creatures().find((x) => x.index === i);
      if (!c || !this.api.isBonded(c) || s.holds(c) || this.api.isFallen(c)) continue;
      const cur = this.api.orderOf(c);
      if (cur && this.managed.get(i) !== cur) continue; // the player's order: keep it
      let next: OrderKind;
      if (threat) {
        next = 'guard';
        if (cur !== next) this.api.giveGuard(c, tr.x, tr.z);
      } else if (!s.passive && s.foesNear(tr.x, tr.z, s.t.Brain.HuntRadius).some((f) => f.it.getLevel() <= c.getLevel())) {
        next = 'hunt';
        if (cur !== next) this.api.giveHunt(c);
      } else {
        next = 'gather';
        if (cur !== next && !this.api.giveGather(c)) continue;
      }
      this.managed.set(i, next);
    }
  }
}
