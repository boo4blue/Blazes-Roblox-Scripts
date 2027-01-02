// Orders for friendly creatures (Step 6a, needs the Beast Command power). One order per creature:
//  - stay: hold the spot it is on;          - move: go to a tapped spot and hold it there;
//  - follow: go to an object and keep close (follows creatures around);
//  - gather: carry up to CarryAmount resource units from an object to the trunk, again and again;
//  - attack: strike a wild creature until it dies (kills pay the tree Evolution, the attacker XP);
//  - guard: hold a spot and attack wild creatures that come within GuardRadius;
//  - hunt: attack the nearest wild creature anywhere in the clearing at or below its own level, again
//    and again; waits where it is while there is none;
//  - adventure: walk to the clearing edge, leave for AdventureSeconds, come back with loot and XP;
//  - followSpirit / followMe: keep within FollowDistance of the Spirit Servant / of whatever the player
//    controls now (the tree, her, or the body she is in);
//  - guardSpirit / guardTree: guard (GuardRadius) round her / round the trunk, moving with her;
//  - assist: follow the player and attack what the player attacks (playerFocus.ts).
// Auto Fight (a per-creature switch, not an order): with no order, it attacks wild creatures within
// AutoFightRadius of itself.
// Orders beat drinking (pondDrinking.ts). The creature AI (world/creature.ts) asks task() where to go
// and calls act() while it is there. World time throughout. Fights are real: wild creatures fight back
// and can kill a friend (creatureCombat.ts); a badly hurt fighter goes to rest at the trunk first.
import type { BeastTuning } from '../data/beastTypes';
import { RANK } from '../data/rankTypes';
import type { ResourceId } from '../core/resourceLedger';
import type { TreeContext } from './actionEvaluator';
import { killPoints, formatPoints } from './creatureStats';
import type { Interactable } from './interactable';
import { questBus } from './questEvents';
import { monsterTier, rankDamageFactor } from './treeRank';

export type OrderKind = 'stay' | 'move' | 'follow' | 'gather' | 'attack' | 'guard' | 'hunt' | 'adventure' | 'followSpirit' | 'followMe' | 'guardSpirit' | 'guardTree' | 'assist';
/** Orders that need no target or spot (the monster screen gives these to many at once). */
export type SimpleOrder = 'stay' | 'hunt' | 'adventure' | 'followSpirit' | 'followMe' | 'guardSpirit' | 'guardTree' | 'assist';
export const SIMPLE_ORDERS: readonly SimpleOrder[] = ['stay', 'hunt', 'adventure', 'followSpirit', 'followMe', 'guardSpirit', 'guardTree', 'assist'];
/** Orders that put a creature in fights (it retreats to the trunk when badly hurt). */
export const FIGHT_ORDERS: readonly OrderKind[] = ['attack', 'guard', 'hunt', 'guardSpirit', 'guardTree', 'assist'];
/** Orders that need a tapped spot or object first. */
export type SpotOrder = 'move' | 'guard';
export type TargetOrder = 'follow' | 'gather' | 'attack';

type Phase = 'go' | 'back' | 'away';

interface Order {
  kind: OrderKind;
  x: number;
  z: number;
  target: number; // interactable index, -1 = none
  phase: Phase;
  carry: Partial<Record<ResourceId, number>>;
  until: number; // adventure: world time it comes back
  nextStrike: number;
  foe: number; // guard / hunt: creature being chased, -1 = none
}

/** What the creature AI is asked to do (see world/creature.ts). */
export interface OrderTask {
  x: number;
  z: number;
  /** m: this close to (x, z) counts as there. */
  reach: number;
  /** Called every world tick while there; false = re-plan (ask task() again). */
  act(dt: number, x: number, z: number): boolean;
}

