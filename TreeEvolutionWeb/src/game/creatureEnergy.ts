// Step 6c: every creature's own Stamina and Mana, which its abilities spend (creatureAbilities.ts).
// Both grow with its level and refill over time; Mana refills PondManaRegenFactor times faster while it
// drinks at an essence pond. A creature that comes back as a new one (respawn) starts full. World time.
import type { EnergyTuning } from '../data/beastTypes';
import type { Interactable } from './interactable';

interface Pools {
  stamina: number;
  mana: number;
}

export type EnergySave = Record<string, { s: number; m: number }>;

export class CreatureEnergy {
  private pools = new Map<number, Pools>();

  constructor(
    private t: EnergyTuning,
    /** True while it drinks at a pond (faster Mana). */
    private drinking: (it: Interactable) => boolean = () => false,
    /** Skill tree: Stamina / Mana points on top of the level value. */
    private bonus: (it: Interactable) => { stamina: number; mana: number } = () => ({ stamina: 0, mana: 0 }),
  ) {}

  maxStamina(it: Interactable): number {
    return this.t.StaminaBase + this.t.StaminaPerLevel * Math.max(0, it.getLevel() - 1) + this.bonus(it).stamina;
  }

  maxMana(it: Interactable): number {
    return this.t.ManaBase + this.t.ManaPerLevel * Math.max(0, it.getLevel() - 1) + this.bonus(it).mana;
  }

  private pool(it: Interactable): Pools {
    let p = this.pools.get(it.index);
    if (!p) {
      p = { stamina: this.maxStamina(it), mana: this.maxMana(it) };
      this.pools.set(it.index, p);
    }
    // A level change (evolving, a revive) can lower the maximum.
    p.stamina = Math.min(p.stamina, this.maxStamina(it));
    p.mana = Math.min(p.mana, this.maxMana(it));
    return p;
  }

  stamina(it: Interactable): number {
    return this.pool(it).stamina;
  }

  mana(it: Interactable): number {
    return this.pool(it).mana;
  }

  /** Takes both at once, or nothing (false) when either is short. */
  spend(it: Interactable, stamina: number, mana: number): boolean {
    const p = this.pool(it);
    if (p.stamina + 1e-9 < stamina || p.mana + 1e-9 < mana) return false;
    p.stamina = Math.max(0, p.stamina - stamina);
    p.mana = Math.max(0, p.mana - mana);
    return true;
  }

  /** Adds Stamina / Mana (capped at the max): drinking at open water. */
  refill(it: Interactable, stamina: number, mana: number): void {
    const p = this.pool(it);
    p.stamina = Math.min(this.maxStamina(it), p.stamina + stamina);
    p.mana = Math.min(this.maxMana(it), p.mana + mana);
  }

  /** Refills every living creature in `list`. */
  tick(list: Iterable<Interactable>, worldDt: number): void {
    if (worldDt <= 0) return;
    for (const it of list) {
      if (!it.isCreatureForm() || !it.isAvailable()) continue;
      const p = this.pool(it);
      p.stamina = Math.min(this.maxStamina(it), p.stamina + this.t.StaminaRegenPerSecond * worldDt);
      const rate = this.t.ManaRegenPerSecond * (this.drinking(it) ? this.t.PondManaRegenFactor : 1);
      p.mana = Math.min(this.maxMana(it), p.mana + rate * worldDt);
    }
  }

  /** Card line. */
  text(it: Interactable): string {
    const p = this.pool(it);
    return `Stamina ${p.stamina.toFixed(1)} / ${this.maxStamina(it).toFixed(1)} · Mana ${p.mana.toFixed(1)} / ${this.maxMana(it).toFixed(1)}`;
  }

  forget(it: Interactable): void {
    this.pools.delete(it.index);
  }

  toSave(): EnergySave {
    const out: EnergySave = {};
    for (const [i, p] of this.pools) out[i] = { s: p.stamina, m: p.mana };
    return out;
  }

  restore(s: EnergySave | undefined): void {
    this.pools.clear();
    if (!s) return;
    for (const [k, v] of Object.entries(s)) {
      const i = Number(k);
      if (!Number.isInteger(i) || !v || !Number.isFinite(v.s) || !Number.isFinite(v.m)) continue;
      this.pools.set(i, { stamina: Math.max(0, v.s), mana: Math.max(0, v.m) });
    }
  }
}
