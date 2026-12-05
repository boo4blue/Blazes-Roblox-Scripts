// Creatures drinking from essence ponds. While a creature drinks it uses DrainPerSecond essence, heals
// and gains XP: XpBase * (1 + XpPerEssence * pond essence) / level per second, so more essence is faster
// and stronger creatures gain less (never 0). Every XpPerLevel XP is one level; levels have no cap.
//  - wild creatures (and friendly ones set to "drink on their own") visit now and then when a pond with
//    essence is within LureRadius, drink for a while and leave;
//  - a friendly creature told to "Drink" goes to the nearest pond with essence (any distance) and drinks
//    until it is told to stop or the pond runs dry;
//  - other friendly creatures never drink.
// World time throughout. The creature AI (world/creature.ts) asks goal() where to go and calls sip()
// while it stands at the shore.
import type { EssenceTuning } from '../data/essenceTypes';
import type { CreatureBonds } from './creatureBond';
import type { EssencePond, EssencePonds } from './essencePond';
import type { Interactable } from './interactable';

export type DrinkOrder = 'command' | 'auto';
export type DrinkMode = 'wild' | 'free' | 'command' | 'off';

interface Visit {
  pond: number;
  drinkLeft: number; // world s; Infinity while commanded
  started: number;
  arrived: boolean;
}

export interface DrinkSave {
  xp: Record<string, number>;
  orders: Record<string, DrinkOrder>;
}

const SIP_FRESH = 0.5; // s: a creature that sipped this recently counts as drinking
const RETRY_SECONDS = 5; // a wild creature with no pond in range looks again this soon

export class PondDrinking {
  private xp = new Map<number, number>();
  private orders = new Map<number, DrinkOrder>();
  private visits = new Map<number, Visit>();
  private nextVisit = new Map<number, number>();
  private lastSip = new Map<number, number>();
  /** Called when a creature gains a level from drinking. */
  onLevel: ((it: Interactable, level: number) => void) | null = null;
  /** Takes part of a creature's XP before it lands (Spirit Servant split); returns what the creature keeps. */
  xpFilter: ((it: Interactable, amount: number) => number) | null = null;

  constructor(
    private t: EssenceTuning,
    readonly ponds: EssencePonds,
    private bonds: CreatureBonds,
    private now: () => number,
    private rand: () => number = Math.random,
  ) {}

  private get p() {
    return this.t.Pond;
  }

  get reach(): number {
    return this.p.DrinkReach;
  }

  private range(a: number, b: number): number {
    return a + (b - a) * this.rand();
  }

  /** XP per world second for a creature of `level` at a pond holding `essence`. */
  xpRate(level: number, essence: number): number {
    return (this.p.XpBase * (1 + this.p.XpPerEssence * Math.max(essence, 0))) / Math.max(level, 1);
  }

  mode(it: Interactable): DrinkMode {
    if (!this.bonds.isFriendly(it)) return 'wild';
    const o = this.orders.get(it.index);
    return o === 'command' ? 'command' : o === 'auto' ? 'free' : 'off';
  }

  order(it: Interactable): DrinkOrder | null {
    return this.bonds.isFriendly(it) ? (this.orders.get(it.index) ?? null) : null;
  }

  /** Friendly only: drink now and keep drinking (on) or stop (off). */
  setCommand(it: Interactable, on: boolean): void {
    if (!this.bonds.isFriendly(it)) return;
    if (on) this.orders.set(it.index, 'command');
    else if (this.orders.get(it.index) === 'command') this.orders.delete(it.index);
    this.endVisit(it.index);
  }

  /** Friendly only: allow drinking on its own (like wild creatures do). Clears a Drink command. */
  setAuto(it: Interactable, on: boolean): void {
    if (!this.bonds.isFriendly(it)) return;
    if (on) this.orders.set(it.index, 'auto');
    else this.orders.delete(it.index);
    this.endVisit(it.index);
  }

  xpOf(it: Interactable): number {
    return this.xp.get(it.index) ?? 0;
  }

  isDrinking(it: Interactable): boolean {
    const v = this.visits.get(it.index);
    const s = this.lastSip.get(it.index);
    return !!v && v.arrived && s !== undefined && this.now() - s <= SIP_FRESH;
  }

  /** Pond a creature is going to / drinking at, or null. */
  visitPond(it: Interactable): EssencePond | null {
    const v = this.visits.get(it.index);
    return v ? (this.ponds.ponds[v.pond] ?? null) : null;
  }

  private endVisit(i: number): void {
    this.visits.delete(i);
    this.nextVisit.set(i, this.now() + this.range(this.p.VisitMinSeconds, this.p.VisitMaxSeconds));
  }

