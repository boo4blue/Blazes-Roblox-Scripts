// "Now -> next level" text for an upgrade row in Tree Status: one part per effect, using the live
// tree so bonuses from Tier, rebirth and spirit fruit are included.
import type { DataStore } from '../data/dataStore';
import type { UpgradeDef, UpgradeEffect } from '../data/types';
import { rootReachM, type TreeContext } from '../game/actionEvaluator';
import { GROWTH } from '../data/growthTypes';
import { SEED_NURTURE as SN, SPIRIT_FIELD as SF } from '../data/upgradeTypes';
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
    case 'BranchTips':
      return show('Branch tips', String(GROWTH.Branches.MaxTips + Math.floor(now)), String(GROWTH.Branches.MaxTips + Math.floor(next)));
    case 'BranchReach': {
      const m = (b: number) => `${(GROWTH.Branches.MaxLength * (1 + b)).toFixed(1)} m`;
      return show('Branch length', m(now), m(next));
    }
    case 'LeafDensity': {
      const per = (b: number) => `${((1 + b) / GROWTH.Branches.LeafSpacing).toFixed(1)}`;
      return show('Leaves per metre', per(now), per(next));
    }
    case 'VineCount':
      return show('Vines', String(Math.floor(now)), String(Math.floor(next)));
    case 'VineReach': {
      const m = (b: number) => `${(GROWTH.Vines.MaxLength * (1 + b)).toFixed(1)} m`;
      return show('Vine length', m(now), m(next));
    }
    case 'SplitChildren': {
      const n = (b: number) => String(Math.max(1, Math.round(GROWTH.Branches.SplitCount)) + Math.floor(b));
      return show('Sub-branches per split', n(now), n(next));
    }
    case 'RootTips':
      return show('Root tips', String(GROWTH.Roots.MaxTips + Math.floor(now)), String(GROWTH.Roots.MaxTips + Math.floor(next)));
    case 'RootGrowSpeed':
      return show('Root growth', `+${pct(now)}`, `+${pct(next)}`);
    case 'RootDepth': {
      const d = (b: number) => `${(GROWTH.Underground.MaxDepth + b).toFixed(0)} m (Taproot ${(GROWTH.Underground.MaxDepth + b * GROWTH.Combine.TaprootDepthScale).toFixed(0)} m)`;
      return show('Root depth', d(now), d(next));
    }
    case 'GripStrength':
      return show('Grip strength', `+${pct(now)}`, `+${pct(next)}`);
    case 'VineGrowSpeed':
      return show('Vine growth', `+${pct(now)}`, `+${pct(next)}`);
    case 'BranchGrowSpeed':
      return show('Branch growth', `+${pct(now)}`, `+${pct(next)}`);
    case 'ParalyseSeconds':
      return show('Paralyse', `${now.toFixed(1)} s`, `${next.toFixed(1)} s`);
    case 'DrainBonus':
      return show('Wrap / Impale', `+${pct(now)}`, `+${pct(next)}`);
    case 'DrainMana':
      return show('Mana from draining', `+${now.toFixed(1)}`, `+${next.toFixed(1)}`);
    case 'TaprootDepth':
      return show('Taproot absorb', `+${pct(now)}/m deep`, `+${pct(next)}/m deep`);
    case 'TaprootHealth':
      return show('Taproot health', `+${pct(now)}`, `+${pct(next)}`);
    case 'LimbRegen':
      return show('Limb healing', `+${pct(now)}`, `+${pct(next)}`);
    case 'RecoverInPlace':
      return show('Withered limbs recover in place', now > 0 ? 'yes' : 'no', next > 0 ? 'yes' : 'no');
    case 'Ironbark':
      return show('Damage taken', pct(1 / (1 + now)), pct(1 / (1 + next)));
    case 'SpiritField': {
      const r = (lv: number) => (lv > 0 ? `${(SF.BaseRadius + SF.RadiusPerLevel * lv).toFixed(1)} m` : 'none');
      const slow = (lv: number) => `${pct(lv > 0 ? Math.max(SF.MinSpeedFactor, 1 - SF.SlowPerLevel * lv) : 1)}`;
      show('Aura', r(now), r(next));
      show('Wild speed inside', slow(now), slow(next));
      return show('Mana / Energy regen', `+${pct(SF.RegenPerLevel * now)}`, `+${pct(SF.RegenPerLevel * next)}`);
    }
    case 'ManaRegen': {
      const base = data.resource('Mana').RegenPerSecond;
      return show('Mana', `+${(base * (1 + now)).toFixed(2)}/s`, `+${(base * (1 + next)).toFixed(2)}/s`);
    }
    case 'SeedNurture':
      return show('Regen per grown helper tree', `+${pct(SN.RegenPerTreePerLevel * now)}`, `+${pct(SN.RegenPerTreePerLevel * next)}`);
    default:
      return show(effect, `+${pct(now)}`, `+${pct(next)}`);
  }
}
