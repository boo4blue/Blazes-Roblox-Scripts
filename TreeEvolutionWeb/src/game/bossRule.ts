// Bosses that rule an area for the tree (user 2026-12-06: "assign a boss to a area and the boss of that area
// needs to be dead or tamed before i can set them there when they are there no bosses spawn but they are on
// autopilot they have their own tamed monsters of their kind ..."). A tamed boss is given an area whose wild
// boss is gone (killed or tamed) and no other boss rules; while it rules there no wild boss rises
// (game/areaBosses.ts asks ruled()). It keeps a crew: the tamed followers of its kind when it first rules,
// plus one new member every CrewSpawnMinutes of play time (no cap unless MaxCrew is set). The player sets its focus:
// resources (the crew forages), hunting (kills in the area, the hauls are kept) or defend. The stock goes to
// the tree by courier: a crew member walks it to the trunk (game/bossCrewAi.ts moves them).
// Members can be moved between bosses, the tree and the Spirit Servant (ui/bossTab.ts, ui/monsterScreen.ts).
// A boss that dies loses its rule and its crew goes back to the tree. Numbers: bossRuleTuning.json.
import { BOSS_RULE, type BossFocus, type BossRuleTuning } from '../data/bossRuleTypes';
import type { ResourceId } from '../core/resourceLedger';
import type { AreaGroup, AreaSlot } from '../world/areaLife/areaPopulation';
import type { Interactable } from './interactable';
import { spotInArea } from './areaBosses';

export type Stock = Partial<Record<ResourceId, number>>;

export interface Courier {
  index: number;
  load: Stock;
  left: number; // play seconds before the load counts as delivered
  phase: 'go' | 'back';
}

export interface Rule {
  area: string | null; // null: rules nowhere now (its crew waits)
  focus: BossFocus;
  crew: Set<number>;
  posts: Map<number, { x: number; z: number }>; // crew member -> the spot it keeps to
  seat: { x: number; z: number } | null;
  stock: Stock;
  shipIn: number; // play s until any stock is sent anyway
  spawnIn: number; // play s until a new crew member
  courier: Courier | null;
}

export interface BossRuleHost {
  groups: readonly AreaGroup[];
  slot(index: number): AreaSlot | undefined;
  byIndex(index: number): Interactable | undefined;
  /** Brings a free area slot to life at (x, z), at `level` (areaPopulation.place). */
  place(s: AreaSlot, x: number, z: number, level: number): void;
  /** The spot it wanders round (saved for area slots by areaBosses; re-applied here on load). */
  setHome(it: Interactable, x: number, z: number): void;
  /** The wild boss reigning an area now, or null. */
  reigning(areaId: string): AreaSlot | null;
  isFriendly(it: Interactable): boolean;
  befriend(it: Interactable): void;
  isServant(it: Interactable): boolean;
  spiritBody(): Interactable | null;
  /** It has an order of its own (monsterOrders): that beats the autopilot. */
  hasOrder(it: Interactable): boolean;
  clearOrder(it: Interactable): void;
  /** Adds to the tree's storage; returns what fit. */
  deliver(id: ResourceId, amount: number): number;
  rand(): number;
  dry(x: number, z: number): boolean;
  notify(text: string): void;
}

export interface RuleSave {
  boss: number;
  area: string | null;
  focus: BossFocus;
  crew: number[];
  posts: Record<string, [number, number]>;
  seat: [number, number] | null;
  stock: Stock;
  shipIn: number;
  spawnIn: number;
  courier: { i: number; load: Stock; left: number; phase: 'go' | 'back' } | null;
}
export type BossRuleSave = RuleSave[];

const total = (s: Stock) => Object.values(s).reduce((a, v) => a + (v ?? 0), 0);
const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
export const stockText = (s: Stock) =>
  (Object.entries(s) as [ResourceId, number][])
    .filter(([, v]) => v > 0)
    .map(([k, v]) => `${k} ${fmt(v)}`)
    .join(' · ');

export class BossRule {
  private rules = new Map<number, Rule>();
  /** After any change the player makes (save). */
  onChange: () => void = () => {};

  constructor(
    private host: BossRuleHost,
    readonly t: BossRuleTuning = BOSS_RULE,
  ) {}

  /** Most crew members (Infinity = no cap). */
  get maxCrew(): number {
    return this.t.MaxCrew ?? Infinity;
  }

  private nameOf(it: Interactable): string {
    return it.definition?.DisplayName ?? 'boss';
  }