export interface OrderHost {
  byIndex(i: number): Interactable | undefined;
  creatures(): Interactable[];
  isFriendly(it: Interactable): boolean;
  trunk(): { x: number; z: number };
  clearingRadius: number;
  ponds: { x: number; z: number; radius: number }[];
  tree(): TreeContext;
  grantXp(it: Interactable, xp: number): void;
  now(): number;
  rand(): number;
  notify(text: string): void;
  /** Attack multiplier of a creature (a revived friend is weakened for a while); 1 = normal. */
  attackScale?(it: Interactable): number;
  /** `victim` is about to be hit by `attacker` (it may fight back: creatureCombat.ts). */
  provoked?(victim: Interactable, attacker: Interactable): void;
  /** Where the Spirit Servant is (null: not summoned, faded, or inside a body: then where that body is). */
  spirit?(): { x: number; z: number } | null;
  /** Where whatever the player controls now is (the trunk when it is the tree). */
  leader?(): { x: number; z: number } | null;
  /** The creature the player is attacking now (playerFocus.ts), or null. */
  playerFoe?(): Interactable | null;
}

export type OrderSave = Record<string, { k: OrderKind; x: number; z: number; t: number; p: Phase; c: Partial<Record<ResourceId, number>>; u: number }>;

const KINDS: OrderKind[] = ['stay', 'move', 'follow', 'gather', 'attack', 'guard', 'hunt', 'adventure', 'followSpirit', 'followMe', 'guardSpirit', 'guardTree', 'assist'];

export function nameOf(it: Interactable): string {
  const name = it.definition?.DisplayName ?? 'thing';
  const lv = it.isCreatureForm() ? it.getLevel() : 0;
  return lv > 0 ? `${name} Lv ${lv}` : name;
}

function holdsSomething(it: Interactable): boolean {
  return (it.definition?.Holds ?? []).some((h) => h.Capacity > 0);
}

export class MonsterOrders {
  private orders = new Map<number, Order>();
  private autoFight = new Set<number>(); // creatures with Auto Fight on
  private auto = new Map<number, { nextStrike: number; foe: number }>();

  constructor(
    private t: BeastTuning,
    private host: OrderHost,
  ) {}

  private get o() {
    return this.t.Orders;
  }

  get(it: Interactable): OrderKind | null {
    return this.orders.get(it.index)?.kind ?? null;
  }

  isAway(it: Interactable): boolean {
    return this.orders.get(it.index)?.phase === 'away';
  }

  /** Why `target` cannot take this order from `it` ('' = it can). */
  targetBlock(kind: TargetOrder, it: Interactable, target: Interactable): string {
    if (target === it) return 'Pick something else';
    if (!target.isAvailable()) return 'That is gone';
    if (kind === 'attack') {
      if (!target.isCreatureForm()) return 'Only creatures can be attacked';
      if (this.host.isFriendly(target)) return 'It will not attack a friend';
      if (target.untouchable?.()) return 'It cannot be reached right now';
    }
    if (kind === 'gather' && (target.isCreatureForm() || !holdsSomething(target))) return 'There is nothing to gather there';
    return '';
  }

  /** Gives an order that needs no target. */
  give(it: Interactable, kind: SimpleOrder): void {
    const [x, , z] = it.origin();
    this.set(it, kind, x, z, -1);
  }

  giveSpot(it: Interactable, kind: SpotOrder, x: number, z: number): void {
    const s = this.spotFor(x, z);
    this.set(it, kind, s.x, s.z, -1);
  }

  /** False (and nothing changes) when the target is not valid. */
  giveTarget(it: Interactable, kind: TargetOrder, target: Interactable): boolean {
    if (this.targetBlock(kind, it, target)) return false;
    const [x, , z] = target.origin();
    this.set(it, kind, x, z, target.index);
    return true;
  }

  /** Back to doing what it likes. Returns from an adventure at once (without loot). */
  clear(it: Interactable): void {
    if (this.orders.get(it.index)?.phase === 'away') it.away = false;
    this.orders.delete(it.index);
  }

  private set(it: Interactable, kind: OrderKind, x: number, z: number, target: number): void {
    this.clear(it);
    this.orders.set(it.index, { kind, x, z, target, phase: 'go', carry: {}, until: 0, nextStrike: 0, foe: -1 });
  }

