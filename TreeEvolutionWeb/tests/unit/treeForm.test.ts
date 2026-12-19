// Advanced Tree Evolution part 4: the tree's physical form, the limb re-fit, the cinematic timing and
// the rebuilt sapling.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { FORM, validateForm, type FormTuning } from '../../src/data/formTypes';
import { GROWTH } from '../../src/data/growthTypes';
import { MUTATIONS } from '../../src/data/mutationTypes';
import { SPECIES } from '../../src/data/speciesTypes';
import { FormTransition } from '../../src/game/formTransition';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { TreeResources } from '../../src/game/treeResources';
import { computeForm, formBonus, formWith, mutationChangesLook } from '../../src/game/treeForm';
import { PreviewOrbit } from '../../src/game/previewOrbit';
import { Sapling } from '../../src/world/sapling';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { TreeCoreWasm } from '../../src/wasm/coreBridge';

const tuning = tuningJson as unknown as Tuning;
const W = tuning.World;
const sp = (...ids: string[]) => ids.map((id) => SPECIES.Species.find((s) => s.Id === id)!);
const mu = (...ids: string[]) => ids.map((id) => MUTATIONS.Mutations.find((m) => m.Id === id)!);

describe('form tuning', () => {
  it('rejects bad data', () => {
    const bad = (f: (t: FormTuning) => void) => {
      const t = structuredClone(FORM);
      f(t);
      return () => validateForm(t);
    };
    expect(bad((t) => t.TierScale.pop())).toThrow();
    expect(bad((t) => (t.TierScale = [1, 0.8, 2]))).toThrow(); // shrinks
    expect(bad((t) => (t.Paths = t.Paths.filter((p) => p.Path !== 'spirit')))).toThrow(); // enabled path without a form
    expect(bad((t) => (t.Mutations[0].Mutation = 'nope'))).toThrow();
    expect(bad((t) => (t.Paths[0].Addons![0].Kind = 'wings' as never))).toThrow();
    expect(bad((t) => (t.Transition.GrowSeconds = 0))).toThrow();
    expect(bad((t) => (t.Preview.ZoomMin = 3))).toThrow(); // above ZoomMax
    expect(bad((t) => (t.Preview.StartPitchDeg = 80))).toThrow(); // outside the pitch range
    expect(bad((t) => (t.Preview.FieldOfViewDeg = 0))).toThrow();
  });
});

describe('tree form', () => {
  it('is the plain sapling at Tier 0 and grows with the Tier', () => {
    const f0 = computeForm(FORM, W, 0, [], []);
    expect(f0.heightCm).toBeCloseTo(W.SaplingHeight);
    expect(f0.trunkRadiusCm).toBeCloseTo(W.SaplingTrunkRadius);
    expect(f0.branches).toBe(W.SaplingBranches);
    expect(f0.addons).toEqual([]);
    expect(f0.barkTint).toEqual([1, 1, 1]);
    const f2 = computeForm(FORM, W, 2, [], []);
    expect(f2.heightCm).toBeCloseTo(W.SaplingHeight * FORM.TierScale[2]);
    expect(f2.branches).toBe(W.SaplingBranches + FORM.TierBranchesAdd[2]);
    expect(f2.key).not.toBe(f0.key);
    expect(formBonus(FORM, 0, 'Capacity')).toBe(0);
    expect(formBonus(FORM, 1, 'Capacity')).toBe(FORM.StoragePerTier[1]);
    expect(formBonus(FORM, 2, 'Capacity')).toBe(FORM.StoragePerTier[2]);
    expect(formBonus(FORM, 2, 'EnergyRegen')).toBe(0);
  });

  it('takes its build, tint and add-ons from the species path', () => {
    const p = FORM.Paths.find((x) => x.Path === 'worldroot')!;
    const f = computeForm(FORM, W, 1, sp('worldroot'), []);
    expect(f.trunkRadiusCm).toBeCloseTo(W.SaplingTrunkRadius * FORM.TierScale[1] * p.GirthScale!, 2);
    expect(f.roots).toBe(W.SaplingRoots + FORM.TierRootsAdd[1] + p.RootsAdd!);
    expect(f.barkTint).toEqual(p.BarkTint);
    expect(f.addons.map((a) => a.kind)).toEqual(['buttresses']);
    expect(f.addons[0].size).toBeCloseTo(p.Addons![0].Size * FORM.TierScale[1]);
  });

  it('an advanced form is bigger with more add-ons; a hybrid wears both paths', () => {
    const one = computeForm(FORM, W, 2, sp('thornfang'), []);
    const two = computeForm(FORM, W, 2, sp('thornfang', 'tyrant'), []);
    expect(two.heightCm).toBeCloseTo(one.heightCm * FORM.Stage2.HeightScale, 2);
    expect(two.addons[0].count).toBe(Math.round(one.addons[0].count * FORM.Stage2.AddonCountScale));
    const hybrid = computeForm(FORM, W, 2, sp('spiritleaf', 'spiritfang'), []);
    expect(hybrid.addons.map((a) => a.kind).sort()).toEqual(['motes', 'thorns']);
  });

  it('mutations with a look reshape it; others leave it alone', () => {
    const base = computeForm(FORM, W, 1, [], []);
    const pillar = computeForm(FORM, W, 1, [], mu('pillar_trunk', 'stone_bark'));
    expect(pillar.trunkRadiusCm).toBeCloseTo(base.trunkRadiusCm * 1.25, 2);
    expect(pillar.addons.map((a) => a.kind)).toEqual(['plates']);
    expect(computeForm(FORM, W, 1, [], mu('steady_heart')).key).toBe(base.key);
    expect(mutationChangesLook(FORM, 'steady_heart')).toBe(false);
    expect(mutationChangesLook(FORM, 'pillar_trunk')).toBe(true);
    const many = computeForm(FORM, W, 2, [], mu('forked_boughs', 'questing_roots'));
    expect(many.branches).toBeLessThanOrEqual(FORM.MaxBranches);
    expect(many.roots).toBe(W.SaplingRoots + FORM.TierRootsAdd[2] + 3);
  });
});