  private group(areaId: string): AreaGroup | undefined {
    return this.host.groups.find((g) => g.area.t.Id === areaId);
  }

  areaName(areaId: string): string {
    return this.group(areaId)?.area.t.Name ?? areaId;
  }

  /** Areas a boss could be given (every area with animals). */
  areas(): { id: string; name: string }[] {
    return this.host.groups.map((g) => ({ id: g.area.t.Id, name: g.area.t.Name }));
  }

  private alive(it: Interactable | undefined): it is Interactable {
    return !!it && it.isCreatureForm() && it.isAvailable() && it.getHealth() > 0;
  }

  /** A living, tamed boss (one of the tree's). */
  isTamedBoss(it: Interactable): boolean {
    return this.host.slot(it.index)?.role === 'boss' && this.alive(it) && this.host.isFriendly(it);
  }

  rule(boss: Interactable): Rule | undefined {
    return this.rules.get(boss.index);
  }

  /** The boss ruling an area, or null. */
  ruler(areaId: string): Interactable | null {
    for (const [i, r] of this.rules) if (r.area === areaId) return this.host.byIndex(i) ?? null;
    return null;
  }

  /** areaBosses: no wild boss rises in a ruled area. */
  ruled(areaId: string): boolean {
    return this.ruler(areaId) !== null;
  }

  /** The boss whose crew it is in, or null. */
  bossOf(it: Interactable): Interactable | null {
    for (const [i, r] of this.rules) if (r.crew.has(it.index)) return this.host.byIndex(i) ?? null;
    return null;
  }

  crewOf(boss: Interactable): Interactable[] {
    const r = this.rules.get(boss.index);
    return r ? [...r.crew].map((i) => this.host.byIndex(i)).filter((x): x is Interactable => this.alive(x)) : [];
  }

  /** Bosses with a rule (ruling an area or waiting with a crew), in index order. */
  bosses(): Interactable[] {
    return [...this.rules.keys()].sort((a, b) => a - b).map((i) => this.host.byIndex(i)).filter((x): x is Interactable => !!x);
  }

  /** Why the boss cannot rule the area ('' = it can). */
  assignBlock(boss: Interactable, areaId: string): string {
    if (this.host.slot(boss.index)?.role !== 'boss') return 'Only a boss can rule an area';
    if (!this.alive(boss) || !this.host.isFriendly(boss)) return 'It must be tamed and alive';
    if (this.host.spiritBody() === boss) return 'The Spirit Servant is inside it: let it go first';
    const g = this.group(areaId);
    if (!g) return 'No such area';
    const wild = this.host.reigning(areaId);
    if (wild) return `${g.kind.BossName} still reigns there: kill it or tame it first`;
    const other = this.ruler(areaId);
    if (other === boss) return `It already rules ${g.area.t.Name}`;
    if (other) return `${this.nameOf(other)} rules ${g.area.t.Name}: move it first`;
    return '';
  }

  /** Gives the boss the area ('' or why not). The first time, its kind's tamed followers become its crew. */
  assign(boss: Interactable, areaId: string): string {
    const why = this.assignBlock(boss, areaId);
    if (why) return why;
    const g = this.group(areaId)!;
    let r = this.rules.get(boss.index);
    if (!r) {
      r = { area: null, focus: 'gather', crew: new Set(), posts: new Map(), seat: null, stock: {}, shipIn: this.t.Courier.ShipMinutes * 60, spawnIn: this.t.CrewSpawnMinutes * 60, courier: null };
      this.rules.set(boss.index, r);
      const home = this.homeGroup(boss);
      for (const s of home?.followers ?? []) {
        const f = s.it;
        if (!f || !this.alive(f) || !this.host.isFriendly(f) || this.host.isServant(f) || this.host.spiritBody() === f || this.host.hasOrder(f) || this.bossOf(f)) continue;
        r.crew.add(f.index);
      }
    }
    r.area = areaId;
    r.spawnIn = this.t.CrewSpawnMinutes * 60;
    r.seat = spotInArea(g.area, this.t.SeatFraction, this.host.rand, this.host.dry);
    this.host.setHome(boss, r.seat.x, r.seat.z);
    for (const i of r.crew) this.postFor(r, i, g);
    this.host.notify(`${this.nameOf(boss)} now rules ${g.area.t.Name} · crew ${this.crewOf(boss).length}`);
    this.onChange();
    return '';
  }