  /** A spot creatures can stand on: inside the clearing, off the water, clear of the trunk. */
  spotFor(x: number, z: number): { x: number; z: number } {
    const tr = this.host.trunk();
    const max = this.host.clearingRadius * this.o.AdventureEdgeFraction;
    const r = Math.hypot(x, z);
    if (r > max) {
      x *= max / r;
      z *= max / r;
    }
    for (const p of this.host.ponds) {
      const d = Math.hypot(x - p.x, z - p.z);
      const min = p.radius + this.o.SpotPondGap;
      if (d < min) {
        const a = d < 1e-6 ? 0 : Math.atan2(z - p.z, x - p.x);
        x = p.x + Math.cos(a) * min;
        z = p.z + Math.sin(a) * min;
      }
    }
    const d = Math.hypot(x - tr.x, z - tr.z);
    if (d < this.o.SpotTrunkGap) {
      const a = d < 1e-6 ? 0 : Math.atan2(z - tr.z, x - tr.x);
      x = tr.x + Math.cos(a) * this.o.SpotTrunkGap;
      z = tr.z + Math.sin(a) * this.o.SpotTrunkGap;
    }
    return { x, z };
  }

  /** Damage per strike for a creature of `level`. */
  attackDamage(level: number): number {
    return this.o.AttackBase + this.o.AttackPerLevel * Math.max(0, level - 1);
  }

  private end(it: Interactable): null {
    this.clear(it);
    return null;
  }

  reachOf(target: Interactable): number {
    return target.footprintRadius + this.o.TargetReachExtra;
  }

  /** What a creature at (x, z) should do now, or null (it does what it normally does). */
  task(it: Interactable, x: number, z: number): OrderTask | null {
    const o = this.orders.get(it.index);
    if (!o) return this.autoFight.has(it.index) ? this.autoTask(it, x, z) : null;
    if (!it.isCreatureForm() || !this.host.isFriendly(it)) return this.end(it);
    const t = this.plan(it, o, x, z);
    // A new order (or none) ends whatever the creature was doing for the old one.
    return t && { ...t, act: (dt, cx, cz) => this.orders.get(it.index) === o && t.act(dt, cx, cz) };
  }

  private plan(it: Interactable, o: Order, x: number, z: number): OrderTask | null {
    const hold = (): OrderTask => ({ x: o.x, z: o.z, reach: this.o.ArriveReach, act: () => true });
    switch (o.kind) {
      case 'stay':
      case 'move':
        return hold();
      case 'follow': {
        const tg = this.host.byIndex(o.target);
        if (!tg || !tg.isAvailable()) return this.end(it);
        return this.near(o, tg, () => true);
      }
      case 'attack': {
        const tg = this.host.byIndex(o.target);
        if (!tg || this.targetBlock('attack', it, tg)) return this.end(it);
        return this.near(o, tg, () => {
          if (!this.strike(it, tg, o)) return true;
          this.end(it);
          return false;
        });
      }
      case 'gather':
        return this.gatherTask(it, o);
      case 'guard':
        return this.guardTask(it, o);
      case 'hunt':
        return this.huntTask(it, o, x, z);
      case 'adventure':
        return this.adventureTask(it, o, x, z);
      case 'followSpirit':
      case 'followMe': {
        const a = this.anchor(o.kind);
        if (!a) return hold();
        o.x = a.x;
        o.z = a.z;
        return { x: a.x, z: a.z, reach: this.o.FollowDistance, act: () => this.anchorStill(o.kind, a) };
      }
      case 'guardSpirit':
      case 'guardTree': {
        const a = this.anchor(o.kind);
        if (!a) return hold();
        o.x = a.x;
        o.z = a.z;
        const g = this.guardTask(it, o, this.o.FollowDistance);
        if (o.foe >= 0) return g;
        return { ...g, act: (dt, cx, cz) => g.act(dt, cx, cz) && this.anchorStill(o.kind, a) };
      }
      case 'assist':
        return this.assistTask(it, o, hold);
    }
  }

  /** Where a following / guarding order is centred now (null: nobody there, e.g. the spirit is not summoned). */
  private anchor(kind: OrderKind): { x: number; z: number } | null {
    if (kind === 'guardTree') return this.host.trunk();
    if (kind === 'followSpirit' || kind === 'guardSpirit') return this.host.spirit?.() ?? null;
    return this.host.leader?.() ?? null;
  }

  /** The anchor has not moved far from `a` (half of FollowDistance): no need to re-plan yet. */
  private anchorStill(kind: OrderKind, a: { x: number; z: number }): boolean {
    const b = this.anchor(kind);
    return !!b && Math.hypot(b.x - a.x, b.z - a.z) < this.o.FollowDistance * 0.5;
  }

