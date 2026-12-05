// Step 6c: creature abilities. Each species has three, unlocked by level (beastTuning.json Abilities):
//  - Hare: Kick (double-damage hit + knockback), Dash (faster for a moment), Burrow (digs in: nothing
//    can hit it; a friend brings up Nutrients and sometimes a seed for the tree).
//  - Glowmoth: Glow Dust (foes close by are slowed), Soar (flies out of reach), Lure Light (draws
//    creatures of the other side to it).
// Friends and wild creatures use them on their own (think(): fights, chases, escapes, idle digging,
// luring prey for a hunt). The player can also trigger a friend's abilities from its card and while
// possessing it. Abilities cost the creature's own Stamina / Mana (creatureEnergy.ts); while possessed,
// Mana it does not have comes from the tree. World time throughout; active effects are not saved.
// Skill tree (creatureSkillTree.ts, optional): early unlocks, ranks (Power + RankPower × rank, Seconds ×
// (1 + RankSecondsStep × rank), costs × (1 − RankCostStep × rank)) and branch nodes:
//   stunning_kick (target frozen Value s), double_kick (second hit × Value), long_dash (+Value s),
//   second_wind (heals Value × max health), deep_dig (Nutrients × (1 + Value), seed chance × Value2),
//   ambush (coming up hits the nearest foe within Value2 m × Value), heavy_dust (slow × Value),
//   sleep_dust (foes frozen Value s), long_soar (+Value s), healing_wind (Value × max health / s while
//   up), wide_lure (Range × (1 + Value)), bright_lure (friends of its side in range heal Value × max / s).
import type { AbilityDef, AbilityId, AbilityTuning, SkillNodeDef, SkillTreeTuning } from '../data/beastTypes';
import type { CreatureEnergy } from './creatureEnergy';
import type { Interactable } from './interactable';
import type { OrderKind } from './monsterOrders';

export interface AbilityHost {
  /** Living creatures in the clearing (not away). */
  creatures(): Interactable[];
  isFriendly(it: Interactable): boolean;
  where(it: Interactable): { x: number; y: number; z: number } | null;
  trunk(): { x: number; z: number };
  now(): number;
  isPossessed(it: Interactable): boolean;
  treeMana(): number;
  spendTreeMana(n: number): boolean;
  /** One hit by `it` on `tg` × scale (a friend's kill pays as usual); true when tg died. */
  hit(it: Interactable, tg: Interactable, scale: number): boolean;
  /** Pushes a creature by (dx, dz) m if it can stand there. */
  shove(it: Interactable, dx: number, dz: number): void;
  order(it: Interactable): OrderKind | null;
  /** In a fight (it would not flee from a hit). */
  fighting(it: Interactable): boolean;
  /** Going back to rest at the trunk. */
  resting(it: Interactable): boolean;
  /** Adds Nutrients to the tree; returns what fitted. */
  nutrients(n: number): number;
  /** One seed into the tree's seed stock; false when it cannot keep seeds. */
  seed(): boolean;
  /** Visual effect of `it` using `def`, centred on (x, y, z). */
  fx(def: AbilityDef, it: Interactable, x: number, y: number, z: number, radius: number, seconds: number): void;
  notify(text: string): void;
  rand(): number;
  /** Freezes a creature for `seconds` (Stunning Kick, Sleep Dust). */
  stun?(it: Interactable, seconds: number): void;
}

/** What the skill tree tells the abilities (creatureSkillTree.ts implements it). */
export interface AbilityBoosts {
  unlocked(it: Interactable, def: AbilityDef): boolean;
  rank(it: Interactable, id: AbilityId): number;
  hasNode(it: Interactable, id: string): boolean;
}

interface Foe {
  c: Interactable;
  d: number;
}

const MAX_TICK_DT = 1; // world s: a long pause does not heal in one lump
const MIN_SLOW_FACTOR = 0.1; // Glow Dust never freezes a creature by slowing alone

export class CreatureAbilities {
  private ready = new Map<number, Map<AbilityId, number>>(); // world time it can be used again
  private active = new Map<number, Map<AbilityId, number>>(); // world time the effect ends
  private slowed = new Map<number, { until: number; factor: number }>();
  private nextThink = 0;
  private lastTick = -1;
  private tree: SkillTreeTuning | null = null;
  private boosts: AbilityBoosts | null = null;

  constructor(
    private t: AbilityTuning,
    private energy: CreatureEnergy,
    private host: AbilityHost,
  ) {}