  /** It stops ruling (no wild boss can rise there while it rules; afterwards one may). Its crew stays with it. */
  unassign(boss: Interactable): void {
    const r = this.rules.get(boss.index);
    if (!r?.area) return;
    const name = this.areaName(r.area);
    r.area = null;
    r.seat = null;
    this.host.notify(`${this.nameOf(boss)} left ${name} · a wild boss may rise there again`);
    this.onChange();
  }

  focus(boss: Interactable): BossFocus {
    return this.rules.get(boss.index)?.focus ?? 'gather';
  }

  setFocus(boss: Interactable, f: BossFocus): void {
    const r = this.rules.get(boss.index);
    if (!r || r.focus === f) return;
    r.focus = f;
    this.onChange();
  }

  /** Why it cannot join the boss's crew ('' = it can). */
  joinBlock(boss: Interactable, it: Interactable): string {
    if (!this.isTamedBoss(boss)) return 'That boss is not one of yours';
    if (!this.rules.get(boss.index)) return 'Give the boss an area first';
    if (it === boss) return 'A boss leads its crew';
    if (this.host.slot(it.index)?.role === 'boss') return 'A boss cannot serve another boss';
    if (!this.alive(it) || !this.host.isFriendly(it)) return 'It must be tamed and alive';
    if (this.host.spiritBody() === it) return 'The Spirit Servant is inside it';
    if (this.rules.get(boss.index)!.crew.has(it.index)) return 'It is already in that crew';
    if (this.crewOf(boss).length >= this.maxCrew) return `The crew is full (${this.maxCrew})`;
    return '';
  }

  /** Moves it into the boss's crew (out of any other). Its own order ends: the boss runs it now. */
  join(boss: Interactable, it: Interactable): string {
    const why = this.joinBlock(boss, it);
    if (why) return why;
    this.leave(it, true);
    const r = this.rules.get(boss.index)!;
    r.crew.add(it.index);
    this.host.clearOrder(it);
    const g = r.area ? this.group(r.area) : undefined;
    if (g) this.postFor(r, it.index, g);
    this.onChange();
    return '';
  }

  /** Out of its crew (to the tree, or the spirit: the caller decides). */
  leave(it: Interactable, quiet = false): void {
    for (const r of this.rules.values()) {
      if (!r.crew.delete(it.index)) continue;
      r.posts.delete(it.index);
      if (r.courier?.index === it.index) {
        // The load goes back into the stock.
        for (const [k, v] of Object.entries(r.courier.load) as [ResourceId, number][]) r.stock[k] = (r.stock[k] ?? 0) + v;
        r.courier = null;
      }
    }
    if (!quiet) this.onChange();
  }

  post(it: Interactable): { x: number; z: number } | null {
    for (const r of this.rules.values()) if (r.crew.has(it.index)) return r.posts.get(it.index) ?? null;
    return null;
  }

  private postFor(r: Rule, i: number, g: AreaGroup): void {
    const p = spotInArea(g.area, this.t.CrewSpreadFraction, this.host.rand, this.host.dry);
    r.posts.set(i, p);
    const it = this.host.byIndex(i);
    if (it) this.host.setHome(it, p.x, p.z);
  }

  private homeGroup(boss: Interactable): AreaGroup | undefined {
    return this.host.groups.find((g) => g.bosses.some((s) => s.index === boss.index));
  }

  /** Play seconds until the next crew member (Infinity: rules nowhere, the crew is full, or no room). */
  crewIn(boss: Interactable): number {
    const r = this.rules.get(boss.index);
    if (!r?.area || this.crewOf(boss).length >= this.maxCrew) return Infinity;
    if (!this.homeGroup(boss)?.followers.some((s) => s.it?.isConsumed())) return Infinity;
    return r.spawnIn;
  }

  /** The crew member carrying a load now, or null. */
  courier(boss: Interactable): Courier | null {
    return this.rules.get(boss.index)?.courier ?? null;
  }

  courierOf(it: Interactable): { boss: Interactable; c: Courier } | null {
    for (const [i, r] of this.rules) if (r.courier?.index === it.index) return { boss: this.host.byIndex(i)!, c: r.courier };
    return null;
  }

  /** A hunter's kill in the area (bossCrewAi): the haul goes into the stock. */
  addHaul(boss: Interactable, level: number): void {
    const r = this.rules.get(boss.index);
    if (!r) return;
    const h = this.t.Hunt;
    this.addStock(r, h.Resources, h.HaulPerKill + h.HaulPerKillLevel * Math.max(0, level));
  }

