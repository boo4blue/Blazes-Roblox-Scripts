// Step 6c: creature abilities. Each species has three, unlocked by level (beastTuning.json Abilities):
//  - Hare: Kick (double-damage hit + knockback), Dash (faster for a moment), Burrow (digs in: nothing
//    can hit it; a friend brings up Nutrients and sometimes a seed for the tree).
//  - Glowmoth: Glow Dust (foes close by are slowed), Soar (flies out of reach), Lure Light (draws
//    creatures of the other side to it).
// Friends and wild creatures use them on their own (think(): fights, chases, escapes, idle digging,
// luring prey for a hunt). The player can also trigger a friend's abilities from its card and while
// possessing it. Abilities cost the creature's own Stamina / Mana (creatureEnergy.ts); while possessed,
// Mana it does not have comes from the tree. World time throughout; active effects are not saved.
import type { AbilityDef, AbilityId, AbilityTuning } from '../data/beastTypes';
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
  fx(def: AbilityDef, x: number, y: number, z: number, radius: number, seconds: number): void;
  notify(text: string): void;
  rand(): number;
}

interface Foe {
  c: Interactable;
  d: number;
}

export class CreatureAbilities {
  private ready = new Map<number, Map<AbilityId, number>>(); // world time it can be used again
  private active = new Map<number, Map<AbilityId, number>>(); // world time the effect ends
  private slowed = new Map<number, { until: number; factor: number }>();
  private nextThink = 0;

  constructor(
    private t: AbilityTuning,
    private energy: CreatureEnergy,
    private host: AbilityHost,
  ) {}

  def(id: AbilityId): AbilityDef {
    return this.t.List.find((a) => a.Id === id)!;
  }

  /** The species' abilities, in unlock order. */
  list(it: Interactable): AbilityDef[] {
    return this.t.List.filter((a) => a.Species === it.originalId).sort((a, b) => a.UnlockLevel - b.UnlockLevel);
  }

  unlocked(it: Interactable): AbilityDef[] {
    return this.list(it).filter((a) => it.getLevel() >= a.UnlockLevel);
  }

  private isActive(it: Interactable, id: AbilityId): boolean {
    return (this.active.get(it.index)?.get(id) ?? -1) > this.host.now();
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
    return this.isActive(it, 'soar') ? this.def('soar').Power : 0;
  }

  /** Movement multiplier: Dash, and Glow Dust drowsiness. */
  speed(it: Interactable): number {
    let k = this.isActive(it, 'dash') ? this.def('dash').Power : 1;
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
      if (d <= def.Range && d > this.t.LureReach) return { x: p.x, z: p.z };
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
    if (it.getLevel() < def.UnlockLevel) return `Unlocks at Lv ${def.UnlockLevel}`;
    if (this.busy(it)) return 'Underground';
    if (this.isActive(it, id)) return `Active · ${Math.ceil(this.activeLeft(it, id))} s left`;
    const cd = this.cooldownLeft(it, id);
    if (cd > 0) return `Ready in ${Math.ceil(cd)} s`;
    if (this.energy.stamina(it) + 1e-9 < def.Stamina) return `Needs ${def.Stamina} Stamina`;
    if (this.manaFor(it) + 1e-9 < def.Mana) return `Needs ${def.Mana} Mana`;
    if (id === 'kick' || id === 'glow_dust') {
      const p = this.host.where(it);
      const f = p ? this.foes(it, p.x, p.z)[0] : undefined;
      if (!f || f.d > def.Range) return `No foe within ${def.Range} m`;
    }
    return '';
  }

  /** Button text: costs and cooldown. */
  detail(def: AbilityDef): string {
    const cost = [def.Stamina > 0 ? `${def.Stamina} Stamina` : '', def.Mana > 0 ? `${def.Mana} Mana` : ''].filter(Boolean).join(' + ');
    return `${cost} · ${def.CooldownSeconds} s · ${def.Description}`; // costs first: buttons cut long text
  }

  private pay(it: Interactable, def: AbilityDef): boolean {
    const own = this.energy.mana(it);
    const fromTree = this.host.isPossessed(it) ? Math.max(0, def.Mana - own) : 0;
    if (fromTree > 0 && this.host.treeMana() + 1e-9 < fromTree) return false;
    if (!this.energy.spend(it, def.Stamina, def.Mana - fromTree)) return false;
    if (fromTree > 0) this.host.spendTreeMana(fromTree);
    return true;
  }