  /** Hooks up the skill tree (ranks, early unlocks, branch nodes). */
  attachTree(t: SkillTreeTuning, boosts: AbilityBoosts): void {
    this.tree = t;
    this.boosts = boosts;
  }

  def(id: AbilityId): AbilityDef {
    return this.t.List.find((a) => a.Id === id)!;
  }

  /** The species' abilities, in unlock order. */
  list(it: Interactable): AbilityDef[] {
    return this.t.List.filter((a) => a.Species === it.originalId).sort((a, b) => a.UnlockLevel - b.UnlockLevel);
  }

  isUnlocked(it: Interactable, def: AbilityDef): boolean {
    return this.boosts ? this.boosts.unlocked(it, def) : it.getLevel() >= def.UnlockLevel;
  }

  unlocked(it: Interactable): AbilityDef[] {
    return this.list(it).filter((a) => this.isUnlocked(it, a));
  }

  // ---- numbers after the skill tree

  rank(it: Interactable, id: AbilityId): number {
    return this.boosts?.rank(it, id) ?? 0;
  }

  /** A branch node `it` has learned, or null. */
  private node(it: Interactable, id: string): SkillNodeDef | null {
    if (!this.boosts?.hasNode(it, id)) return null;
    return this.tree?.Nodes.find((n) => n.Id === id) ?? null;
  }

  power(it: Interactable, def: AbilityDef): number {
    let p = def.Power + (this.tree?.RankPower[def.Id] ?? 0) * this.rank(it, def.Id);
    if (def.Id === 'glow_dust') p = Math.max(MIN_SLOW_FACTOR, p * (this.node(it, 'heavy_dust')?.Value ?? 1));
    return p;
  }

  seconds(it: Interactable, def: AbilityDef): number {
    const extra = def.Id === 'dash' ? this.node(it, 'long_dash')?.Value : def.Id === 'soar' ? this.node(it, 'long_soar')?.Value : 0;
    return def.Seconds * (1 + (this.tree?.RankSecondsStep ?? 0) * this.rank(it, def.Id)) + (extra ?? 0);
  }

  range(it: Interactable, def: AbilityDef): number {
    return def.Id === 'lure_light' ? def.Range * (1 + (this.node(it, 'wide_lure')?.Value ?? 0)) : def.Range;
  }

  /** Stamina / Mana it pays (ranks make it cheaper). */
  cost(it: Interactable, def: AbilityDef): { stamina: number; mana: number } {
    const k = this.tree ? Math.max(this.tree.MinCostFraction, 1 - this.tree.RankCostStep * this.rank(it, def.Id)) : 1;
    return { stamina: def.Stamina * k, mana: def.Mana * k };
  }

  private isActive(it: Interactable, id: AbilityId): boolean {
    return (this.active.get(it.index)?.get(id) ?? -1) > this.host.now();
  }

  /** `id` is in effect on `it` now (visual effects). */
  isActiveFor(it: Interactable, id: AbilityId): boolean {
    return this.isActive(it, id);
  }

  /** Slowed by Glow Dust now. */
  isDrowsy(it: Interactable): boolean {
    const s = this.slowed.get(it.index);
    return !!s && s.until > this.host.now();
  }

  /** Underground or high in the air: nothing can hit or target it. */
  untouchable(it: Interactable): boolean {
    return this.isActive(it, 'burrow') || this.isActive(it, 'soar');
  }

  /** Burrowed: the body is hidden and it stays put. */
  hidden(it: Interactable): boolean {
    return this.isActive(it, 'burrow');
  }

  busy(it: Interactable): boolean {
    return this.isActive(it, 'burrow');
  }

  /** m above its normal flying height (Soar). */
  lift(it: Interactable): number {
    return this.isActive(it, 'soar') ? this.power(it, this.def('soar')) : 0;
  }

  /** Movement multiplier: Dash, and Glow Dust drowsiness. */
  speed(it: Interactable): number {
    let k = this.isActive(it, 'dash') ? this.power(it, this.def('dash')) : 1;
    const s = this.slowed.get(it.index);
    if (s && s.until > this.host.now()) k *= s.factor;
    return k;
  }

