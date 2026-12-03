// Tree status sheet: species, Evolution points, day, how points are earned, and the upgrades
// bought with Evolution points (level, current -> next value, cost). Opens from the day clock box.
import type { DataStore } from '../data/dataStore';
import type { UpgradeDef } from '../data/types';
import { rootReachM, type TreeContext } from '../game/actionEvaluator';
import { formatPoints } from '../game/creatureStats';
import type { DayNightClock } from '../game/dayNight';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

const SPECIES = 'Sapling';

interface UpgradeRow {
  def: UpgradeDef;
  level: HTMLElement;
  effect: HTMLElement;
  buy: HTMLButtonElement;
}

export interface StatusHandlers {
  buy(id: string): void;
  closed(): void;
}

export class StatusPanel {
  readonly element: HTMLElement;
  private points: HTMLElement;
  private day: HTMLElement;
  private rows: UpgradeRow[] = [];
  isOpen = false;

  constructor(parent: HTMLElement, private data: DataStore, private clock: DayNightClock, private tree: () => TreeContext, private h: StatusHandlers) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'status';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Plant', 52));
    el('div', 's-title', header, 'Tree Status');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close status');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const info = el('div', 'st-info', panel);
    const line = (label: string) => {
      const row = el('div', 'st-line', info);
      el('div', 'st-key', row, label);
      return el('div', 'st-val', row);
    };
    setText(line('Species'), SPECIES);
    this.points = line('Evolution');
    this.day = line('Day');
    const ev = data.tuning.Evolution;
    el('div', 's-note', info, `Earn: +${formatPoints(ev.PointsPerDay)} each sunrise · kills and remains pay by monster level`);

    el('div', 'st-section', panel, 'Upgrades');
    for (const def of data.tuning.Upgrades ?? []) {
      const row = el('div', 'st-row', panel);
      const icon = createIcon(def.Icon, 52);
      icon.style.color = 'var(--accent)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid);
      el('span', '', title, def.DisplayName);
      const level = el('span', 'st-level', title);
      const effect = el('div', 'st-effect', mid);
      const buy = el('button', 'pill st-buy', row);
      onTap(buy, () => this.h.buy(def.Id));
      this.rows.push({ def, level, effect, buy });
    }
  }

  /** "Root reach 16.0 m -> 18.4 m" etc. Uses the live tree so other bonuses are included. */
  private effectText(def: UpgradeDef, maxed: boolean): string {
    const tree = this.tree();
    const up = tree.upgrades;
    const fmt = (now: string, next: string) => (maxed ? now : `${now} → ${next}`);
    switch (def.Effect) {
      case 'RootReach': {
        const base = this.data.tuning.Interaction.RootReach / 100;
        const next = base * (1 + up.bonus('RootReach', def.Id));
        return `Root reach ${fmt(`${rootReachM(this.data, tree).toFixed(1)} m`, `${next.toFixed(1)} m`)}`;
      }
      case 'AttackDamage': {
        const base = this.data.findAction('attack')?.Damage ?? 0;
        return `Attack damage ${fmt((base + up.bonus('AttackDamage')).toFixed(2), (base + up.bonus('AttackDamage', def.Id)).toFixed(2))}`;
      }
      case 'EnergyRegen': {
        const base = this.data.resource('NatureEnergy').RegenPerSecond;
        const now = base * (1 + up.bonus('EnergyRegen'));
        const next = base * (1 + up.bonus('EnergyRegen', def.Id));
        return `Nature Energy ${fmt(`+${now.toFixed(2)}/s`, `+${next.toFixed(2)}/s`)}`;
      }
      case 'Capacity': {
        const base = this.data.resource('NatureEnergy').Capacity;
        return `Storage ${fmt(String(Math.round(base + up.bonus('Capacity'))), String(Math.round(base + up.bonus('Capacity', def.Id))))} each`;
      }
    }
  }

  refresh(): void {
    const tree = this.tree();
    setText(this.points, formatPoints(tree.evolution.points));
    setText(this.day, `${this.clock.dayNumber} · ${this.clock.isDay ? 'day' : 'night'}`);
    for (const r of this.rows) {
      const lv = tree.upgrades.level(r.def.Id);
      const maxed = tree.upgrades.isMaxed(r.def.Id);
      setText(r.level, `Lv ${lv}/${r.def.MaxLevel}`);
      setText(r.effect, this.effectText(r.def, maxed));
      setText(r.buy, maxed ? 'Max' : `Upgrade ${formatPoints(tree.upgrades.nextCost(r.def.Id))}`);
      const can = tree.upgrades.canBuy(r.def.Id, tree.evolution);
      r.buy.classList.toggle('disabled', !can);
      r.buy.setAttribute('aria-disabled', String(!can));
    }
  }

  open(): void {
    this.isOpen = true;
    this.refresh();
    this.element.classList.add('open');
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.h.closed();
  }
}
