// The tree caring for the Spirit Servant (user, 2026-12-06: "tap the spirit as the tree and do actions"):
// from her card (opened by tapping her body, or the Spirit row) the tree can heal her with Life Essence, give
// her fruit from its stock, and call her back to the trunk. Numbers: spiritTuning.json Care. Pure rules; the
// host spends the essence / fruit and moves her.
import type { SpiritCareTuning } from '../data/spiritTypes';

export interface SpiritCareView {
  id: CareId;
  label: string;
  detail: string;
  enabled: boolean;
}

export type CareId = 'heal' | 'fruit' | 'spiritFruit' | 'callBack';

export interface SpiritCareHost {
  /** She is here (summoned, not re-forming). */
  present(): boolean;
  health(): number;
  maxHealth(): number;
  heal(amount: number): void;
  addXp(amount: number): void;
  xpPerLevel(): number;
  essence(): number;
  spendEssence(n: number): boolean;
  fruit(): { normal: number; spirit: number };
  takeFruit(spirit: boolean): boolean;
  /** m from her to the trunk. */
  treeDistance(): number;
  callBack(): void;
}

const f1 = (n: number) => n.toFixed(1);

export class SpiritCare {
  constructor(
    private t: SpiritCareTuning,
    private h: SpiritCareHost,
  ) {}

  private healBlock(): string {
    if (!this.h.present()) return 'She is not here';
    if (this.h.health() >= this.h.maxHealth() - 1e-6) return 'Her health is full';
    return '';
  }

  actions(): SpiritCareView[] {
    const h = this.h;
    const here = h.present();
    const heal = this.t.EssenceHealFraction * h.maxHealth();
    const healWhy = this.healBlock() || (h.essence() < this.t.EssenceCost ? `Needs ${f1(this.t.EssenceCost)} Life Essence (have ${f1(h.essence())})` : '');
    const fr = h.fruit();
    const fruitHeal = this.t.FruitHealFraction * h.maxHealth();
    const spiritXp = this.t.SpiritFruitLevels * h.xpPerLevel();
    const d = h.treeDistance();
    return [
      { id: 'heal', label: 'Heal', detail: healWhy || `${f1(this.t.EssenceCost)} Life Essence · +${f1(heal)} HP`, enabled: !healWhy },
      { id: 'fruit', label: `Give Fruit (${fr.normal})`, detail: !here ? 'She is not here' : fr.normal <= 0 ? 'No fruit in the stock' : `+${f1(fruitHeal)} HP · +${f1(this.t.FruitXp)} XP`, enabled: here && fr.normal > 0 },
      { id: 'spiritFruit', label: `Give Spirit Fruit (${fr.spirit})`, detail: !here ? 'She is not here' : fr.spirit <= 0 ? 'No spirit fruit in the stock' : `+${f1(spiritXp)} XP (${this.t.SpiritFruitLevels} level${this.t.SpiritFruitLevels === 1 ? '' : 's'})`, enabled: here && fr.spirit > 0 },
      { id: 'callBack', label: 'Call back', detail: !here ? 'She is not here' : `Comes to the trunk and guards it${Number.isFinite(d) ? ` · ${d.toFixed(0)} m away` : ''}`, enabled: here },
    ];
  }

  /** Runs one; returns the message to show. */
  act(id: CareId): string {
    const h = this.h;
    const v = this.actions().find((a) => a.id === id);
    if (!v) return '';
    if (!v.enabled) return v.detail;
    if (id === 'heal') {
      if (!h.spendEssence(this.t.EssenceCost)) return 'Not enough Life Essence';
      const before = h.health();
      h.heal(this.t.EssenceHealFraction * h.maxHealth());
      return `The Spirit Servant heals +${f1(h.health() - before)} HP`;
    }
    if (id === 'fruit' || id === 'spiritFruit') {
      const spirit = id === 'spiritFruit';
      if (!h.takeFruit(spirit)) return 'No fruit in the stock';
      if (spirit) {
        const xp = this.t.SpiritFruitLevels * h.xpPerLevel();
        h.addXp(xp);
        return `The Spirit Servant eats a spirit fruit · +${f1(xp)} XP`;
      }
      const before = h.health();
      h.heal(this.t.FruitHealFraction * h.maxHealth());
      h.addXp(this.t.FruitXp);
      return `The Spirit Servant eats a fruit · +${f1(h.health() - before)} HP · +${f1(this.t.FruitXp)} XP`;
    }
    h.callBack();
    return 'The Spirit Servant heads back to the tree';
  }
}