  /** "Attack what I attack": strike the player's foe; else keep close to the player. */
  private assistTask(it: Interactable, o: Order, hold: () => OrderTask): OrderTask {
    const foe = this.host.playerFoe?.() ?? null;
    if (foe && !this.targetBlock('attack', it, foe)) {
      o.foe = foe.index;
      return this.near(o, foe, () => {
        if (this.strike(it, foe, o)) {
          o.foe = -1;
          return false;
        }
        return this.host.playerFoe?.() === foe;
      });
    }
    o.foe = -1;
    const a = this.anchor('assist');
    if (!a) return hold();
    o.x = a.x;
    o.z = a.z;
    return { x: a.x, z: a.z, reach: this.o.FollowDistance, act: () => this.anchorStill('assist', a) && !this.host.playerFoe?.() };
  }

  /** Auto Fight with no order: the nearest wild creature within AutoFightRadius, or null (it does as it likes). */
  private autoTask(it: Interactable, x: number, z: number): OrderTask | null {
    if (!it.isCreatureForm() || !this.host.isFriendly(it) || it.away) return null;
    let st = this.auto.get(it.index);
    if (!st) this.auto.set(it.index, (st = { nextStrike: 0, foe: -1 }));
    const R = this.o.AutoFightRadius;
    let foe = st.foe >= 0 ? this.host.byIndex(st.foe) : undefined;
    if (foe && (this.targetBlock('attack', it, foe) || foe.horizontalDistanceFrom(x, z) > R * this.o.GuardLeaveFactor)) foe = undefined;
    if (!foe) {
      let best = R;
      for (const c of this.host.creatures()) {
        if (c === it || this.targetBlock('attack', it, c)) continue;
        const d = c.horizontalDistanceFrom(x, z);
        if (d <= best) {
          best = d;
          foe = c;
        }
      }
    }
    const s = st;
    s.foe = foe ? foe.index : -1;
    if (!foe) return null;
    const f = foe;
    const [fx, , fz] = f.origin();
    const reach = this.reachOf(f);
    return {
      x: fx,
      z: fz,
      reach,
      act: (_dt, cx, cz) => {
        if (f.horizontalDistanceFrom(cx, cz) > reach + this.o.ArriveReach) return false;
        if (this.strike(it, f, s)) s.foe = -1;
        return s.foe === f.index;
      },
    };
  }

  isAutoFight(it: Interactable): boolean {
    return this.autoFight.has(it.index);
  }

  setAutoFight(it: Interactable, on: boolean): void {
    if (on) this.autoFight.add(it.index);
    else {
      this.autoFight.delete(it.index);
      this.auto.delete(it.index);
    }
  }

  autoFightSave(): number[] {
    return [...this.autoFight];
  }

  restoreAutoFight(s: number[] | undefined): void {
    this.autoFight = new Set((s ?? []).filter((i) => Number.isInteger(i) && !!this.host.byIndex(i)));
    this.auto.clear();
  }

  /** Go to an object and stay close; `act` runs while close. */
  private near(o: Order, tg: Interactable, act: () => boolean): OrderTask {
    const [tx, , tz] = tg.origin();
    o.x = tx;
    o.z = tz;
    const reach = this.reachOf(tg);
    return {
      x: tx,
      z: tz,
      reach,
      act: (_dt, cx, cz) => {
        if (tg.horizontalDistanceFrom(cx, cz) > reach + this.o.ArriveReach) return false; // it moved: catch up
        return act();
      },
    };
  }

  /** Damage one strike by `it` deals to `tg`, before tg's defence (rank tiers scale it). */
  damageAgainst(it: Interactable, tg: Interactable): number {
    const lv = tg.getLevel();
    return this.attackDamage(it.getLevel()) * rankDamageFactor(RANK, monsterTier(RANK, it.getLevel()), lv > 0 ? monsterTier(RANK, lv) : 0) * (this.host.attackScale?.(it) ?? 1);
  }

