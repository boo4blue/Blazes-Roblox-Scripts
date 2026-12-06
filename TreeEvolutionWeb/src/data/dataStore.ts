// Loads TreeTuning.json, validates references (same checks as UTreeDataSubsystem::ParseTuning) and
// offers lookups. Content problems are reported, not silently ignored.
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import type { AbilityDef, ActionDef, ObjectDef, ResourceDef, Tuning } from './types';

/** C++ defaults for optional fields (FTreeActionDef / FTreeResourceHold). */
export const ACTION_DEFAULT_COLLECT_FRACTION = 0.35;
export const HOLD_DEFAULT_START_FRACTION = 1;

export class DataStore {
  private objects = new Map<string, ObjectDef>();
  private actions = new Map<string, ActionDef>();
  private abilities = new Map<string, AbilityDef>();
  private resources = new Map<ResourceId, ResourceDef>();

  constructor(readonly tuning: Tuning) {
    for (const o of tuning.Objects) this.objects.set(o.Id, o);
    for (const a of tuning.Actions) this.actions.set(a.Id, a);
    for (const a of tuning.Abilities) this.abilities.set(a.Id, a);
    for (const r of tuning.Resources) this.resources.set(r.Resource, r);
  }

  /** Returns a list of problems; empty means the data is usable. */
  validate(): string[] {
    const errors: string[] = [];
    const dupes = (ids: string[], what: string) => {
      const seen = new Set<string>();
      for (const id of ids) {
        if (!id) errors.push(`${what}: entry without Id`);
        else if (seen.has(id)) errors.push(`${what}: duplicate id '${id}'`);
        seen.add(id);
      }
    };
    dupes(this.tuning.Objects.map((o) => o.Id), 'Objects');
    dupes(this.tuning.Actions.map((a) => a.Id), 'Actions');
    dupes(this.tuning.Abilities.map((a) => a.Id), 'Abilities');
    dupes((this.tuning.Upgrades ?? []).map((u) => u.Id), 'Upgrades');
    for (const u of this.tuning.Upgrades ?? []) {
      if ((u.MaxLevel ?? 1) < 1 || u.BaseCost <= 0 || u.CostGrowth < 1) errors.push(`Upgrade ${u.Id}: needs MaxLevel >= 1, BaseCost > 0, CostGrowth >= 1`);
    }
    for (const id of RESOURCE_IDS) if (!this.resources.has(id)) errors.push(`Resources: missing ${id}`);
    for (const a of this.tuning.Actions) {
      if (a.RequiredAbility && !this.abilities.has(a.RequiredAbility)) errors.push(`Action ${a.Id}: unknown ability ${a.RequiredAbility}`);
    }
    for (const o of this.tuning.Objects) {
      for (const a of o.Actions) if (!this.actions.has(a)) errors.push(`Object ${o.Id}: unknown action ${a}`);
      if (o.RemainsId && !this.objects.has(o.RemainsId)) errors.push(`Object ${o.Id}: unknown RemainsId ${o.RemainsId}`);
      if (o.Level && o.Level.MaxLevel > 0 && (o.Level.MinLevel < 1 || o.Level.MinLevel > o.Level.MaxLevel)) errors.push(`Object ${o.Id}: bad level range`);
    }
    const dn = this.tuning.DayNight;
    if (!dn || dn.DaySeconds <= 0 || dn.NightSeconds <= 0) errors.push('DayNight: DaySeconds and NightSeconds must be > 0');
    if (!this.tuning.Evolution) errors.push('Evolution: section missing');
    for (const a of this.tuning.StartingAbilities) if (!this.abilities.has(a)) errors.push(`StartingAbilities: unknown ${a}`);
    return errors;
  }

  findObject(id: string): ObjectDef | undefined {
    return this.objects.get(id);
  }

  findAction(id: string): ActionDef | undefined {
    return this.actions.get(id);
  }

  findAbility(id: string): AbilityDef | undefined {
    return this.abilities.get(id);
  }

  resource(id: ResourceId): ResourceDef {
    const r = this.resources.get(id);
    if (!r) throw new Error(`Resource ${id} not defined`);
    return r;
  }
}

export function linearToCss(c: { R: number; G: number; B: number }, alpha = 1): string {
  // Linear -> sRGB for CSS.
  const enc = (v: number) => {
    const x = Math.min(Math.max(v, 0), 1);
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
  };
  return `rgba(${enc(c.R)}, ${enc(c.G)}, ${enc(c.B)}, ${alpha})`;
}