  private addStock(r: Rule, ids: ResourceId[], amount: number): void {
    const each = amount / ids.length;
    for (const id of ids) r.stock[id] = (r.stock[id] ?? 0) + each;
  }

  /** The courier reached the trunk: the load is the tree's. Returns the units delivered. */
  arrive(boss: Interactable): number {
    const r = this.rules.get(boss.index);
    const c = r?.courier;
    if (!r || !c || c.phase !== 'go') return 0;
    let got = 0;
    for (const [k, v] of Object.entries(c.load) as [ResourceId, number][]) if (v > 0) got += this.host.deliver(k, v);
    const who = this.host.byIndex(c.index);
    this.host.notify(`${this.nameOf(boss)}'s ${who?.definition?.DisplayName ?? 'courier'} brought ${fmt(got)} to the tree · ${stockText(c.load)}`);
    c.load = {};
    c.phase = 'back';
    return got;
  }

  /** The courier is back at its post. */
  back(boss: Interactable): void {
    const r = this.rules.get(boss.index);
    if (r?.courier?.phase === 'back') r.courier = null;
  }

  /** playDt: real seconds the game ran this frame. */
  update(playDt: number): void {
    for (const [i, r] of [...this.rules]) {
      const boss = this.host.byIndex(i);
      if (!boss || !this.isTamedBoss(boss)) {
        this.rules.delete(i);
        if (boss && r.area) this.host.notify(`${this.nameOf(boss)} is gone · ${this.areaName(r.area)} has no ruler and its crew is the tree's again`);
        this.onChange();
        continue;
      }
      for (const m of [...r.crew]) {
        const it = this.host.byIndex(m);
        if (!this.alive(it) || !this.host.isFriendly(it)) {
          r.crew.delete(m);
          r.posts.delete(m);
        }
      }
      this.updateCourier(boss, r, playDt);
      if (!r.area) continue;
      const crew = this.crewOf(boss);
      if (r.focus === 'gather') {
        const working = crew.filter((x) => r.courier?.index !== x.index && !this.host.hasOrder(x)).length;
        if (working > 0) this.addStock(r, this.t.Gather.Resources, (working * this.t.Gather.PerMemberPerMinute * playDt) / 60);
      }
      this.ship(r, crew, playDt);
      this.spawn(boss, r, playDt);
    }
  }

  private updateCourier(boss: Interactable, r: Rule, playDt: number): void {
    const c = r.courier;
    if (!c) return;
    const it = this.host.byIndex(c.index);
    if (!this.alive(it) || !this.host.isFriendly(it) || !r.crew.has(c.index)) {
      if (c.phase === 'go' && total(c.load) > 0) this.host.notify(`${this.nameOf(boss)}'s courier was lost with ${fmt(total(c.load))} resources`);
      r.courier = null;
      return;
    }
    c.left -= playDt;
    if (c.left > 0) return;
    if (c.phase === 'go') this.arrive(boss); // a stuck walker: the load still arrives
    r.courier = null;
  }

  private ship(r: Rule, crew: Interactable[], playDt: number): void {
    r.shipIn = Math.max(0, r.shipIn - playDt);
    const have = total(r.stock);
    if (r.courier || have <= 0 || (have < this.t.Courier.ShipAt && r.shipIn > 0)) return;
    const c = crew.find((x) => !this.host.hasOrder(x));
    if (!c) return;
    r.courier = { index: c.index, load: r.stock, left: this.t.Courier.MaxMinutes * 60, phase: 'go' };
    r.stock = {};
    r.shipIn = this.t.Courier.ShipMinutes * 60;
  }

  private spawn(boss: Interactable, r: Rule, playDt: number): void {
    const every = this.t.CrewSpawnMinutes * 60;
    r.spawnIn -= playDt;
    if (r.spawnIn > 0) return;
    r.spawnIn = every;
    const home = this.homeGroup(boss);
    const g = this.group(r.area!);
    const s = home?.followers.find((x) => x.it?.isConsumed());
    if (!home || !g || !s?.it || this.crewOf(boss).length >= this.maxCrew) return;
    const p = spotInArea(g.area, this.t.CrewSpreadFraction, this.host.rand, this.host.dry);
    const [lo, hi] = home.kind.Level;
    this.host.place(s, p.x, p.z, lo + Math.floor(this.host.rand() * (hi - lo + 1)));
    this.host.befriend(s.it);
    r.crew.add(s.index);
    r.posts.set(s.index, p);
    this.onChange();
  }