  /** Uses the ability; returns { ok, message } (message '' = nothing worth a toast). */
  use(it: Interactable, id: AbilityId): { ok: boolean; message: string } {
    const why = this.block(it, id);
    if (why) return { ok: false, message: why };
    const def = this.def(id);
    const p = this.host.where(it);
    if (!p || !this.pay(it, def)) return { ok: false, message: `Needs ${def.Mana} Mana` };
    const now = this.host.now();
    if (!this.ready.has(it.index)) this.ready.set(it.index, new Map());
    this.ready.get(it.index)!.set(id, now + def.CooldownSeconds);
    // Glow Dust's Seconds is how long its foes stay drowsy, not an effect on the moth itself.
    if (def.Seconds > 0 && id !== 'glow_dust') {
      if (!this.active.has(it.index)) this.active.set(it.index, new Map());
      this.active.get(it.index)!.set(id, now + def.Seconds);
    }
    const name = `${this.host.isFriendly(it) ? 'Your' : 'The'} ${it.definition?.DisplayName ?? 'creature'}`;
    switch (id) {
      case 'kick': {
        const f = this.foes(it, p.x, p.z)[0];
        const fp = this.host.where(f.c)!;
        const d = Math.max(f.d, 1e-3);
        const killed = this.host.hit(it, f.c, def.Power);
        if (!killed) this.host.shove(f.c, ((fp.x - p.x) / d) * def.Knockback, ((fp.z - p.z) / d) * def.Knockback);
        this.host.fx(def, fp.x, fp.y, fp.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} kicks the ${f.c.definition?.DisplayName ?? 'creature'}` };
      }
      case 'glow_dust': {
        let n = 0;
        for (const f of this.foes(it, p.x, p.z)) {
          if (f.d > def.Range) break;
          this.slowed.set(f.c.index, { until: now + def.Seconds, factor: def.Power });
          n++;
        }
        this.host.fx(def, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} scatters Glow Dust · ${n} drowsy` };
      }
      case 'dash':
        this.host.fx(def, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} dashes` };
      case 'burrow':
        this.host.fx(def, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} burrows into the ground` };
      case 'soar':
        this.host.fx(def, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} soars out of reach` };
      case 'lure_light':
        this.host.fx(def, p.x, p.y, p.z, def.FxRadius, def.FxSeconds);
        return { ok: true, message: `${name} shines its Lure Light` };
    }
  }

  /** World time: ends effects (a friend's Burrow pays its find) and lets creatures choose abilities. */
  tick(): void {
    const now = this.host.now();
    for (const [i, m] of this.active) {
      for (const [id, until] of m) {
        if (until > now) continue;
        m.delete(id);
        if (id === 'burrow') this.dug(i);
      }
      if (!m.size) this.active.delete(i);
    }
    for (const [i, s] of this.slowed) if (s.until <= now) this.slowed.delete(i);
    if (now < this.nextThink) return;
    this.nextThink = now + this.t.ThinkSeconds;
    for (const it of this.host.creatures()) if (!this.host.isPossessed(it)) this.think(it);
  }

  /** A burrow ended: a friend brings up Nutrients (and sometimes a seed) for the tree. */
  private dug(index: number): void {
    const it = this.host.creatures().find((c) => c.index === index);
    if (!it || !this.host.isFriendly(it)) return;
    const def = this.def('burrow');
    const got = this.host.nutrients(def.Power + def.PerLevel * it.getLevel());
    const seed = this.host.rand() < def.Chance && this.host.seed();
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
    if (!friend && near && near.d <= lure.Range && near.d > this.t.DangerRadius && near.c.getLevel() < it.getLevel() && this.try(it, 'lure_light')) return;
    if (friend && !order && !fight && !this.host.resting(it) && (!near || near.d > this.t.IdleClearRadius)) this.try(it, 'burrow');
  }

  /** A creature that came back as a new one (respawn) starts fresh. */
  forget(it: Interactable): void {
    this.ready.delete(it.index);
    this.active.delete(it.index);
    this.slowed.delete(it.index);
  }
}