  /** One strike (orders, and a possessed creature's Attack); true when the target died. quiet: no kill toast
   *  (a ruling boss's crew far away, game/bossCrewAi.ts). */
  strike(it: Interactable, tg: Interactable, o: { nextStrike: number }, scale = 1, quiet = false): boolean {
    const now = this.host.now();
    if (now < o.nextStrike) return false;
    o.nextStrike = now + this.o.AttackIntervalSeconds;
    // Read before the hit: a killed creature turns into its remains.
    const kind = tg.id;
    const preyName = tg.definition?.DisplayName ?? kind;
    const lv = tg.getLevel();
    const def = tg.levelDef();
    const dmg = this.damageAgainst(it, tg) * scale; // scale: an ability's power (Step 6c)
    this.host.provoked?.(tg, it); // first, so a victim that fights back does not flee from the hit
    const hit = tg.applyDamage(dmg, true);
    if (!hit.killed) return false;
    questBus.emit({ type: 'kill', target: kind, by: 'friend', level: lv });
    const name = it.definition?.DisplayName ?? 'creature';
    const prey = `${preyName}${lv > 0 ? ` Lv ${lv}` : ''}`;
    let text = `Your ${name} killed the ${prey}`;
    if (def) {
      const pts = killPoints(def, lv);
      this.host.tree().evolution.add(pts, 'kill');
      text += ` · Evolution +${formatPoints(pts)}`;
    }
    this.host.grantXp(it, this.o.KillXpPerLevel * Math.max(lv, 1));
    if (!quiet) this.host.notify(text);
    return true;
  }

  private carried(o: Order): number {
    return Object.values(o.carry).reduce((s, v) => s + (v ?? 0), 0);
  }

  private gatherTask(it: Interactable, o: Order): OrderTask | null {
    const tg = this.host.byIndex(o.target);
    const gone = !tg || !tg.isAvailable();
    if (o.phase === 'back' || (gone && this.carried(o) > 0)) {
      o.phase = 'back';
      const tr = this.host.trunk();
      return {
        x: tr.x,
        z: tr.z,
        reach: this.o.TrunkReach,
        act: () => {
          this.deliver(o);
          o.phase = 'go';
          if (gone) this.end(it);
          return false;
        },
      };
    }
    if (gone) return this.end(it);
    return this.near(o, tg, () => {
      let room = this.o.CarryAmount - this.carried(o);
      for (const h of tg.definition?.Holds ?? []) {
        if (room <= 0) break;
        const got = tg.take(h.Resource, Math.min(room, Math.floor(tg.amount(h.Resource))));
        if (got > 0) {
          o.carry[h.Resource] = (o.carry[h.Resource] ?? 0) + got;
          room -= got;
          tg.notifyCollected(got);
        }
      }
      const empty = (tg.definition?.Holds ?? []).every((h) => tg.amount(h.Resource) < 1);
      if (room <= 0 || (empty && this.carried(o) > 0)) {
        o.phase = 'back';
        return false;
      }
      return true; // wait here for it to grow back
    });
  }

  private deliver(o: Order): void {
    const res = this.host.tree().resources;
    for (const [id, v] of Object.entries(o.carry) as [ResourceId, number][]) {
      if (!(v > 0)) continue;
      const got = res.add(id, v);
      if (got > 0) questBus.emit({ type: 'absorb', resource: id, amount: got });
    }
    o.carry = {};
  }

  private guardTask(it: Interactable, o: Order, holdReach = this.o.ArriveReach): OrderTask {
    const R = this.o.GuardRadius;
    let foe = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
    if (foe && (this.targetBlock('attack', it, foe) || foe.horizontalDistanceFrom(o.x, o.z) > R * this.o.GuardLeaveFactor)) foe = undefined;
    if (!foe) {
      let best = R;
      for (const c of this.host.creatures()) {
        if (c === it || this.targetBlock('attack', it, c)) continue;
        const d = c.horizontalDistanceFrom(o.x, o.z);
        if (d <= best) {
          best = d;
          foe = c;
        }
      }
    }
    o.foe = foe ? foe.index : -1;
    if (!foe) return { x: o.x, z: o.z, reach: holdReach, act: () => !this.intruder(it, o) };
    const f = foe;
    const [fx, , fz] = f.origin();
    const reach = this.reachOf(f);
    return {
      x: fx,
      z: fz,
      reach,
      act: (_dt, cx, cz) => {
        if (f.horizontalDistanceFrom(cx, cz) > reach + this.o.ArriveReach) return false;
        if (this.strike(it, f, o)) o.foe = -1;
        return o.foe === f.index;
      },
    };
  }

