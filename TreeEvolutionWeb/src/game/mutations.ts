// Mutations (Advanced Tree Evolution part 3). A mutation is discovered when its reveal counters (the
// play record) are reached; a discovered one can be bought with Evolution plus rare materials when the
// tree meets its requirements (Tier, path) and holds nothing it excludes. No limit on how many; each one
// owned raises the Evolution price of the next (CostGrowthPerOwned). Owned mutations add their effects to
// the upgrade bonuses (like species) and their perks to the species perks. They stay for this life;
// rebirth clears them (rebornSave). Numbers: mutationTuning.json.
import type { MutationDef, MutationTuning } from '../data/mutationTypes';
import type { MaterialId, PerkId } from '../data/speciesTypes';
import type { UpgradeEffect } from '../data/types';
import type { Evolution } from './evolution';
import type { EvolutionMaterials } from './evolutionMaterials';
import type { PlayRecord } from './playRecord';
import type { TreeSpecies } from './species';

export interface MutationSave {
  owned: string[];
}

export type TakeResult = 'ok' | 'unknown' | 'owned' | 'hidden' | 'locked' | 'evolution' | 'materials';

export interface MutationOption {
  def: MutationDef;
  owned: boolean;
  discovered: boolean;
  /** Why it cannot be taken (null = it can, given the cost). */
  locked: string | null;
  /** The Evolution price now (grows with mutations owned). */
  evolution: number;
  materials: Partial<Record<MaterialId, number>>;
  affordable: boolean;
}

export class TreeMutations {
  private owned: MutationDef[] = [];
  /** Discovered ones already announced (not saved: rebuilt from the record on load). */
  private announced = new Set<string>();
  private listeners: (() => void)[] = [];

  constructor(
    readonly t: MutationTuning,
    private evolution: Evolution,
    private materials: EvolutionMaterials,
    private record: PlayRecord,
    private species: TreeSpecies,
    private tier: () => number,
  ) {}

  def(id: string): MutationDef | undefined {
    return this.t.Mutations.find((m) => m.Id === id);
  }

  get list(): readonly MutationDef[] {
    return this.owned;
  }

  has(id: string): boolean {
    return this.owned.some((m) => m.Id === id);
  }

  discovered(m: MutationDef): boolean {
    return this.record.meets(m.Reveal);
  }

  /** The paths of the tree's species (the main path, the hybrid's second path). */
  private treePaths(): Set<string> {
    const out = new Set<string>();
    for (const s of this.species.chosen) {
      out.add(s.Path);
      if (s.HybridWith) out.add(s.HybridWith);
    }
    return out;
  }

  /** Why the tree cannot hold `m` now (null = it can). Ignores discovery and cost. */
  private requirement(m: MutationDef): string | null {
    if (this.tier() < m.MinTier) return `Needs Tier ${m.MinTier}`;
    if (m.Paths.length) {
      const mine = this.treePaths();
      if (!m.Paths.some((p) => mine.has(p))) return `Only for a ${m.Paths.map((p) => this.species.path(p).Name).join(' or ')} tree`;
    }
    const clash = this.owned.find((o) => m.Excludes.includes(o.Id));
    if (clash) return `Cannot combine with ${clash.Name}`;
    return null;
  }

  /** Evolution price of the next mutation. */
  evolutionPrice(m: MutationDef): number {
    return m.Cost.Evolution * (1 + this.t.CostGrowthPerOwned * this.owned.length);
  }

  option(m: MutationDef): MutationOption {
    const owned = this.has(m.Id);
    const discovered = owned || this.discovered(m);
    const locked = owned ? null : this.requirement(m);
    const evolution = this.evolutionPrice(m);
    const materials = { ...m.Cost.Materials };
    const affordable = this.evolution.points + 1e-9 >= evolution && this.materials.has(materials);
    return { def: m, owned, discovered, locked, evolution, materials, affordable };
  }

  options(): MutationOption[] {
    return this.t.Mutations.map((m) => this.option(m));
  }

  /** Discovered, not owned, allowed and affordable right now. */
  get affordableCount(): number {
    return this.options().filter((o) => !o.owned && o.discovered && !o.locked && o.affordable).length;
  }

  take(id: string): TakeResult {
    const m = this.def(id);
    if (!m) return 'unknown';
    const o = this.option(m);
    if (o.owned) return 'owned';
    if (!o.discovered) return 'hidden';
    if (o.locked) return 'locked';
    if (this.evolution.points + 1e-9 < o.evolution) return 'evolution';
    if (!this.materials.has(o.materials)) return 'materials';
    if (!this.evolution.spend(o.evolution)) return 'evolution';
    this.materials.spend(o.materials);
    this.owned.push(m);
    this.announced.add(m.Id);
    this.changed();
    return 'ok';
  }

  /** Mutations discovered since the last call (each returned once). */
  newlyDiscovered(): MutationDef[] {
    const out: MutationDef[] = [];
    for (const m of this.t.Mutations) {
      if (this.announced.has(m.Id) || !this.discovered(m)) continue;
      this.announced.add(m.Id);
      out.push(m);
    }
    return out;
  }

  /** Sum of the owned mutations' effect values (added to the upgrade bonuses). */
  bonus(effect: UpgradeEffect): number {
    let total = 0;
    for (const m of this.owned) for (const e of m.Effects) if (e.Effect === effect) total += e.Value;
    return total;
  }

  perk(id: PerkId): number {
    let total = 0;
    for (const m of this.owned) total += m.Perks?.[id] ?? 0;
    return total;
  }

  onChange(l: () => void): void {
    this.listeners.push(l);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  toSave(): MutationSave {
    return { owned: this.owned.map((m) => m.Id) };
  }

  /**
   * Keeps known ids, once each, skipping any that clashes with one kept before it. Requirements (Tier,
   * path) are not re-checked: they only ever grow within a life. Call after the species is restored.
   * Everything already discovered counts as announced, so a reload does not toast it again.
   */
  restore(s: MutationSave | undefined): void {
    this.owned = [];
    for (const id of Array.isArray(s?.owned) ? s!.owned : []) {
      const m = this.def(id);
      if (!m || this.has(id) || this.owned.some((o) => m.Excludes.includes(o.Id))) continue;
      this.owned.push(m);
    }
    this.announced = new Set(this.t.Mutations.filter((m) => this.has(m.Id) || this.discovered(m)).map((m) => m.Id));
    this.changed();
  }
}
