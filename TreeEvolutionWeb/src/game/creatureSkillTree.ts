// Friend skill tree: a creature earns PointsPerLevel skill points for every level above 1. A point goes
// into one of six stats (Health / Attack / Defense / Speed as a % of its level value, Stamina / Mana as a
// flat amount) or into its species' abilities (creatureAbilities.ts):
//  - unlock an ability before its level (EarlyUnlockPoints),
//  - rank an unlocked ability (no cap unless MaxRank is set; stronger, longer, cheaper down to MinCostFraction),
//  - buy a branch node once the ability has NeedRank ranks (a new effect).
// The player spends a friend's points in its Skill Tree menu or sets it to Auto (spends by the species'
// Auto list). Wild creatures spend theirs at random on stats, ranks and nodes they can take. Every spend
// is kept in order, so when a creature loses levels (a revive) the newest spends are refunded first.
// Points a creature spent while wild are refunded once it becomes a friend, so the player picks its build.
// Saved by layout index.
import type { AbilityDef, AbilityId, SkillNodeDef, SkillTreeTuning, StatDef, StatId } from '../data/beastTypes';
import type { Interactable } from './interactable';

/** One spend: 'stat:health', 'unlock:dash', 'rank:kick', 'node:double_kick'. */
export type SpendKey = string;

export interface SkillTreeHost {
  isFriendly(it: Interactable): boolean;
  /** The species' abilities (unlock order). */
  abilities(it: Interactable): AbilityDef[];
  rand(): number;
}

interface Alloc {
  log: SpendKey[];
  auto: boolean;
  /** The log was spent while wild (refunded when it becomes a friend). */
  wild: boolean;
}

export type SkillTreeSave = Record<string, { l: SpendKey[]; a: boolean; w?: boolean }>;

const MAX_SPENDS_PER_TICK = 50; // safety: a creature never spends more than this in one go

export class CreatureSkillTree {
  private allocs = new Map<number, Alloc>();
  private nextAuto = 0;

  constructor(
    private t: SkillTreeTuning,
    private host: SkillTreeHost,
  ) {}

  private alloc(it: Interactable): Alloc {
    let a = this.allocs.get(it.index);
    if (!a) {
      a = { log: [], auto: false, wild: false };
      this.allocs.set(it.index, a);
    }
    return a;
  }

  private count(it: Interactable, key: SpendKey): number {
    return this.allocs.get(it.index)?.log.filter((k) => k === key).length ?? 0;
  }

  stat(id: StatId): StatDef {
    return this.t.Stats.find((s) => s.Id === id)!;
  }

  node(id: string): SkillNodeDef | undefined {
    return this.t.Nodes.find((n) => n.Id === id);
  }

  /** Branch nodes of one ability, in NeedRank order. */
  nodesOf(ability: AbilityId): SkillNodeDef[] {
    return this.t.Nodes.filter((n) => n.Ability === ability).sort((a, b) => a.NeedRank - b.NeedRank);
  }

  earned(it: Interactable): number {
    return this.t.PointsPerLevel * Math.max(0, it.getLevel() - 1);
  }

  spent(it: Interactable): number {
    return (this.allocs.get(it.index)?.log ?? []).reduce((n, k) => n + this.costOf(it, k, true), 0);
  }

  /** Unspent points. */
  points(it: Interactable): number {
    return Math.max(0, this.earned(it) - this.spent(it));
  }

  statPoints(it: Interactable, id: StatId): number {
    return this.count(it, `stat:${id}`);
  }

  rank(it: Interactable, id: AbilityId): number {
    return this.count(it, `rank:${id}`);
  }

  hasNode(it: Interactable, id: string): boolean {
    return this.count(it, `node:${id}`) > 0;
  }

  boughtEarly(it: Interactable, id: AbilityId): boolean {
    return this.count(it, `unlock:${id}`) > 0;
  }

  /** Unlocked by its level, or bought early. */
  unlocked(it: Interactable, def: AbilityDef): boolean {
    return it.getLevel() >= def.UnlockLevel || this.boughtEarly(it, def.Id);
  }

  /** Health / Attack / Defense / Speed multiplier (1 + PerPoint × points). */
  scale(it: Interactable, id: StatId): number {
    const s = this.stat(id);
    return s.Percent ? 1 + s.PerPoint * this.statPoints(it, id) : 1;
  }