  /** Prey for Auto Hunt: a wild creature at or below the hunter's level. */
  private huntable(it: Interactable, c: Interactable): boolean {
    return c !== it && !this.targetBlock('attack', it, c) && c.getLevel() <= it.getLevel();
  }

  private huntTask(it: Interactable, o: Order, x: number, z: number): OrderTask {
    let prey = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
    if (prey && !this.huntable(it, prey)) prey = undefined;
    if (!prey) {
      let best = Infinity;
      for (const c of this.host.creatures()) {
        if (!this.huntable(it, c)) continue;
        const d = c.horizontalDistanceFrom(x, z);
        if (d < best) {
          best = d;
          prey = c;
        }
      }
    }
    o.foe = prey ? prey.index : -1;
    if (!prey) {
      // Nothing to hunt: wait where it is until something shows up.
      o.x = x;
      o.z = z;
      return { x, z, reach: this.o.ArriveReach, act: () => !this.host.creatures().some((c) => this.huntable(it, c)) };
    }
    const f = prey;
    const [fx, , fz] = f.origin();
    const reach = this.reachOf(f);
    return {
      x: fx,
      z: fz,
      reach,
      act: (_dt, cx, cz) => {
        if (f.horizontalDistanceFrom(cx, cz) > reach + this.o.ArriveReach) return false;
        if (!this.huntable(it, f) || this.strike(it, f, o)) o.foe = -1;
        return o.foe === f.index;
      },
    };
  }

  /** A wild creature inside the guarded circle. */
  private intruder(it: Interactable, o: Order): boolean {
    return this.host.creatures().some((c) => c !== it && !this.targetBlock('attack', it, c) && c.horizontalDistanceFrom(o.x, o.z) <= this.o.GuardRadius);
  }

  private adventureTask(it: Interactable, o: Order, x: number, z: number): OrderTask {
    if (o.phase === 'away') {
      return {
        x,
        z,
        reach: Infinity,
        act: () => {
          if (this.host.now() < o.until) return true;
          it.away = false;
          this.orders.delete(it.index);
          this.payLoot(it);
          return false;
        },
      };
    }
    // Out to the clearing edge, straight away from the trunk.
    const tr = this.host.trunk();
    const a = Math.atan2(z - tr.z, x - tr.x);
    const edge = this.spotFor(Math.cos(a) * this.host.clearingRadius, Math.sin(a) * this.host.clearingRadius);
    o.x = edge.x;
    o.z = edge.z;
    return {
      x: edge.x,
      z: edge.z,
      reach: this.o.ArriveReach,
      act: () => {
        o.phase = 'away';
        o.until = this.host.now() + this.o.AdventureSeconds;
        it.away = true;
        return false;
      },
    };
  }

  /** Seconds left on an adventure (0 when not away). */
  awayLeft(it: Interactable): number {
    const o = this.orders.get(it.index);
    return o?.phase === 'away' ? Math.max(0, o.until - this.host.now()) : 0;
  }

  private payLoot(it: Interactable): void {
    const l = this.o.AdventureLoot;
    const lv = it.getLevel();
    const r = this.host.rand;
    const id = l.Resources[Math.min(l.Resources.length - 1, Math.floor(r() * l.Resources.length))];
    const amount = Math.round(l.AmountMin + (l.AmountMax - l.AmountMin) * r() + l.AmountPerLevel * lv);
    const tree = this.host.tree();
    const got = tree.resources.add(id, amount);
    const parts = [`${id === 'NatureEnergy' ? 'Nature Energy' : id} +${Math.round(got)}`];
    if (r() < l.EvolutionChance) {
      const pts = l.EvolutionMin + (l.EvolutionMax - l.EvolutionMin) * r();
      tree.evolution.add(pts, 'quest');
      parts.push(`Evolution +${formatPoints(pts)}`);
    }
    const xp = l.XpBase + l.XpPerLevel * lv;
    this.host.grantXp(it, xp);
    parts.push(`XP +${Math.round(xp)}`);
    this.host.notify(`Your ${it.definition?.DisplayName ?? 'creature'} is back from its adventure: ${parts.join(', ')}`);
  }