  /** Where a Lure Light draws `it` (at x, z), or null. Friends with an order are not drawn. */
  lureFor(it: Interactable, x: number, z: number): { x: number; z: number } | null {
    const friend = this.host.isFriendly(it);
    if (friend && this.host.order(it)) return null;
    const def = this.def('lure_light');
    for (const c of this.host.creatures()) {
      if (c === it || this.host.isFriendly(c) === friend || !this.isActive(c, 'lure_light')) continue;
      const p = this.host.where(c);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= this.range(c, def) && d > this.t.LureReach) return { x: p.x, z: p.z };
    }
    return null;
  }

  /** Card / HUD words for what it is doing ('' = nothing). */
  status(it: Interactable): string {
    const names: Record<AbilityId, string> = { kick: '', dash: 'Dashing', burrow: 'Burrowed', glow_dust: '', soar: 'Soaring', lure_light: 'Lure Light shining' };
    const out = this.list(it).filter((a) => names[a.Id] && this.isActive(it, a.Id)).map((a) => names[a.Id]);
    const s = this.slowed.get(it.index);
    if (s && s.until > this.host.now()) out.push('Drowsy');
    return out.join(' · ');
  }

  private activeLeft(it: Interactable, id: AbilityId): number {
    return Math.max(0, (this.active.get(it.index)?.get(id) ?? 0) - this.host.now());
  }

  cooldownLeft(it: Interactable, id: AbilityId): number {
    return Math.max(0, (this.ready.get(it.index)?.get(id) ?? 0) - this.host.now());
  }

  /** Creatures of the other side it could fight, nearest first. */
  private foes(it: Interactable, x: number, z: number): Foe[] {
    const friend = this.host.isFriendly(it);
    const out: Foe[] = [];
    for (const c of this.host.creatures()) {
      if (c === it || this.host.isFriendly(c) === friend || this.untouchable(c)) continue;
      const p = this.host.where(c);
      if (p) out.push({ c, d: Math.hypot(p.x - x, p.z - z) });
    }
    return out.sort((a, b) => a.d - b.d);
  }

  /** Mana it can spend: its own, plus the tree's while possessed. */
  private manaFor(it: Interactable): number {
    return this.energy.mana(it) + (this.host.isPossessed(it) ? this.host.treeMana() : 0);
  }

  /** '' when `it` can use the ability now, otherwise why not. */
  block(it: Interactable, id: AbilityId): string {
    const def = this.def(id);
    if (def.Species !== it.originalId) return 'Not its ability';
    if (!it.isCreatureForm() || !it.isAvailable()) return 'Only living creatures';
    if (!this.isUnlocked(it, def)) return `Unlocks at Lv ${def.UnlockLevel}`;
    if (this.busy(it)) return 'Underground';
    if (this.isActive(it, id)) return `Active · ${Math.ceil(this.activeLeft(it, id))} s left`;
    const cd = this.cooldownLeft(it, id);
    if (cd > 0) return `Ready in ${Math.ceil(cd)} s`;
    const c = this.cost(it, def);
    if (this.energy.stamina(it) + 1e-9 < c.stamina) return `Needs ${fmt(c.stamina)} Stamina`;
    if (this.manaFor(it) + 1e-9 < c.mana) return `Needs ${fmt(c.mana)} Mana`;
    if (id === 'kick' || id === 'glow_dust') {
      const p = this.host.where(it);
      const f = p ? this.foes(it, p.x, p.z)[0] : undefined;
      if (!f || f.d > def.Range) return `No foe within ${def.Range} m`;
    }
    return '';
  }

  /** Button text: costs and cooldown (after `it`'s ranks when given). */
  detail(def: AbilityDef, it?: Interactable): string {
    const c = it ? this.cost(it, def) : { stamina: def.Stamina, mana: def.Mana };
    const cost = [c.stamina > 0 ? `${fmt(c.stamina)} Stamina` : '', c.mana > 0 ? `${fmt(c.mana)} Mana` : ''].filter(Boolean).join(' + ');
    return `${cost} · ${def.CooldownSeconds} s · ${def.Description}`; // costs first: buttons cut long text
  }

  private pay(it: Interactable, def: AbilityDef): boolean {
    const c = this.cost(it, def);
    const own = this.energy.mana(it);
    const fromTree = this.host.isPossessed(it) ? Math.max(0, c.mana - own) : 0;
    if (fromTree > 0 && this.host.treeMana() + 1e-9 < fromTree) return false;
    if (!this.energy.spend(it, c.stamina, c.mana - fromTree)) return false;
    if (fromTree > 0) this.host.spendTreeMana(fromTree);
    return true;
  }

  /** Uses the ability; returns { ok, message } (message '' = nothing worth a toast). */
  use(it: Interactable, id: AbilityId): { ok: boolean; message: string } {
    const why = this.block(it, id);
    if (why) return { ok: false, message: why };
    const def = this.def(id);
    const p = this.host.where(it);
    if (!p || !this.pay(it, def)) return { ok: false, message: `Needs ${fmt(this.cost(it, def).mana)} Mana` };
    const now = this.host.now();
    if (!this.ready.has(it.index)) this.ready.set(it.index, new Map());
    this.ready.get(it.index)!.set(id, now + def.CooldownSeconds);
    const seconds = this.seconds(it, def);
    // Glow Dust's Seconds is how long its foes stay drowsy, not an effect on the moth itself.
    if (seconds > 0 && id !== 'glow_dust') {
      if (!this.active.has(it.index)) this.active.set(it.index, new Map());
      this.active.get(it.index)!.set(id, now + seconds);
    }
    const name = `${this.host.isFriendly(it) ? 'Your' : 'The'} ${it.definition?.DisplayName ?? 'creature'}`;
    switch (id) {
      case 'kick': {
        const f = this.foes(it, p.x, p.z)[0];
        const fp = this.host.where(f.c)!;
        const d = Math.max(f.d, 1e-3);
        let killed = this.host.hit(it, f.c, this.power(it, def));
        const twice = this.node(it, 'double_kick');
        if (!killed && twice) killed = this.host.hit(it, f.c, this.power(it, def) * twice.Value);
        if (!killed) {
          this.host.shove(f.c, ((fp.x - p.x) / d) * def.Knockback, ((fp.z - p.z) / d) * def.Knockback);
          const stun = this.node(it, 'stunning_kick');
          if (stun) this.host.stun?.(f.c, stun.Value);
        }
        this.host.fx(def, it, fp.x, fp.y, fp.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} kicks the ${f.c.definition?.DisplayName ?? 'creature'}${twice ? ' twice' : ''}` };
      }
      case 'glow_dust': {
        let n = 0;
        const sleep = this.node(it, 'sleep_dust');
        for (const f of this.foes(it, p.x, p.z)) {
          if (f.d > def.Range) break;
          this.slowed.set(f.c.index, { until: now + seconds, factor: this.power(it, def) });
          if (sleep) this.host.stun?.(f.c, sleep.Value);
          n++;
        }
        this.host.fx(def, it, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} scatters Glow Dust · ${n} ${sleep ? 'asleep' : 'drowsy'}` };
      }
      case 'dash': {
        const wind = this.node(it, 'second_wind');
        if (wind) it.healBy(wind.Value * it.maxHealth());
        this.host.fx(def, it, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} dashes` };
      }
      case 'burrow':
        this.host.fx(def, it, p.x, p.y, p.z, def.FxRadius, Math.max(def.FxSeconds, seconds));
        return { ok: true, message: `${name} burrows into the ground` };
      case 'soar':
        this.host.fx(def, it, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} soars out of reach` };
      case 'lure_light': {
        const r = this.range(it, def);
        this.host.fx(def, it, p.x, p.y, p.z, def.FxRadius * (r / Math.max(def.Range, 1e-6)), Math.max(def.FxSeconds, seconds));
        return { ok: true, message: `${name} shines its Lure Light` };
      }
    }
  }

  /** World time: ends effects (a Burrow pays its find / ambush), heals (Healing Wind, Bright Lure) and
   *  lets creatures choose abilities. */
  tick(): void {
    const now = this.host.now();
    const dt = this.lastTick < 0 ? 0 : Math.min(MAX_TICK_DT, Math.max(0, now - this.lastTick));
    this.lastTick = now;
    for (const [i, m] of this.active) {
      for (const [id, until] of m) {
        if (until > now) continue;
        m.delete(id);
        if (id === 'burrow') this.dug(i);
      }
      if (!m.size) this.active.delete(i);
    }
    for (const [i, s] of this.slowed) if (s.until <= now) this.slowed.delete(i);
    if (dt > 0) this.heal(dt);
    if (now < this.nextThink) return;
    this.nextThink = now + this.t.ThinkSeconds;
    for (const it of this.host.creatures()) if (!this.host.isPossessed(it)) this.think(it);
  }

  /** Healing Wind (while soaring) and Bright Lure (friends of its side near the light). */
  private heal(dt: number): void {
    const list = this.host.creatures();
    for (const it of list) {
      const wind = this.isActive(it, 'soar') ? this.node(it, 'healing_wind') : null;
      if (wind) it.healBy(wind.Value * it.maxHealth() * dt);
      const bright = this.isActive(it, 'lure_light') ? this.node(it, 'bright_lure') : null;
      const p = bright ? this.host.where(it) : null;
      if (!bright || !p) continue;
      const r = this.range(it, this.def('lure_light'));
      const side = this.host.isFriendly(it);
      for (const c of list) {
        const q = this.host.where(c);
        if (q && this.host.isFriendly(c) === side && Math.hypot(q.x - p.x, q.z - p.z) <= r) c.healBy(bright.Value * c.maxHealth() * dt);
      }
    }
  }

  /** A burrow ended: an ambusher hits the nearest foe; a friend brings up Nutrients (and sometimes a seed). */
  private dug(index: number): void {
    const it = this.host.creatures().find((c) => c.index === index);
    if (!it) return;
    const def = this.def('burrow');
    const ambush = this.node(it, 'ambush');
    const p = this.host.where(it);
    if (ambush && p) {
      const f = this.foes(it, p.x, p.z)[0];
      if (f && f.d <= ambush.Value2) {
        this.host.hit(it, f.c, ambush.Value);
        const fp = this.host.where(f.c);
        if (fp) this.host.fx(def, it, fp.x, fp.y, fp.z, def.FxRadius, this.def('kick').FxSeconds);
      }
    }
    if (!this.host.isFriendly(it)) return;
    const deep = this.node(it, 'deep_dig');
    const got = this.host.nutrients((this.power(it, def) + def.PerLevel * it.getLevel()) * (1 + (deep?.Value ?? 0)));
    const seed = this.host.rand() < def.Chance * (deep?.Value2 ?? 1) && this.host.seed();
    if (got > 0 || seed) this.host.notify(`Your ${it.definition?.DisplayName ?? 'creature'} dug up ${got > 0 ? `Nutrients +${Math.round(got)}` : ''}${got > 0 && seed ? ' and ' : ''}${seed ? 'a seed' : ''}`);
  }

  private try(it: Interactable, id: AbilityId): boolean {
    return this.list(it).some((a) => a.Id === id) && !this.block(it, id) && this.use(it, id).ok;
  }

  /** Its own choice of ability (one per think at most). */
  private think(it: Interactable): void {
    if (this.busy(it) || !this.unlocked(it).length) return;
    const p = this.host.where(it);
    if (!p) return;
    const friend = this.host.isFriendly(it);
    const foes = this.foes(it, p.x, p.z);
    const near = foes[0];
    const hp = it.getHealth() / Math.max(it.maxHealth(), 1e-6);
    const fight = this.host.fighting(it);
    const danger = !!near && near.d <= this.t.DangerRadius;
    if (danger && hp < this.t.SoarHealthFraction && this.try(it, 'soar')) return;
    if (!friend && danger && hp < this.t.EscapeHealthFraction && this.try(it, 'burrow')) return;
    if (fight && this.try(it, 'kick')) return;
    if (fight && this.try(it, 'glow_dust')) return;
    if (this.host.resting(it)) {
      const tr = this.host.trunk();
      if (Math.hypot(p.x - tr.x, p.z - tr.z) > this.t.DashTrunkDistance && this.try(it, 'dash')) return;
    } else if (fight && near && near.d > this.t.DashChaseDistance && this.try(it, 'dash')) return;
    const order = friend ? this.host.order(it) : null;
    const lure = this.def('lure_light');
    if (friend && (order === 'hunt' || order === 'guard') && (!near || near.d > this.t.IdleClearRadius) && this.try(it, 'lure_light')) return;
    if (!friend && near && near.d <= this.range(it, lure) && near.d > this.t.DangerRadius && near.c.getLevel() < it.getLevel() && this.try(it, 'lure_light')) return;
    if (friend && !order && !fight && !this.host.resting(it) && (!near || near.d > this.t.IdleClearRadius)) this.try(it, 'burrow');
  }

  /** A creature that came back as a new one (respawn) starts fresh. */
  forget(it: Interactable): void {
    this.ready.delete(it.index);
    this.active.delete(it.index);
    this.slowed.delete(it.index);
  }
}

/** Costs after ranks are fractional: show one decimal only when needed. */
function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