  /** Stamina / Mana added on top of the level value. */
  flat(it: Interactable, id: StatId): number {
    const s = this.stat(id);
    return s.Percent ? 0 : s.PerPoint * this.statPoints(it, id);
  }

  /** Points needed for an early unlock of `def` (0 = cannot be bought early). */
  earlyCost(def: AbilityDef): number {
    return this.t.EarlyUnlockPoints[String(def.UnlockLevel)] ?? 0;
  }

  /** Points a spend costs (`owned`: the cost it had when bought, for the refund maths). */
  private costOf(it: Interactable, key: SpendKey, owned = false): number {
    const [kind, id] = key.split(':');
    if (kind === 'node') return this.node(id)?.Cost ?? 0;
    if (kind === 'unlock') {
      const def = this.host.abilities(it).find((a) => a.Id === id);
      return def ? this.earlyCost(def) : 0;
    }
    return owned || kind === 'stat' || kind === 'rank' ? 1 : 0;
  }

  /** Cost of a spend for the menu. */
  cost(it: Interactable, key: SpendKey): number {
    return this.costOf(it, key);
  }

  /** '' when `key` can be bought now, otherwise why not. */
  block(it: Interactable, key: SpendKey): string {
    if (!it.isCreatureForm()) return 'Only living creatures';
    const [kind, id] = key.split(':');
    const free = this.points(it);
    const need = (n: number) => (free >= n ? '' : `Needs ${n} point${n === 1 ? '' : 's'}`);
    if (kind === 'stat') return this.t.Stats.some((s) => s.Id === id) ? need(1) : 'Unknown stat';
    const ability = (aid: string) => this.host.abilities(it).find((a) => a.Id === aid);
    if (kind === 'unlock') {
      const def = ability(id);
      if (!def) return 'Not its ability';
      if (this.unlocked(it, def)) return 'Already unlocked';
      const c = this.earlyCost(def);
      return c > 0 ? need(c) : `Unlocks at Lv ${def.UnlockLevel}`;
    }
    if (kind === 'rank') {
      const def = ability(id);
      if (!def) return 'Not its ability';
      if (!this.unlocked(it, def)) return 'Unlock it first';
      if (this.rank(it, def.Id) >= (this.t.MaxRank ?? Infinity)) return 'Max rank';
      return need(1);
    }
    if (kind === 'node') {
      const n = this.node(id);
      const def = n && ability(n.Ability);
      if (!n || !def) return 'Not its skill';
      if (this.hasNode(it, n.Id)) return 'Learned';
      if (!this.unlocked(it, def)) return `Unlock ${def.DisplayName} first`;
      if (this.rank(it, def.Id) < n.NeedRank) return `Needs ${def.DisplayName} rank ${n.NeedRank}`;
      return need(n.Cost);
    }
    return 'Unknown';
  }

  /** Spends points on `key`; false when it cannot. */
  spend(it: Interactable, key: SpendKey): boolean {
    if (this.block(it, key)) return false;
    this.alloc(it).log.push(key);
    return true;
  }

  isAuto(it: Interactable): boolean {
    return this.allocs.get(it.index)?.auto ?? false;
  }

  setAuto(it: Interactable, on: boolean): void {
    this.alloc(it).auto = on;
    if (on) this.autoSpend(it);
  }

  /** Refunds every point (the menu's Reset). Auto stays as it was. */
  reset(it: Interactable): void {
    const a = this.allocs.get(it.index);
    if (a) {
      a.log = [];
      a.wild = false;
    }
  }

  /** A creature that lost levels gives back its newest spends until it is not over budget. */
  private trim(it: Interactable): void {
    const a = this.allocs.get(it.index);
    while (a && a.log.length && this.spent(it) > this.earned(it)) a.log.pop();
  }

  /** The Auto list turned into a spend for this creature now ('' = nothing affordable). */
  private autoKey(it: Interactable): SpendKey {
    const list = this.t.Auto[it.originalId] ?? [];
    for (const k of list) {
      for (const key of this.keysFor(it, k)) if (!this.block(it, key)) return key;
    }
    // The list is done (or blocked): any stat keeps the points working.
    return this.t.Stats.map((s) => `stat:${s.Id}`).find((key) => !this.block(it, key)) ?? '';
  }