  /** Card line: what it is doing. */
  describe(it: Interactable): string {
    const o = this.orders.get(it.index);
    if (!o) return '';
    const tg = o.target >= 0 ? this.host.byIndex(o.target) : undefined;
    const tn = tg ? nameOf(tg) : 'it';
    switch (o.kind) {
      case 'stay':
        return 'Order: stay here';
      case 'move':
        return 'Order: go to a spot and wait';
      case 'follow':
        return `Order: go to the ${tn}`;
      case 'gather': {
        const c = Math.floor(this.carried(o) + 1e-6);
        return `Order: gather from the ${tn} · carrying ${c} / ${this.o.CarryAmount}`;
      }
      case 'attack':
        return `Order: attack the ${tn} · ${(this.attackDamage(it.getLevel()) * (this.host.attackScale?.(it) ?? 1)).toFixed(2)} damage per hit`;
      case 'guard': {
        const f = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
        return f ? `Order: guard a spot · fighting the ${nameOf(f)}` : `Order: guard a spot (${this.o.GuardRadius} m)`;
      }
      case 'hunt': {
        const f = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
        return f ? `Order: auto hunt · fighting the ${nameOf(f)}` : `Order: auto hunt · looking for prey up to Lv ${it.getLevel()}`;
      }
      case 'followSpirit':
        return this.host.spirit?.() ? 'Order: follow the spirit' : 'Order: follow the spirit · waiting, she is not here';
      case 'followMe':
        return 'Order: follow you';
      case 'guardSpirit':
      case 'guardTree': {
        const f = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
        const who = o.kind === 'guardTree' ? 'the tree' : 'the spirit';
        return f ? `Order: guard ${who} · fighting the ${nameOf(f)}` : `Order: guard ${who} (${this.o.GuardRadius} m)`;
      }
      case 'assist': {
        const f = o.foe >= 0 ? this.host.byIndex(o.foe) : undefined;
        return f ? `Order: attack what you attack · fighting the ${nameOf(f)}` : 'Order: attack what you attack · following you';
      }
      case 'adventure': {
        if (o.phase !== 'away') return 'Order: adventure · heading out';
        const s = Math.ceil(this.awayLeft(it));
        return `Away adventuring · back in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      }
    }
  }

  /** A creature that died and came back is a new one. */
  forget(it: Interactable): void {
    this.orders.delete(it.index);
    this.setAutoFight(it, false);
    it.away = false;
  }

  toSave(): OrderSave {
    const out: OrderSave = {};
    for (const [i, o] of this.orders) out[i] = { k: o.kind, x: o.x, z: o.z, t: o.target, p: o.phase, c: { ...o.carry }, u: o.phase === 'away' ? o.until - this.host.now() : 0 };
    return out;
  }

  /** `byIndex` must already resolve. Adventures carry on with the time they had left. */
  restore(s: OrderSave | undefined): void {
    for (const i of this.orders.keys()) {
      const it = this.host.byIndex(i);
      if (it) it.away = false;
    }
    this.orders.clear();
    if (!s) return;
    for (const [k, v] of Object.entries(s)) {
      const i = Number(k);
      const it = this.host.byIndex(i);
      if (!it || !v || !KINDS.includes(v.k) || !Number.isFinite(v.x) || !Number.isFinite(v.z)) continue;
      const phase: Phase = v.p === 'back' || v.p === 'away' ? v.p : 'go';
      const carry: Partial<Record<ResourceId, number>> = {};
      for (const [r, n] of Object.entries(v.c ?? {})) if (typeof n === 'number' && n > 0) carry[r as ResourceId] = n;
      const left = Number.isFinite(v.u) ? Math.max(0, v.u) : 0;
      this.orders.set(i, { kind: v.k, x: v.x, z: v.z, target: Number.isInteger(v.t) ? v.t : -1, phase, carry, until: this.host.now() + left, nextStrike: 0, foe: -1 });
      if (phase === 'away') it.away = true;
    }
  }
}