describe('try-on form (part 5)', () => {
  it('is the form with one more species or mutation; an owned one changes nothing', () => {
    const now = computeForm(FORM, W, 1, sp('thornfang'), mu('stone_bark'));
    expect(formWith(FORM, W, 1, sp('thornfang'), mu('stone_bark'), null).key).toBe(now.key);
    const withPillar = formWith(FORM, W, 1, sp('thornfang'), mu('stone_bark'), { mutation: mu('pillar_trunk')[0] });
    expect(withPillar.key).toBe(computeForm(FORM, W, 1, sp('thornfang'), mu('stone_bark', 'pillar_trunk')).key);
    expect(withPillar.heightCm).toBeGreaterThan(now.heightCm);
    expect(formWith(FORM, W, 1, sp('thornfang'), mu('stone_bark'), { mutation: mu('stone_bark')[0] }).key).toBe(now.key);
    const first = formWith(FORM, W, 1, [], [], { species: sp('worldroot')[0] });
    expect(first.addons.map((a) => a.kind)).toEqual(['buttresses']);
    expect(first.roots).toBeGreaterThan(computeForm(FORM, W, 1, [], []).roots);
    const advanced = formWith(FORM, W, 2, sp('thornfang'), [], { species: sp('tyrant')[0] });
    expect(advanced.key).toBe(computeForm(FORM, W, 2, sp('thornfang', 'tyrant'), []).key);
  });
});

describe('preview orbit (part 5)', () => {
  const P = FORM.Preview;
  const DEG = Math.PI / 180;
  it('spins on its own, stops while held, and resumes after the delay', () => {
    const o = new PreviewOrbit(P);
    expect(o.spinning).toBe(true);
    o.update(1);
    expect(o.yaw).toBeCloseTo(P.AutoSpinDegPerSecond * DEG);
    o.hold(true);
    const y = o.yaw;
    o.update(10);
    expect(o.yaw).toBe(y);
    o.hold(false);
    o.update(P.SpinResumeSeconds / 2);
    expect(o.yaw).toBe(y);
    expect(o.spinning).toBe(false);
    o.update(P.SpinResumeSeconds);
    expect(o.spinning).toBe(true);
    expect(o.yaw).toBeGreaterThan(y);
  });

  it('drags turn and tilt (tilt clamped); zoom is clamped', () => {
    const o = new PreviewOrbit(P);
    o.drag(100, 0);
    expect(o.yaw).toBeCloseTo(-100 * P.DragDegPerPixel * DEG);
    o.drag(0, 100000);
    expect(o.pitch).toBeCloseTo(P.PitchMaxDeg * DEG);
    o.drag(0, -100000);
    expect(o.pitch).toBeCloseTo(P.PitchMinDeg * DEG);
    o.zoomBy(100);
    expect(o.zoom).toBe(P.ZoomMax);
    o.zoomBy(0.0001);
    expect(o.zoom).toBe(P.ZoomMin);
    o.zoomBy(NaN);
    expect(o.zoom).toBe(P.ZoomMin);
    o.resetView();
    o.wheel(1);
    expect(o.zoom).toBeCloseTo(1 + P.WheelZoomPerNotch);
    o.wheel(-1);
    expect(o.zoom).toBeCloseTo(1);
  });
});

