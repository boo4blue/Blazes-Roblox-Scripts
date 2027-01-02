// The tree's species (Advanced Tree Evolution). The Tier 1 breakthrough opens stage 1: one species
// per evolution path. The Tier 2 breakthrough opens stage 2: the path's advanced form, or a hybrid
// with a second path whose reveal conditions are met. The next breakthrough waits until the open
// pick is made (TreeRank.extraBlock). Each picked species adds its effects (benefits and drawbacks)
// to the upgrade bonuses, so the existing upgrades, Tier bonuses and Legacy all stack with it.
// Picks also grant species skills (skills(); game/speciesSkills.ts) and species-only perks (perk()).
// Rebirth clears it (rebornSave).
import type { MaterialId, PathDef, PerkId, SpeciesDef, SpeciesSkillId, SpeciesTuning } from '../data/speciesTypes';
import type { UpgradeEffect } from '../data/types';
import type { Evolution } from './evolution';
import type { EvolutionMaterials } from './evolutionMaterials';
import type { PlayRecord } from './playRecord';

export interface SpeciesSave {
  /** Picked species ids, stage 1 first. */
  picks: string[];
}

export type ChooseResult = 'ok' | 'closed' | 'locked' | 'evolution' | 'materials';

export interface SpeciesOption {
  def: SpeciesDef;
  path: PathDef;
  /** Why it cannot be chosen at all (null = it can, given the cost). */
  locked: string | null;
  /** Its reveal conditions are met (the normal price). */
  revealed: boolean;
  /** The price actually charged (scaled when not revealed). */
  evolution: number;
  materials: Partial<Record<MaterialId, number>>;
  affordable: boolean;
}

export const MAX_STAGE = 2;

export class TreeSpecies {
  private picks: SpeciesDef[] = [];
  private listeners: (() => void)[] = [];

  constructor(
    readonly t: SpeciesTuning,
    private evolution: Evolution,
    private materials: EvolutionMaterials,
    private record: PlayRecord,
  ) {}

  get chosen(): readonly SpeciesDef[] {
    return this.picks;
  }

  /** The newest species (null before the first pick). */
  get current(): SpeciesDef | null {
    return this.picks[this.picks.length - 1] ?? null;
  }

  path(id: string): PathDef {
    return this.t.Paths.find((p) => p.Id === id)!;
  }

  /** The path of the stage 1 species (the tree's main path), or null. */
  get mainPath(): PathDef | null {
    return this.picks[0] ? this.path(this.picks[0].Path) : null;
  }

  pathRevealed(p: PathDef): boolean {
    return this.record.meets(p.Reveal);
  }

  /** How many picks the tier allows. */
  stagesOpen(tier: number): number {
    return Math.min(Math.max(0, Math.floor(tier)), MAX_STAGE);
  }

  /** A pick is open: the tier allows one more and something can be chosen. */
  pending(tier: number): boolean {
    return this.picks.length < this.stagesOpen(tier) && this.options().some((o) => !o.locked);
  }

  /** Every species of the next stage, with whether / at what price it can be taken. */
  options(): SpeciesOption[] {
    const stage = this.picks.length + 1;
    if (stage > MAX_STAGE) return [];
    const main = this.picks[0];
    const out: SpeciesOption[] = [];
    for (const def of this.t.Species) {
      if (def.Stage !== stage) continue;
      const path = this.path(def.Path);
      let locked: string | null = null;
      let revealed = this.pathRevealed(path);
      if (!path.Enabled) locked = 'Coming later';
      else if (stage === 2 && def.HybridWith) {
        const other = main && main.Path === def.Path ? def.HybridWith : def.Path;
        const otherPath = this.path(other);
        if (!main || (main.Path !== def.Path && main.Path !== def.HybridWith)) locked = `Needs a ${this.path(def.Path).Name} or ${this.path(def.HybridWith).Name} tree`;
        else if (!otherPath.Enabled) locked = 'Coming later';
        else if (!this.pathRevealed(otherPath)) locked = `Reveal the ${otherPath.Name} path first`;
        revealed = !locked;
      } else if (stage === 2) {
        if (!main || main.Path !== def.Path) locked = `Only for a ${path.Name} tree`;
        revealed = true; // the advanced form of your own path is never hidden
      }
      const scale = revealed ? 1 : this.t.UnrevealedCostScale;
      const materials: Partial<Record<MaterialId, number>> = {};
      for (const [id, n] of Object.entries(def.Cost.Materials)) materials[id as MaterialId] = Math.ceil((n ?? 0) * scale);
      const evolution = def.Cost.Evolution * scale;
      const affordable = this.evolution.points + 1e-9 >= evolution && this.materials.has(materials);
      out.push({ def, path, locked, revealed, evolution, materials, affordable });
    }
    return out;
  }

  choose(id: string, tier: number): ChooseResult {
    if (this.picks.length >= this.stagesOpen(tier)) return 'closed';
    const o = this.options().find((x) => x.def.Id === id);
    if (!o || o.locked) return 'locked';
    if (this.evolution.points + 1e-9 < o.evolution) return 'evolution';
    if (!this.materials.has(o.materials)) return 'materials';
    if (o.evolution > 0 && !this.evolution.spend(o.evolution)) return 'evolution';
    this.materials.spend(o.materials);
    this.picks.push(o.def);
    this.changed();
    return 'ok';
  }

  /** Sum of the picked species' effect values (added to the upgrade bonuses). */
  bonus(effect: UpgradeEffect): number {
    let total = 0;
    for (const s of this.picks) for (const e of s.Effects) if (e.Effect === effect) total += e.Value;
    return total;
  }

  /** Granted species skills and their Power (the highest grant of each), in pick order. */
  skills(): Map<SpeciesSkillId, number> {
    const out = new Map<SpeciesSkillId, number>();
    for (const s of this.picks) for (const g of s.Skills ?? []) out.set(g.Id, Math.max(out.get(g.Id) ?? 0, g.Power));
    return out;
  }

  /** Sum of the picked species' value for a species-only perk (0 when none). */
  perk(id: PerkId): number {
    let total = 0;
    for (const s of this.picks) total += s.Perks?.[id] ?? 0;
    return total;
  }

  onChange(l: () => void): void {
    this.listeners.push(l);
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }

  toSave(): SpeciesSave {
    return { picks: this.picks.map((s) => s.Id) };
  }

  /** Keeps only a valid chain: one stage 1 species, then one stage 2 species that fits it. */
  restore(s: SpeciesSave | undefined): void {
    this.picks = [];
    for (const id of Array.isArray(s?.picks) ? s!.picks : []) {
      const def = this.t.Species.find((x) => x.Id === id);
      if (!def || def.Stage !== this.picks.length + 1) break;
      if (!this.path(def.Path).Enabled) break;
      if (def.Stage === 2) {
        const main = this.picks[0];
        const fits = def.HybridWith ? main.Path === def.Path || main.Path === def.HybridWith : main.Path === def.Path;
        if (!fits) break;
      }
      this.picks.push(def);
    }
    this.changed();
  }
}
