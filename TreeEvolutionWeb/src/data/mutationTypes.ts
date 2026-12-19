// Mutation data (mutationTuning.json, Advanced Tree Evolution part 3, web only): every mutation with its
// category, rarity, requirements, exclusions, reveal rules, effects (upgrade effects and species perks)
// and cost. Validated on load against the species data (paths, counters, perks, materials).
import raw from './mutationTuning.json';
import { COUNTER_IDS, MATERIAL_IDS, PERK_IDS, SPECIES, type MaterialId, type PerkId, type RevealRule, type SpeciesCost, type SpeciesEffect } from './speciesTypes';
import { UPGRADE_EFFECTS } from './upgradeTypes';

export const MUTATION_CATEGORIES = ['Root', 'Trunk', 'Branch', 'Leaf', 'Heart', 'Sensory'] as const;
export type MutationCategory = (typeof MUTATION_CATEGORIES)[number];

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Legendary'] as const;
export type Rarity = (typeof RARITIES)[number];

export interface MutationDef {
  Id: string;
  Category: MutationCategory;
  Name: string;
  Rarity: Rarity;
  /** Lowest Tier rank that may take it. */
  MinTier: number;
  /** Only for a tree whose species is on one of these paths (empty = any). Hybrids count both paths. */
  Paths: string[];
  /** Cannot be held together with these (listed both ways). */
  Excludes: string[];
  Description: string;
  /** All must be reached (play record) for it to be discovered. */
  Reveal: RevealRule[];
  Effects: SpeciesEffect[];
  Perks?: Partial<Record<PerkId, number>>;
  Cost: SpeciesCost;
}

export interface MutationTuning {
  /** The Evolution price is multiplied by (1 + this × mutations already owned). */
  CostGrowthPerOwned: number;
  Categories: MutationCategory[];
  Rarities: Rarity[];
  Mutations: MutationDef[];
}

export function validateMutations(t: MutationTuning): MutationTuning {
  const fail = (msg: string): never => {
    throw new Error(`mutationTuning.json: ${msg}`);
  };
  if (!(t.CostGrowthPerOwned >= 0)) fail('CostGrowthPerOwned must be >= 0');
  if (t.Categories.join() !== MUTATION_CATEGORIES.join()) fail(`Categories must be ${MUTATION_CATEGORIES.join(', ')}`);
  if (t.Rarities.join() !== RARITIES.join()) fail(`Rarities must be ${RARITIES.join(', ')}`);
  const paths = new Set(SPECIES.Paths.map((p) => p.Id));
  const ids = new Set<string>();
  for (const m of t.Mutations) {
    if (!m.Id || ids.has(m.Id)) fail(`duplicate or missing Id "${m.Id}"`);
    ids.add(m.Id);
  }
  for (const m of t.Mutations) {
    const f = (msg: string) => fail(`${m.Id}: ${msg}`);
    if (!MUTATION_CATEGORIES.includes(m.Category)) f(`unknown Category ${m.Category}`);
    if (!RARITIES.includes(m.Rarity)) f(`unknown Rarity ${m.Rarity}`);
    if (!(Number.isInteger(m.MinTier) && m.MinTier >= 0)) f('MinTier must be an integer >= 0');
    for (const p of m.Paths) if (!paths.has(p)) f(`unknown path ${p}`);
    for (const x of m.Excludes) {
      if (x === m.Id || !ids.has(x)) f(`bad Excludes ${x}`);
      else if (!t.Mutations.find((o) => o.Id === x)!.Excludes.includes(m.Id)) f(`Excludes ${x} must be listed both ways`);
    }
    if (!m.Reveal?.length) f('needs at least one Reveal rule');
    for (const r of m.Reveal) if (!COUNTER_IDS.includes(r.Counter) || !(r.At > 0)) f(`bad Reveal ${r.Counter} ${r.At}`);
    for (const e of m.Effects) if (!UPGRADE_EFFECTS.includes(e.Effect) || !Number.isFinite(e.Value) || e.Value === 0) f(`bad effect ${e.Effect} ${e.Value}`);
    const perks = Object.entries(m.Perks ?? {});
    for (const [k, v] of perks) if (!PERK_IDS.includes(k as PerkId) || !Number.isFinite(v) || v === 0) f(`bad perk ${k} ${v}`);
    if (!m.Effects.some((e) => e.Value > 0) && !perks.some(([, v]) => v! > 0)) f('needs at least one benefit');
    if (!(m.Cost.Evolution > 0)) f('Cost.Evolution must be > 0');
    for (const [k, n] of Object.entries(m.Cost.Materials)) if (!MATERIAL_IDS.includes(k as MaterialId) || !(Number.isInteger(n) && n! > 0)) f(`bad material cost ${k} ${n}`);
  }
  for (const c of MUTATION_CATEGORIES) if (!t.Mutations.some((m) => m.Category === c)) fail(`no mutation in category ${c}`);
  return t;
}

export const MUTATIONS: MutationTuning = validateMutations(raw as MutationTuning);
