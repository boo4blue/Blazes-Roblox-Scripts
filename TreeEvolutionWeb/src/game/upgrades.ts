// Permanent tree upgrades bought with Evolution points (tuning "Upgrades"). Each starts at level 0;
// level n costs BaseCost * CostGrowth^(n-1). bonus(effect) sums ValuePerLevel * level over every
// upgrade with that effect, so gameplay code never needs to know upgrade ids.
import type { UpgradeDef, UpgradeEffect } from '../data/types';
import type { Evolution } from './evolution';

export class TreeUpgrades {
  private levels = new Map<string, number>();
  private listeners: (() => void)[] = [];
  /** Extra bonuses from outside the upgrades (Tier rank, withering), summed into bonus(). */
  private sources: ((effect: UpgradeEffect) => number)[] = [];

  constructor(readonly defs: UpgradeDef[]) {
    for (const d of defs) this.levels.set(d.Id, 0);
  }

  private def(id: string): UpgradeDef | undefined {
    return this.defs.find((d) => d.Id === id);
  }

  level(id: string): number {
    return this.levels.get(id) ?? 0;
  }

  isMaxed(id: string): boolean {
    const d = this.def(id);
    return !d || this.level(id) >= d.MaxLevel;
  }

  /** Cost of the next level, or 0 when maxed / unknown. */
  nextCost(id: string): number {
    const d = this.def(id);
    if (!d || this.isMaxed(id)) return 0;
    return d.BaseCost * Math.pow(d.CostGrowth, this.level(id));
  }

  canBuy(id: string, evolution: Evolution): boolean {
    return !this.isMaxed(id) && evolution.points + 1e-9 >= this.nextCost(id);
  }

  buy(id: string, evolution: Evolution): boolean {
    if (!this.canBuy(id, evolution) || !evolution.spend(this.nextCost(id))) return false;
    this.levels.set(id, this.level(id) + 1);
    this.changed();
    return true;
  }

  /** Adds an outside bonus source; call notifyChanged() whenever what it returns changes. */
  addSource(source: (effect: UpgradeEffect) => number): void {
    this.sources.push(source);
  }

  /** Total bonus of an effect at the current levels (optionally with one upgrade one level higher). */
  bonus(effect: UpgradeEffect, previewId?: string): number {
    let total = 0;
    for (const s of this.sources) total += s(effect);
    for (const d of this.defs) {
      if (d.Effect !== effect) continue;
      const lv = this.level(d.Id) + (d.Id === previewId && !this.isMaxed(d.Id) ? 1 : 0);
      total += d.ValuePerLevel * lv;
    }
    return total;
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  notifyChanged(): void {
    this.changed();
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  toSave(): Record<string, number> {
    return Object.fromEntries(this.levels);
  }

  restore(saved: Record<string, number> | undefined): void {
    if (!saved) return;
    for (const d of this.defs) {
      const v = saved[d.Id];
      if (typeof v === 'number' && Number.isFinite(v)) this.levels.set(d.Id, Math.min(Math.max(Math.round(v), 0), d.MaxLevel));
    }
    this.changed();
  }
}
