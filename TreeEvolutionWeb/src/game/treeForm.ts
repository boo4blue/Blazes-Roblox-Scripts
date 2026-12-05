// The tree's physical form (Advanced Tree Evolution part 4): size, build, tint and add-on meshes worked
// out from the Tier, the species and the mutations. Pure: no save data of its own (everything it reads is
// saved elsewhere), so a reload rebuilds the same tree.
//  - Size: base sapling × TierScale[tier] × the main path's HeightScale / GirthScale (× Stage2 for an
//    advanced form or hybrid) × each owned mutation's scales.
//  - Branches / roots: base + Tier adds + path adds + mutation adds, capped.
//  - Tint: the main path's, half of a hybrid's second path, then each mutation's (all multiply).
//  - Add-ons: every path the tree is on (more at stage 2), then each mutation that has a look.
//  - Storage: StoragePerTier[tier] Capacity (added to the upgrade bonuses).
// Numbers: formTuning.json.
import type { AddonKind, FormLook, FormTuning, Rgb } from '../data/formTypes';
import type { MutationDef } from '../data/mutationTypes';
import type { SpeciesDef } from '../data/speciesTypes';
import type { UpgradeEffect } from '../data/types';

export interface SaplingBase {
  SaplingHeight: number; // cm
  SaplingTrunkRadius: number; // cm
  SaplingBranches: number;
  SaplingRoots: number;
}

export interface FormAddon {
  kind: AddonKind;
  count: number;
  /** Metres (already scaled with the tree). */
  size: number;
  color: Rgb;
}

export interface TreeForm {
  tier: number;
  heightCm: number;
  trunkRadiusCm: number;
  branches: number;
  roots: number;
  /** Height / girth relative to the base sapling. */
  heightScale: number;
  girthScale: number;
  barkTint: Rgb;
  leafTint: Rgb;
  addons: FormAddon[];
  /** Equal keys = identical trees. */
  key: string;
}

const HYBRID_TINT_SHARE = 0.5;

const mulTint = (a: Rgb, b: Rgb | undefined, share = 1): Rgb => (b ? [a[0] * (1 + (b[0] - 1) * share), a[1] * (1 + (b[1] - 1) * share), a[2] * (1 + (b[2] - 1) * share)] : a);

const tierIndex = (t: FormTuning, tier: number) => Math.min(Math.max(Math.floor(tier), 0), t.TierScale.length - 1);

/** The paths the tree is on, main path first (stage 1 species), then a hybrid's second path. */
export function formPaths(species: readonly SpeciesDef[]): string[] {
  const out: string[] = [];
  for (const s of species) {
    if (!out.includes(s.Path)) out.push(s.Path);
    if (s.HybridWith && !out.includes(s.HybridWith)) out.push(s.HybridWith);
  }
  return out;
}

export function computeForm(t: FormTuning, base: SaplingBase, tier: number, species: readonly SpeciesDef[], mutations: readonly MutationDef[]): TreeForm {
  const ti = tierIndex(t, tier);
  const stage2 = species.some((s) => s.Stage === 2);
  const paths = formPaths(species);
  let height = t.TierScale[ti];
  let girth = t.TierScale[ti];
  let branches = base.SaplingBranches + t.TierBranchesAdd[ti];
  let roots = base.SaplingRoots + t.TierRootsAdd[ti];
  let bark: Rgb = [1, 1, 1];
  let leaf: Rgb = [1, 1, 1];
  const addons: FormAddon[] = [];
  const countScale = stage2 ? t.Stage2.AddonCountScale : 1;
  const addAddons = (l: FormLook, scale: number) => {
    for (const a of l.Addons ?? []) addons.push({ kind: a.Kind, count: Math.max(1, Math.round(a.Count * scale)), size: a.Size * t.TierScale[ti], color: [...a.Color] as Rgb });
  };

  paths.forEach((id, i) => {
    const p = t.Paths.find((x) => x.Path === id);
    if (!p) return;
    if (i === 0) {
      height *= p.HeightScale ?? 1;
      girth *= p.GirthScale ?? 1;
      branches += p.BranchesAdd ?? 0;
      roots += p.RootsAdd ?? 0;
      bark = mulTint(bark, p.BarkTint);
      leaf = mulTint(leaf, p.LeafTint);
    } else {
      bark = mulTint(bark, p.BarkTint, HYBRID_TINT_SHARE);
      leaf = mulTint(leaf, p.LeafTint, HYBRID_TINT_SHARE);
    }
    addAddons(p, countScale);
  });
  if (stage2) {
    height *= t.Stage2.HeightScale;
    girth *= t.Stage2.GirthScale;
  }
  for (const m of mutations) {
    const l = t.Mutations.find((x) => x.Mutation === m.Id);
    if (!l) continue;
    height *= l.HeightScale ?? 1;
    girth *= l.GirthScale ?? 1;
    branches += l.BranchesAdd ?? 0;
    roots += l.RootsAdd ?? 0;
    bark = mulTint(bark, l.BarkTint);
    leaf = mulTint(leaf, l.LeafTint);
    addAddons(l, 1); // a mutation's pieces do not grow with the stage
  }
  branches = Math.min(Math.max(branches, 2), t.MaxBranches);
  roots = Math.min(Math.max(roots, 2), t.MaxRoots);
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const form = {
    tier: ti,
    heightCm: r3(base.SaplingHeight * height),
    trunkRadiusCm: r3(base.SaplingTrunkRadius * girth),
    branches,
    roots,
    heightScale: r3(height),
    girthScale: r3(girth),
    barkTint: bark.map(r3) as Rgb,
    leafTint: leaf.map(r3) as Rgb,
    addons,
  };
  return { ...form, key: JSON.stringify(form) };
}

/** A species or mutation to try on in the evolution screen's preview. */
export type FormCandidate = { species: SpeciesDef } | { mutation: MutationDef } | null;

/** The form the tree WOULD have with one more species or mutation (part 5 preview). Pure. A candidate
 *  it already owns changes nothing. */
export function formWith(t: FormTuning, base: SaplingBase, tier: number, species: readonly SpeciesDef[], mutations: readonly MutationDef[], candidate: FormCandidate): TreeForm {
  if (candidate && 'species' in candidate && !species.some((s) => s.Id === candidate.species.Id)) species = [...species, candidate.species];
  if (candidate && 'mutation' in candidate && !mutations.some((m) => m.Id === candidate.mutation.Id)) mutations = [...mutations, candidate.mutation];
  return computeForm(t, base, tier, species, mutations);
}

/** Storage the tree's size adds (an upgrade bonus source). */
export function formBonus(t: FormTuning, tier: number, effect: UpgradeEffect): number {
  return effect === 'Capacity' ? t.StoragePerTier[tierIndex(t, tier)] : 0;
}

/** True if owning the mutation changes how the tree looks (it gets a cinematic). */
export function mutationChangesLook(t: FormTuning, id: string): boolean {
  return t.Mutations.some((m) => m.Mutation === id);
}