  /** What it is doing, for the monster screen ('' = not a boss or crew member). */
  describe(it: Interactable): string {
    const own = this.rules.get(it.index);
    if (own) {
      const f = this.t.Focuses.find((d) => d.Id === own.focus)!;
      return own.area ? `Rules ${this.areaName(own.area)} · focus ${f.Label}` : 'Rules no area · its crew waits';
    }
    const boss = this.bossOf(it);
    if (!boss) return '';
    const r = this.rules.get(boss.index)!;
    const name = this.nameOf(boss);
    if (r.courier?.index === it.index) return r.courier.phase === 'go' ? `Courier for ${name}: carrying ${fmt(total(r.courier.load))} to the tree` : `Courier for ${name}: heading back`;
    if (!r.area) return `Crew of ${name} · waiting (it rules no area)`;
    const f = this.t.Focuses.find((d) => d.Id === r.focus)!;
    return `Crew of ${name} · ${f.Label} in ${this.areaName(r.area)}`;
  }

  stockOf(boss: Interactable): Stock {
    return this.rules.get(boss.index)?.stock ?? {};
  }

  toSave(): BossRuleSave {
    return [...this.rules].map(([boss, r]) => {
      const posts: Record<string, [number, number]> = {};
      for (const [i, p] of r.posts) posts[i] = [p.x, p.z];
      const c = r.courier;
      return {
        boss,
        area: r.area,
        focus: r.focus,
        crew: [...r.crew],
        posts,
        seat: r.seat ? [r.seat.x, r.seat.z] : null,
        stock: { ...r.stock },
        shipIn: r.shipIn,
        spawnIn: r.spawnIn,
        courier: c ? { i: c.index, load: { ...c.load }, left: c.left, phase: c.phase } : null,
      };
    });
  }

  /** After the objects and areaBosses are restored. */
  restore(s: BossRuleSave | undefined): void {
    this.rules.clear();
    if (!Array.isArray(s)) return;
    const num = (n: unknown, d: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : d);
    const stock = (x: unknown): Stock => {
      const out: Stock = {};
      if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (this.t.Gather.Resources.includes(k as ResourceId) || this.t.Hunt.Resources.includes(k as ResourceId)) out[k as ResourceId] = num(v, 0);
      return out;
    };
    for (const e of s) {
      if (!e || this.host.slot(e.boss)?.role !== 'boss' || this.rules.has(e.boss)) continue;
      const area = typeof e.area === 'string' && this.group(e.area) && !this.ruled(e.area) ? e.area : null;
      const focus = this.t.Focuses.some((d) => d.Id === e.focus) ? e.focus : 'gather';
      const seat = area && Array.isArray(e.seat) && e.seat.every(Number.isFinite) ? { x: e.seat[0], z: e.seat[1] } : null;
      const r: Rule = { area, focus, crew: new Set(), posts: new Map(), seat, stock: stock(e.stock), shipIn: num(e.shipIn, this.t.Courier.ShipMinutes * 60), spawnIn: num(e.spawnIn, this.t.CrewSpawnMinutes * 60), courier: null };
      for (const i of Array.isArray(e.crew) ? e.crew : []) {
        if (!Number.isInteger(i) || i === e.boss || !this.host.byIndex(i) || this.bossOfIndex(i) !== null) continue;
        r.crew.add(i);
        const p = e.posts?.[i];
        if (Array.isArray(p) && p.every(Number.isFinite)) r.posts.set(i, { x: p[0], z: p[1] });
      }
      const c = e.courier;
      if (c && r.crew.has(c.i) && (c.phase === 'go' || c.phase === 'back')) r.courier = { index: c.i, load: stock(c.load), left: num(c.left, 0), phase: c.phase };
      this.rules.set(e.boss, r);
      // Homes of crews from outside the areas are not saved elsewhere.
      const boss = this.host.byIndex(e.boss);
      if (boss && seat) this.host.setHome(boss, seat.x, seat.z);
      for (const [i, p] of r.posts) {
        const it = this.host.byIndex(i);
        if (it) this.host.setHome(it, p.x, p.z);
      }
    }
  }

  private bossOfIndex(i: number): number | null {
    for (const [b, r] of this.rules) if (r.crew.has(i)) return b;
    return null;
  }
}
