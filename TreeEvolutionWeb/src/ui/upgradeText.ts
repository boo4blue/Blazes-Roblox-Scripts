// "Now -> next level" text for an upgrade row in Tree Status: one part per effect, using the live
// tree so bonuses from Tier, rebirth and spirit fruit are included.
import type { DataStore } from '../data/dataStore';
import type { UpgradeDef, UpgradeEffect } from '../data/types';
import { rootReachM, type TreeContext } from '../game/actionEvaluator';
import { upgradeEffects } from '../game/upgrades';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function upgradeEffectText(data: DataStore, tree: TreeContext, def: UpgradeDef, maxed: boolean): string {
  const up = tree.upgrades;
  const parts: string[] = [];
  for (const e of upgradeEffects(def)) {
    const now = up.bonus(e.Effect);
    const next = up.bonus(e.Effect, def.Id);
    const show = (label: string, a: string, b: string) => parts.push(`${label} ${maxed || a === b ? a : `${a} → ${b}`}`);
    describe(data, tree, e.Effect, now, next, show);
  }
  return parts.join(' · ');
}

function describe(data: DataStore, tree: TreeContext, effect: UpgradeEffect, now: number, next: number, show: (label: string, a: string, b: string) => void): void {
  switch (effect) {
    case 'RootReach': {
      const base = data.tuning.Interaction.RootReach / 100;
      return show('Root reach', `${rootReachM(data, tree).toFixed(1)} m`, `${(base * (1 + next)).toFixed(1)} m`);
    }
    case 'AttackDamage': {
      const base = data.findAction('attack')?.Damage ?? 0;
      return show('Attack damage', (base + now).toFixed(2), (base + next).toFixed(2));
    }
    case 'EnergyRegen': {
      const base = data.resource('NatureEnergy').RegenPerSecond;
      return show('Nature Energy', `+${(base * (1 + now)).toFixed(2)}/s`, `+${(base * (1 + next)).toFixed(2)}/s`);
    }
    case 'Capacity': {
      const base = data.resource('NatureEnergy').Capacity;
      return show('Storage', String(Math.round(base + now)), `${Math.round(base + next)} each`);
    }
    default:
      return show(effect, `+${pct(now)}`, `+${pct(next)}`);
  }
}
