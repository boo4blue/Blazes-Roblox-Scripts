// Life Essence: a healing liquid the tree makes. It trickles in slowly (world time) and can be
// brewed from Nature Energy, Mana and Water. It heals the tree (roots / branches, plus a little
// lifespan), is fed to creatures (creatureBond.ts) and poured into Fruit branches (spiritFruit.ts).
// This file also keeps the gifts of eaten spirit fruit (stats + years) for the current life.
import type { EssenceTuning } from '../data/essenceTypes';
import type { UpgradeEffect } from '../data/types';
import type { TreeResources } from './treeResources';

export type SpiritGift = 'EnergyRegen' | 'AttackDamage' | 'Capacity';
export const SPIRIT_GIFTS: SpiritGift[] = ['EnergyRegen', 'AttackDamage', 'Capacity'];

export interface EssenceSave {
  amount: number;
  healedYears: number;
  spiritYears: number;
  gifts: Partial<Record<SpiritGift, number>>;
}

export interface EssenceResult {
  ok: boolean;
  message: string;
}

/** Something healable (a root or branch). */
export interface Healable {
  health: number;
  maxHealth: number;
  withered: boolean;
  heal(amount: number, recoverFraction: number): void;
}

export class LifeEssence {
  amount: number;
  /** Lifespan years added by healing, this life. */
  healedYears = 0;
  /** Lifespan years added by spirit fruit, this life. */
  spiritYears = 0;
  /** Permanent (this life) gifts from spirit fruit, summed per stat. */
  readonly gifts: Record<SpiritGift, number> = { EnergyRegen: 0, AttackDamage: 0, Capacity: 0 };
  private listeners: (() => void)[] = [];

  constructor(
    readonly t: EssenceTuning,
    private rand: () => number = Math.random,
  ) {
    this.amount = t.Essence.StartAmount;
  }

  get capacity(): number {
    return this.t.Essence.Capacity;
  }

  /** Extra lifespan years (healing + spirit fruit). */
  get bonusYears(): number {
    return this.healedYears + this.spiritYears;
  }

  /** Called when the stat gifts change (the upgrade bonuses must be re-applied). */
  onChange(l: () => void): void {
    this.listeners.push(l);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  /** Bonus for TreeUpgrades.addSource. */
  bonus(effect: UpgradeEffect): number {
    return (SPIRIT_GIFTS as string[]).includes(effect) ? this.gifts[effect as SpiritGift] : 0;
  }

  tick(worldDt: number, daySeconds: number): void {
    if (worldDt <= 0) return;
    this.amount = Math.min(this.capacity, this.amount + (this.t.Essence.RegenPerDay * worldDt) / Math.max(daySeconds, 1e-6));
  }

  has(n: number): boolean {
    return this.amount + 1e-9 >= n;
  }

  /** Adds up to the capacity (a Spirit Bloom); returns what was added. */
  add(n: number): number {
    const got = Math.max(0, Math.min(n, this.capacity - this.amount));
    this.amount += got;
    return got;
  }

  spend(n: number): boolean {
    if (!this.has(n)) return false;
    this.amount = Math.max(0, this.amount - n);
    return true;
  }

  /** '' when brewing is possible, otherwise why not. */
  brewBlock(res: TreeResources): string {
    if (this.amount >= this.capacity - 1e-9) return 'Essence is full';
    for (const c of this.t.Essence.BrewCost) if (res.get(c.Resource) < c.Amount) return `Needs ${c.Amount} ${c.Resource === 'NatureEnergy' ? 'Nature Energy' : c.Resource}`;
    return '';
  }

  brew(res: TreeResources): EssenceResult {
    const why = this.brewBlock(res);
    if (why) return { ok: false, message: why };
    if (!res.spend(this.t.Essence.BrewCost)) return { ok: false, message: 'Not enough resources' };
    const got = Math.min(this.t.Essence.BrewAmount, this.capacity - this.amount);
    this.amount += got;
    return { ok: true, message: `Brewed ${got.toFixed(1)} Life Essence` };
  }

  /** '' when healing does something, otherwise why not. */
  healBlock(limbs: Healable[]): string {
    const h = this.t.HealTree;
    if (!this.has(h.Cost)) return `Needs ${h.Cost} Life Essence`;
    const hurt = limbs.some((l) => l.withered || l.health < l.maxHealth - 1e-6);
    if (!hurt && this.healedYears >= h.MaxYearsPerLife - 1e-9) return 'Nothing to heal';
    return '';
  }

  /** Repairs every root and branch and adds YearsPerUse of life (up to MaxYearsPerLife per life). */
  healTree(limbs: Healable[]): EssenceResult {
    const why = this.healBlock(limbs);
    if (why) return { ok: false, message: why };
    const h = this.t.HealTree;
    this.spend(h.Cost);
    let repaired = 0;
    for (const l of limbs) {
      if (!l.withered && l.health >= l.maxHealth - 1e-6) continue;
      l.heal(l.maxHealth, 0);
      repaired++;
    }
    const years = Math.min(h.YearsPerUse, Math.max(0, h.MaxYearsPerLife - this.healedYears));
    this.healedYears += years;
    const parts = [];
    if (repaired) parts.push(`${repaired} root${repaired === 1 ? '' : 's'} / branch${repaired === 1 ? '' : 'es'} repaired`);
    if (years > 0) parts.push(`life +${years} yr`);
    return { ok: true, message: `Essence heals the tree · ${parts.join(' · ')}` };
  }

  /** Eats a spirit fruit: one random permanent stat gift (this life) plus years of life. */
  eatSpiritFruit(): { gift: SpiritGift; years: number; message: string } {
    const s = this.t.SpiritFruit;
    const gift = SPIRIT_GIFTS[Math.min(Math.floor(this.rand() * SPIRIT_GIFTS.length), SPIRIT_GIFTS.length - 1)];
    this.gifts[gift] += s[gift];
    const years = Math.min(s.YearsPerFruit, Math.max(0, s.MaxYearsPerLife - this.spiritYears));
    this.spiritYears += years;
    this.changed();
    return { gift, years, message: `Spirit fruit · ${giftText(gift, s[gift])}${years > 0 ? ` · life +${years} yr` : ''}` };
  }

  toSave(): EssenceSave {
    return { amount: this.amount, healedYears: this.healedYears, spiritYears: this.spiritYears, gifts: { ...this.gifts } };
  }

  restore(s: EssenceSave | undefined): void {
    if (!s) return;
    if (Number.isFinite(s.amount)) this.amount = Math.min(Math.max(s.amount, 0), this.capacity);
    if (Number.isFinite(s.healedYears)) this.healedYears = Math.max(0, s.healedYears);
    if (Number.isFinite(s.spiritYears)) this.spiritYears = Math.max(0, s.spiritYears);
    for (const g of SPIRIT_GIFTS) {
      const v = s.gifts?.[g];
      if (typeof v === 'number' && Number.isFinite(v)) this.gifts[g] = Math.max(0, v);
    }
    this.changed();
  }
}

export function giftText(gift: SpiritGift, v: number): string {
  switch (gift) {
    case 'EnergyRegen':
      return `Nature Energy regen +${Math.round(v * 100)}%`;
    case 'AttackDamage':
      return `attack +${v.toFixed(2)}`;
    case 'Capacity':
      return `storage +${Math.round(v)}`;
  }
}