  /** Where a creature at (x, z) should go to drink now, or null (then it does what it normally does). */
  goal(it: Interactable, x: number, z: number): { x: number; z: number } | null {
    const i = it.index;
    if (!it.isCreatureForm() || !it.isAvailable()) {
      this.visits.delete(i);
      return null;
    }
    const mode = this.mode(it);
    if (mode === 'off') {
      this.visits.delete(i);
      return null;
    }
    const now = this.now();
    const v = this.visits.get(i);
    if (v) {
      const pond = this.ponds.ponds[v.pond];
      if (!pond || pond.essence <= 0 || (!v.arrived && mode !== 'command' && now - v.started > this.p.TravelTimeoutSeconds)) {
        this.endVisit(i);
        return null;
      }
      return this.ponds.shore(pond, x, z);
    }
    if (mode === 'command') {
      const pond = this.ponds.nearestWithEssence(x, z);
      if (!pond) return null;
      this.visits.set(i, { pond: pond.index, drinkLeft: Infinity, started: now, arrived: false });
      return this.ponds.shore(pond, x, z);
    }
    let next = this.nextVisit.get(i);
    if (next === undefined) {
      next = now + this.rand() * this.p.VisitMaxSeconds; // spread the first visits out
      this.nextVisit.set(i, next);
    }
    if (now < next) return null;
    const pond = this.ponds.nearestWithEssence(x, z, this.p.LureRadius);
    if (!pond) {
      this.nextVisit.set(i, now + RETRY_SECONDS);
      return null;
    }
    this.visits.set(i, { pond: pond.index, drinkLeft: this.range(this.p.DrinkMinSeconds, this.p.DrinkMaxSeconds), started: now, arrived: false });
    return this.ponds.shore(pond, x, z);
  }

  /** The creature is at the shore: drink for dt world seconds. False = stop drinking and move on. */
  sip(it: Interactable, dt: number): boolean {
    const i = it.index;
    const v = this.visits.get(i);
    if (!v || !it.isCreatureForm()) return false;
    const pond = this.ponds.ponds[v.pond];
    if (!pond || pond.essence <= 0) {
      this.endVisit(i);
      return false;
    }
    v.arrived = true;
    this.lastSip.set(i, this.now());
    this.sipFrom(it, pond, dt);
    if (Number.isFinite(v.drinkLeft)) {
      v.drinkLeft -= dt;
      if (v.drinkLeft <= 0) {
        this.endVisit(i);
        return false;
      }
    }
    return true;
  }

  /** Drinks from `pond` for dt world seconds (AI visits, and a possessed creature's Drink). False when it holds no essence. */
  sipFrom(it: Interactable, pond: EssencePond, dt: number): boolean {
    if (pond.essence <= 0 || !it.isCreatureForm()) return false;
    if (dt <= 0) return true;
    const essence = pond.essence;
    this.ponds.take(pond, this.p.DrainPerSecond * dt);
    this.grantXp(it, this.xpRate(it.getLevel(), essence) * dt);
    it.healBy(this.p.HealFractionPerSecond * it.maxHealth() * dt);
    return true;
  }

  /** Adds XP (drinking, Step 6 kills and adventures); every XpPerLevel is one level, no cap. */
  grantXp(it: Interactable, amount: number): void {
    if (this.xpFilter) amount = this.xpFilter(it, amount);
    this.addXp(it, amount);
  }

  /** Adds XP without the filter (the Spirit Servant's own share already applied). */
  addXp(it: Interactable, amount: number): void {
    if (!(amount > 0) || !it.isCreatureForm()) return;
    let level = it.getLevel();
    let xp = (this.xp.get(it.index) ?? 0) + amount;
    while (xp >= this.p.XpPerLevel) {
      xp -= this.p.XpPerLevel;
      level++;
      it.setLevel(level);
      this.onLevel?.(it, level);
    }
    this.xp.set(it.index, xp);
  }

  /** Recounts drinkers per pond (call once per frame). */
  tick(): void {
    for (const p of this.ponds.ponds) p.drinkers = 0;
    const now = this.now();
    for (const [i, v] of this.visits) {
      const s = this.lastSip.get(i);
      if (v.arrived && s !== undefined && now - s <= SIP_FRESH) {
        const p = this.ponds.ponds[v.pond];
        if (p) p.drinkers++;
      }
    }
  }

  /** A creature that died and came back is a new one. */
  forget(it: Interactable): void {
    const i = it.index;
    this.xp.delete(i);
    this.orders.delete(i);
    this.visits.delete(i);
    this.nextVisit.delete(i);
    this.lastSip.delete(i);
  }

  /** Test hook: make a creature's next visit due now. */
  visitNow(it: Interactable): void {
    this.visits.delete(it.index);
    this.nextVisit.set(it.index, this.now());
  }

  toSave(): DrinkSave {
    const xp: Record<string, number> = {};
    for (const [i, v] of this.xp) if (v > 0) xp[i] = v;
    const orders: Record<string, DrinkOrder> = {};
    for (const [i, o] of this.orders) orders[i] = o;
    return { xp, orders };
  }

  restore(s: DrinkSave | undefined): void {
    this.xp.clear();
    this.orders.clear();
    this.visits.clear();
    this.nextVisit.clear();
    this.lastSip.clear();
    if (!s) return;
    for (const [k, v] of Object.entries(s.xp ?? {})) {
      const i = Number(k);
      if (Number.isInteger(i) && typeof v === 'number' && Number.isFinite(v)) this.xp.set(i, Math.min(Math.max(v, 0), this.p.XpPerLevel));
    }
    for (const [k, o] of Object.entries(s.orders ?? {})) {
      const i = Number(k);
      if (Number.isInteger(i) && (o === 'command' || o === 'auto')) this.orders.set(i, o);
    }
  }
}
