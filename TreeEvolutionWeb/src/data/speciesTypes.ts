// Advanced Tree Evolution data (speciesTuning.json, web only): evolution paths, the species on them,
// rare materials and how they drop, and the play counters that reveal paths. Validated on load.
import raw from './speciesTuning.json';
import type { UpgradeEffect } from './types';
import { UPGRADE_EFFECTS } from './upgradeTypes';

export const MATERIAL_IDS = ['AncientSeed', 'SpiritCore', 'BeastCore', 'ElementalShard', 'AbyssalFragment'] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

/** What the play record counts (game/playRecord.ts); reveal conditions name these. */
export const COUNTER_IDS = ['ManaAbsorbed', 'CrystalMana', 'DecayAbsorbed', 'TreeKills', 'HighTierKills', 'Befriended', 'RootMetres', 'BranchMetres', 'Brews'] as const;
export type CounterId = (typeof COUNTER_IDS)[number];

export const COUNTER_NAMES: Record<CounterId, string> = {
  ManaAbsorbed: 'Mana absorbed',
  CrystalMana: 'Mana from crystals',
  DecayAbsorbed: 'Nutrients from decay',
  TreeKills: 'Creatures killed by the tree',
  HighTierKills: 'Tier 1+ creatures killed',
  Befriended: 'Creatures befriended',
  RootMetres: 'Metres of root grown',
  BranchMetres: 'Metres of branch grown',
  Brews: 'Life Essence brewed',
};

export interface MaterialDef {
  Id: MaterialId;
  Name: string;
  Description: string;
}

export interface DropTuning {
  /** Spirit Cores per glowmoth the tree kills. */
  GlowmothSpiritCores: number;
  /** Mana absorbed from underground mana crystals per Spirit Core. */
  CrystalManaPerSpiritCore: number;
  /** Beast Cores per tier of a Tier 1+ creature the tree kills. */
  BeastCoresPerTier: number;
  AncientSeedsPerBuriedSeed: number;
  /** Mana from surface crystals per Elemental Shard. */
  SurfaceCrystalManaPerShard: number;
  /** Nutrients from dead roots and bones per Abyssal Fragment. */
  DecayNutrientsPerFragment: number;
}

export interface RevealRule {
  Counter: CounterId;
  At: number;
}

export interface PathDef {
  Id: string;
  Name: string;
  Theme: string;
  /** False: shown on the map, not choosable yet. */
  Enabled: boolean;
  /** All must be reached for the path to be revealed. */
  Reveal: RevealRule[];
}

export interface SpeciesEffect {
  Effect: UpgradeEffect;
  /** Added to the upgrade bonus; negative = drawback. */
  Value: number;
}

export interface SpeciesCost {
  Evolution: number;
  Materials: Partial<Record<MaterialId, number>>;
}

export interface SpeciesDef {
  Id: string;
  Name: string;
  Path: string;
  /** 1 = picked at the Tier 1 breakthrough, 2 = at Tier 2 (advanced form or hybrid). */
  Stage: 1 | 2;
  /** Hybrids: the second path. Open to a tree whose stage 1 species is on Path or HybridWith,
   *  once the other path is revealed. */
  HybridWith?: string;
  Description: string;
  Effects: SpeciesEffect[];
  Cost: SpeciesCost;
}

export interface SpeciesTuning {
  UnrevealedCostScale: number;
  Materials: MaterialDef[];
  Drops: DropTuning;
  Paths: PathDef[];
  Species: SpeciesDef[];
}

export function validateSpecies(t: SpeciesTuning): SpeciesTuning {
  const fail = (msg: string): never => {
    throw new Error(`speciesTuning.json: ${msg}`);
  };
  if (!(t.UnrevealedCostScale >= 1)) fail('UnrevealedCostScale must be >= 1');
  const mats = t.Materials.map((m) => m.Id);
  if (mats.length !== MATERIAL_IDS.length || !MATERIAL_IDS.every((id) => mats.includes(id))) fail(`Materials must list exactly ${MATERIAL_IDS.join(', ')}`);
  for (const [k, v] of Object.entries(t.Drops)) if (!(Number.isFinite(v) && v > 0)) fail(`Drops.${k} must be > 0`);
  const paths = new Set<string>();
  for (const p of t.Paths) {
    if (!p.Id || paths.has(p.Id)) fail(`duplicate or missing path Id "${p.Id}"`);
    paths.add(p.Id);
    if (!p.Reveal?.length) fail(`${p.Id}: needs at least one Reveal rule`);
    for (const r of p.Reveal) if (!COUNTER_IDS.includes(r.Counter) || !(r.At > 0)) fail(`${p.Id}: bad Reveal ${r.Counter} ${r.At}`);
  }
  const ids = new Set<string>();
  for (const s of t.Species) {
    if (!s.Id || ids.has(s.Id)) fail(`duplicate or missing species Id "${s.Id}"`);
    ids.add(s.Id);
    if (!paths.has(s.Path)) fail(`${s.Id}: unknown path ${s.Path}`);
    if (s.Stage !== 1 && s.Stage !== 2) fail(`${s.Id}: Stage must be 1 or 2`);
    if (s.HybridWith !== undefined && (s.Stage !== 2 || !paths.has(s.HybridWith) || s.HybridWith === s.Path)) fail(`${s.Id}: HybridWith needs Stage 2 and another known path`);
    if (!s.Effects?.length) fail(`${s.Id}: needs Effects`);
    for (const e of s.Effects) if (!UPGRADE_EFFECTS.includes(e.Effect) || !Number.isFinite(e.Value) || e.Value === 0) fail(`${s.Id}: bad effect ${e.Effect} ${e.Value}`);
    if (!(s.Cost.Evolution >= 0)) fail(`${s.Id}: Cost.Evolution must be >= 0`);
    for (const [m, n] of Object.entries(s.Cost.Materials)) if (!mats.includes(m as MaterialId) || !(Number.isInteger(n) && n! > 0)) fail(`${s.Id}: bad material cost ${m} ${n}`);
  }
  for (const p of t.Paths) if (!t.Species.some((s) => s.Path === p.Id && s.Stage === 1 && !s.HybridWith)) fail(`${p.Id}: needs a Stage 1 species`);
  return t;
}

export const SPECIES: SpeciesTuning = validateSpecies(raw as SpeciesTuning);