  /** What an Auto entry means: a stat, a node, or an ability (its rank, or an early unlock). */
  private keysFor(it: Interactable, k: string): SpendKey[] {
    if (this.t.Stats.some((s) => s.Id === k)) return [`stat:${k}`];
    if (this.node(k)) return [`node:${k}`];
    const def = this.host.abilities(it).find((a) => a.Id === k);
    if (!def) return [];
    return this.unlocked(it, def) ? [`rank:${k}`] : [`unlock:${k}`];
  }

  /** Spends all of a friend's points by its Auto list. Each list entry is taken once per pass, so ranks
   *  and stats grow together instead of one maxing out first. */
  private autoSpend(it: Interactable): void {
    const list = this.t.Auto[it.originalId] ?? [];
    for (let n = 0; n < MAX_SPENDS_PER_TICK && this.points(it) > 0; n++) {
      let spentAny = false;
      for (const k of list) {
        const key = this.keysFor(it, k).find((x) => !this.block(it, x));
        if (key && this.spend(it, key)) spentAny = true;
        if (this.points(it) <= 0) return;
      }
      if (!spentAny) {
        const key = this.autoKey(it);
        if (!key || !this.spend(it, key)) return;
      }
    }
  }

  /** Every way a wild creature may spend a point now: stats, ranks of what it has, nodes it qualifies for. */
  private wildKeys(it: Interactable): SpendKey[] {
    const out = this.t.Stats.map((s) => `stat:${s.Id}`);
    for (const def of this.host.abilities(it)) {
      if (!this.unlocked(it, def)) continue;
      out.push(`rank:${def.Id}`);
      for (const n of this.nodesOf(def.Id)) out.push(`node:${n.Id}`);
    }
    return out.filter((k) => !this.block(it, k));
  }

  private wildSpend(it: Interactable): void {
    if (this.points(it) > 0) this.alloc(it).wild = true;
    for (let n = 0; n < MAX_SPENDS_PER_TICK && this.points(it) > 0; n++) {
      const keys = this.wildKeys(it);
      if (!keys.length) return;
      this.spend(it, keys[Math.floor(this.host.rand() * keys.length) % keys.length]);
    }
  }

  /** World time: refunds after level loss; Auto friends and wild creatures spend their points. */
  tick(list: Iterable<Interactable>, now: number): void {
    if (now < this.nextAuto) return;
    this.nextAuto = now + this.t.AutoSeconds;
    for (const it of list) {
      if (!it.isCreatureForm() || !it.isAvailable()) continue;
      const a = this.allocs.get(it.index);
      const friend = this.host.isFriendly(it);
      if (friend && a?.wild) {
        a.log = []; // a new friend: the player spends its points
        a.wild = false;
      }
      this.trim(it);
      if (!friend) this.wildSpend(it);
      else if (this.isAuto(it)) this.autoSpend(it);
    }
  }

  /** Card / menu text for a stat's current bonus. */
  statText(it: Interactable, id: StatId): string {
    const s = this.stat(id);
    const n = this.statPoints(it, id);
    return s.Percent ? `+${Math.round(s.PerPoint * n * 100)}%` : `+${(s.PerPoint * n).toFixed(1)}`;
  }

  /** A creature that comes back as a new one (respawn) starts with no spends. */
  forget(it: Interactable): void {
    this.allocs.delete(it.index);
  }

  toSave(): SkillTreeSave {
    const out: SkillTreeSave = {};
    for (const [i, a] of this.allocs) if (a.log.length || a.auto) out[i] = a.wild ? { l: [...a.log], a: a.auto, w: true } : { l: [...a.log], a: a.auto };
    return out;
  }

  restore(s: SkillTreeSave | undefined): void {
    this.allocs.clear();
    if (!s) return;
    for (const [k, v] of Object.entries(s)) {
      const i = Number(k);
      if (!Number.isInteger(i) || !v || !Array.isArray(v.l)) continue;
      this.allocs.set(i, { log: v.l.filter((x) => typeof x === 'string'), auto: !!v.a, wild: !!v.w });
    }
  }
}
