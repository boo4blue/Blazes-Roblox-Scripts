// Spirit Servant's own progression in one place (her menu, ui/spiritMenu.ts): Spirit Essence, skill
// points, forms, quests and upgrades, and what they do to her stats. SpiritServant asks it for her stat
// multipliers and reports kills, flight and deliveries; the menu calls the actions. Tree Evolution stays
// separate. Numbers: spiritProgressTuning.json.
import { SPIRIT_PROGRESS, type SpiritProgressTuning, type SpiritQuestKind, type SpiritStatId, type SpiritUpgradeId } from '../data/spiritProgressTypes';
import { SpiritEssence } from './spiritEssence';
import { SpiritForms } from './spiritForms';
import { SpiritQuests, type QuestsSave } from './spiritQuests';
import { SpiritSkillPoints, type PointsSave } from './spiritSkillPoints';
import { SpiritUpgrades, type UpgradesSave } from './spiritUpgrades';
import type { SpiritStats } from './spiritXp';

export interface ProgressHost {
  level(): number;
  /** Her stats from her level alone. */
  baseStats(): SpiritStats;
  addXp(n: number): void;
  notify(text: string): void;
}

export interface ProgressSave {
  essence: number;
  points: PointsSave;
  form: number;
  quests: QuestsSave;
  upgrades: UpgradesSave;
}

export class SpiritProgress {
  readonly essence: SpiritEssence;
  readonly points: SpiritSkillPoints;
  readonly forms: SpiritForms;
  readonly quests: SpiritQuests;
  readonly upgrades: SpiritUpgrades;
  /** After a menu action (save, storage caps). */
  onChange: () => void = () => {};

  constructor(
    startLevel: number,
    private host: ProgressHost,
    readonly t: SpiritProgressTuning = SPIRIT_PROGRESS,
  ) {
    this.essence = new SpiritEssence(t.Essence);
    this.points = new SpiritSkillPoints(t.Points, startLevel);
    this.forms = new SpiritForms(t.Forms);
    this.quests = new SpiritQuests(t.Quests);
    this.upgrades = new SpiritUpgrades(t.Upgrades);
  }

  /** Her stats with points and form applied. */
  apply(base: SpiritStats): SpiritStats {
    const m = this.forms.current.StatMultiplier;
    const p = this.points;
    const def = Math.min(this.t.Points.MaxDefense, (base.defense + p.defenseBonus()) * m);
    return {
      maxHealth: base.maxHealth * p.scale('health') * m,
      attack: base.attack * p.scale('power') * m,
      defense: Math.max(base.defense, def),
      speed: base.speed * p.scale('speed') * m,
    };
  }

  /** × flight's speed bonus (Fly speed points). */
  flyScale(): number {
    return this.points.scale('fly');
  }

  /** × the dash's speed (Dash points). */
  dashScale(): number {
    return this.points.scale('dash');
  }

  upgradeScale(id: SpiritUpgradeId): number {
    return this.upgrades.scale(id);
  }

  private defenseNow(): number {
    return this.apply(this.host.baseStats()).defense;
  }

  // ---------- what she does

  /** Her kill: Spirit Essence, and the quest when she was in her own body. Returns the essence gained. */
  onKill(level: number, ownBody: boolean): number {
    if (ownBody) this.quests.add('kill', 1);
    return this.essence.add(this.essence.forKill(level));
  }

  /** m flown. */
  onFly(m: number): void {
    this.quests.add('fly', m);
  }

  /** Resources she brought to the tree; returns the essence gained. */
  onDeliver(units: number): number {
    this.quests.add('carry', units);
    return this.essence.add(this.essence.forDelivery(units));
  }

  /** After a level up: Auto spends the new points. */
  onLevel(): void {
    if (this.points.autoSpend(this.host.level(), () => this.defenseNow()) > 0) this.onChange();
  }

  // ---------- menu actions ('' or why not)

  pointBlock(id: SpiritStatId): string {
    return this.points.block(id, this.host.level(), this.defenseNow());
  }

  spendPoint(id: SpiritStatId): string {
    const why = this.points.spend(id, this.host.level(), this.defenseNow());
    if (!why) this.onChange();
    return why;
  }

  setAuto(on: boolean): void {
    this.points.auto = on;
    this.points.autoSpend(this.host.level(), () => this.defenseNow());
    this.onChange();
  }

  evolveBlock(): string {
    return this.forms.block(this.host.level(), this.essence.amount);
  }

  evolve(): string {
    const why = this.evolveBlock();
    if (why) return why;
    const next = this.forms.next!;
    this.essence.spend(next.Cost);
    this.forms.advance();
    this.host.notify(`The Spirit Servant evolves: ${next.Name} · stats ×${next.StatMultiplier}`);
    this.onChange();
    return '';
  }

  upgradeBlock(id: SpiritUpgradeId): string {
    return this.upgrades.block(id, this.essence.amount);
  }

  buyUpgrade(id: SpiritUpgradeId): string {
    const why = this.upgradeBlock(id);
    if (why) return why;
    this.essence.spend(this.upgrades.cost(id)!);
    this.upgrades.raise(id);
    this.host.notify(`${this.upgrades.def(id).Label} upgraded · level ${this.upgrades.level(id)}`);
    this.onChange();
    return '';
  }

  claimQuest(k: SpiritQuestKind): string {
    const r = this.quests.claim(k);
    if (!r) return 'Not done yet';
    this.essence.add(r.essence);
    this.host.addXp(r.xp);
    this.host.notify(`Spirit quest done · +${r.essence} Spirit Essence · +${r.xp} XP`);
    this.onChange();
    return '';
  }

  // ---------- save

  toSave(): ProgressSave {
    return { essence: this.essence.amount, points: this.points.toSave(), form: this.forms.index, quests: this.quests.toSave(), upgrades: this.upgrades.toSave() };
  }

  restore(s: ProgressSave | undefined): void {
    this.essence.restore(s?.essence);
    this.points.restore(s?.points);
    this.forms.restore(s?.form);
    this.quests.restore(s?.quests);
    this.upgrades.restore(s?.upgrades);
  }
}
