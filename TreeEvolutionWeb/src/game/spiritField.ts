// Verdant Aura (upgrade effect SpiritField): a ring around the trunk whose radius grows with its level.
// Wild creatures inside are slowed, friendly creatures inside slowly heal, and the tree's Mana and
// Nature Energy regen rise per level (the regen part does not depend on anything being inside).
// Numbers: upgradeTuning.json SpiritField.
import type { SpiritFieldTuning } from '../data/upgradeTypes';
import type { Interactable } from './interactable';

export interface SpiritFieldHost {
  level(): number;
  trunk(): { x: number; z: number };
  isFriendly(it: Interactable): boolean;
  /** Extra friend-healing fraction (species perk FriendHeal); 0 when absent. */
  healBonus?(): number;
}

export class SpiritField {
  constructor(
    readonly t: SpiritFieldTuning,
    private host: SpiritFieldHost,
  ) {}

  get level(): number {
    return Math.max(0, Math.floor(this.host.level()));
  }

  get active(): boolean {
    return this.level > 0;
  }

  /** m; 0 when not bought. */
  radius(level = this.level): number {
    return level > 0 ? this.t.BaseRadius + this.t.RadiusPerLevel * level : 0;
  }

  inside(x: number, z: number): boolean {
    if (!this.active) return false;
    const c = this.host.trunk();
    return Math.hypot(x - c.x, z - c.z) <= this.radius();
  }

  /** Speed of a wild creature inside the aura at this level. */
  wildSpeed(level = this.level): number {
    return level > 0 ? Math.max(this.t.MinSpeedFactor, 1 - this.t.SlowPerLevel * level) : 1;
  }

  /** CreatureWorld.speedFactor part: wild creatures inside are slowed. */
  speedFactor(x: number, z: number, it?: Interactable): number {
    if (!it || this.host.isFriendly(it) || !this.inside(x, z)) return 1;
    return this.wildSpeed();
  }

  /** CreatureWorld.aura: friendly creatures inside heal (world time). */
  tend(it: Interactable, x: number, z: number, dt: number): void {
    if (dt <= 0 || !it.isCreatureForm() || !this.host.isFriendly(it) || !this.inside(x, z)) return;
    if (it.getHealth() < it.maxHealth()) it.healBy(this.healPerSecond() * it.maxHealth() * dt);
  }

  /** Fraction of max health a friend inside heals per second. */
  healPerSecond(): number {
    return this.t.HealFractionPerSecond * (1 + Math.max(0, this.host.healBonus?.() ?? 0));
  }

  /** Extra regen fraction for Mana and Nature Energy. */
  regenBonus(level = this.level): number {
    return this.t.RegenPerLevel * level;
  }
}
