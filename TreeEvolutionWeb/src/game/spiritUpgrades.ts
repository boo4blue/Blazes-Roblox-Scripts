// Spirit Servant upgrades, bought with Spirit Essence: Storage (her carry caps), Health regen, Dash
// cooldown, Re-form time. Each has levels up to MaxLevel; the multiplier is 1 + PerLevel × level and the
// next level costs BaseCost × CostGrowth^level. Numbers: spiritProgressTuning.json Upgrades.
import { SPIRIT_UPGRADE_IDS, type SpiritProgressTuning, type SpiritUpgradeDef, type SpiritUpgradeId } from '../data/spiritProgressTypes';

export type UpgradesSave = Partial<Record<SpiritUpgradeId, number>>;

export class SpiritUpgrades {
  private levels = new Map<SpiritUpgradeId, number>();

  constructor(private t: SpiritProgressTuning['Upgrades']) {}

  def(id: SpiritUpgradeId): SpiritUpgradeDef {
    return this.t.find((u) => u.Id === id)!;
  }

  level(id: SpiritUpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  /** Cost of the next level (null at the last). */
  cost(id: SpiritUpgradeId): number | null {
    const u = this.def(id);
    const lv = this.level(id);
    return lv >= u.MaxLevel ? null : Math.round(u.BaseCost * Math.pow(u.CostGrowth, lv));
  }

  scale(id: SpiritUpgradeId, level = this.level(id)): number {
    return 1 + this.def(id).PerLevel * level;
  }

  /** '' when the next level can be bought with `essence`. */
  block(id: SpiritUpgradeId, essence: number): string {
    const c = this.cost(id);
    if (c === null) return 'Fully upgraded';
    if (essence + 1e-9 < c) return `Needs ${c} Spirit Essence (has ${essence.toFixed(1)})`;
    return '';
  }

  /** Raises it one level (the caller pays). */
  raise(id: SpiritUpgradeId): void {
    this.levels.set(id, Math.min(this.def(id).MaxLevel, this.level(id) + 1));
  }

  toSave(): UpgradesSave {
    const out: UpgradesSave = {};
    for (const [k, v] of this.levels) if (v > 0) out[k] = v;
    return out;
  }

  restore(s: UpgradesSave | undefined): void {
    this.levels.clear();
    for (const id of SPIRIT_UPGRADE_IDS) {
      const v = s?.[id];
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) this.levels.set(id, Math.min(Math.floor(v), this.def(id).MaxLevel));
    }
  }
}