describe('form transition', () => {
  it('waits until allowed, grows, orbits, then ends; skip ends it at once', () => {
    const tr = FORM.Transition;
    const x = new FormTransition(tr);
    expect(x.grow).toBe(1);
    x.request();
    expect(x.tick(0.1, false)).toBe(false);
    expect(x.phase).toBe('waiting');
    expect(x.tick(0.1, true)).toBe(true);
    expect(x.grow).toBe(0);
    expect(x.orbit).toBe(0);
    x.tick(tr.GrowSeconds / 2, true);
    expect(x.grow).toBeCloseTo(0.5);
    x.tick(tr.GrowSeconds, true);
    expect(x.grow).toBe(1);
    expect(x.orbit).toBeGreaterThan(0);
    x.tick(x.duration, true);
    expect(x.phase).toBe('idle');
    expect(x.orbit).toBe(-1);
    x.request();
    x.tick(0, true);
    x.skip();
    expect(x.phase).toBe('idle');
    expect(x.remaining).toBe(0);
  });
});

describe('limb re-fit', () => {
  const flat = () => 0;
  function net() {
    const origin = new THREE.Vector3(0, 0, 0);
    const field = new UndergroundField(GROWTH.Underground, origin, flat);
    const network = new LimbNetwork(GROWTH, origin, W.SaplingTrunkRadius / 100, flat);
    const branchSpace = createSurfaceSpace(flat, GROWTH.Branches.MinGroundClearance, GROWTH.Branches.MaxHeight, () => []);
    const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? field.rootSpace() : branchSpace);
    network.createStarting(space);
    return { network, space };
  }
  const out = (l: { base(): THREE.Vector3 }) => Math.hypot(l.base().x, l.base().z);

  it('moves trunk limbs (and their split tips) onto the bigger trunk, once', () => {
    const { network, space } = net();
    const resources = new TreeResources();
    resources.configure(tuning.Resources);
    resources.add('NatureEnergy', 1000);
    const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: 1, space };
    const branch = network.ofKind('branch')[0];
    const dir = branch.tip().clone().sub(branch.base()).normalize();
    while (branch.length < GROWTH.Branches.MinSplitLength) branch.extend(dir, 0.05);
    const split = network.split(branch, ctx);
    expect(split.reason).toBe('');
    const kidBase = split.children[0].base().clone();
    const branchBase = branch.base().clone();
    const r = (W.SaplingTrunkRadius * 2.4) / 100;
    expect(network.fitTrunk(r, 2.4)).toBeGreaterThan(0);
    for (const l of network.limbs.filter((x) => !x.parent)) {
      expect(out(l)).toBeCloseTo(r * (l.kind === 'root' ? 1.1 : 0.6), 4);
    }
    expect(branch.base().y).toBeCloseTo(GROWTH.Branches.AttachHeights[0] * 2.4, 4);
    // The split tip moved with its parent.
    const moved = branch.base().clone().sub(branchBase);
    expect(split.children[0].base().distanceTo(kidBase.add(moved))).toBeLessThan(1e-6);
    expect(network.fitTrunk(r, 2.4)).toBe(0); // idempotent: a reload re-fits nothing
  });
});

describe('rebuilt sapling', () => {
  let core: TreeCoreWasm;
  beforeAll(async () => {
    core = await TreeCoreWasm.load(readFileSync(new URL('../../src/wasm/tree_core.wasm', import.meta.url)));
  });

  it('grows taller with the form and carries its add-ons', () => {
    const s = new Sapling(core, W, 0, 1);
    const h0 = s.crownTop.y;
    const form = computeForm(FORM, W, 2, sp('worldroot', 'colossus'), mu('stone_bark', 'ancient_heart'));
    expect(s.rebuild(form, FORM.Transition)).toBe(true);
    expect(s.rebuild(form, FORM.Transition)).toBe(false); // same form: nothing to do
    expect(s.crownTop.y).toBeGreaterThan(h0 * 2);
    const c = s.addonCounts;
    expect(c.buttresses).toBe(form.addons.find((a) => a.kind === 'buttresses')!.count);
    expect(c.plates).toBeGreaterThan(0);
    expect(c.heartglow).toBe(1);
  });
});
