// Tap-to-act: what a limb can do with a tapped thing, auto-growing to it (arrive / refuse / stop on
// no energy / give up when stuck), and skills fired from a controlled tip (range, spores centre).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { GROWTH, validateGrowthTuning, type GrowthTuning } from '../../src/data/growthTypes';
import { RANK } from '../../src/data/rankTypes';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import { TreeRank } from '../../src/game/treeRank';
import { ActiveSkills } from '../../src/game/activeSkills';
import { controlSkillPlans, razorPlan } from '../../src/game/controlSkills';
import type { Interactable } from '../../src/game/interactable';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace, headingFromDirection, NO_STEER } from '../../src/game/growth/growthSteering';
import { runLimbAction, type LimbWorld } from '../../src/game/growth/limbActions';
import type { BranchWorld } from '../../src/game/growth/branchTypes';
import { growNeeded, LimbAutoGrow } from '../../src/game/growth/limbAutoGrow';
import { pickTapTarget, tapPlans, type TapTarget } from '../../src/game/growth/tapTargets';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import type { Limb } from '../../src/game/growth/limb';

const data = new DataStore(tuningJson as unknown as Tuning);
const G: GrowthTuning = GROWTH;
const A = G.AutoGrow;
const flat = () => 0;
const DT = 0.05;

function setup() {
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution: new Evolution(), upgrades: new TreeUpgrades(data.tuning.Upgrades), trunk: [0, 0, 0] };
  const origin = new THREE.Vector3(0, 0, 0);
  const field = new UndergroundField(G.Underground, origin, flat);
  const soil = new SoilCreatures(G.SoilCreatures, field, 99, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: G.BranchTypes.Mana.TransferSpeedFactor, space };
  const world = {
    data,
    growth: G,
    network,
    field,
    soil,
    tree: () => tree,
    surfaceItems: [],
    worldTime: () => 0,
    message: () => {},
    wisp: () => {},
    surfaceCreatures: () => [],
    motesNear: () => 0,
    boostTarget: () => null,
    ground: flat,
  } as unknown as LimbWorld & BranchWorld;
  const lengthLeft = (l: Limb) => network.maxLength(l, 0) - l.length;
  return { resources, tree, field, network, ctx, world, lengthLeft };
}

/** Runs the auto-grow loop the way LimbControl does; returns the final tick kind / reason. */
function drive(auto: LimbAutoGrow, network: LimbNetwork, limb: Limb, ctx: GrowthContext, seconds = 120): { kind: string; reason?: string } {
  for (let t = 0; t < seconds; t += DT) {
    const r = auto.tick(DT);
    if (r.kind !== 'steer') return r;
    network.step(limb, r.steer, DT, ctx);
  }
  return { kind: 'timeout' };
}

/** The closest water pocket to a root's tip, with its distance. */
function nearestWater(field: UndergroundField, tip: THREE.Vector3) {
  return field.objects.filter((o) => o.kind === 'water' && !o.gone).sort((a, b) => field.surfaceDistance(a, tip) - field.surfaceDistance(b, tip))[0];
}

describe('tap targets', () => {
  it('a root gets Absorb / Connect for a water pocket; a branch gets nothing for it', () => {
    const { field, network, world } = setup();
    const root = network.ofKind('root')[0];
    const branch = network.ofKind('branch')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plans = tapPlans(root, target, world);
    expect(plans.map((p) => p.id)).toEqual(expect.arrayContaining(['absorb', 'connect']));
    expect(plans.every((p) => p.enabled)).toBe(true);
    expect(tapPlans(branch, target, world)).toEqual([]);
  });

  it('picks the buried object along the tap ray only when looking from underground', () => {
    const { field, world } = setup();
    const pocket = field.objects.find((o) => o.kind === 'water')!;
    const from = pocket.pos.clone().add(new THREE.Vector3(0, 0, pocket.radius * 1.2)); // close: nothing in between
    const ray = new THREE.Ray(from, pocket.pos.clone().sub(from).normalize());
    const hit = pickTapTarget(ray, true, world, A);
    expect(hit && hit.kind === 'buried' && hit.obj).toBe(pocket);
    expect(pickTapTarget(ray, false, world, A)).toBeNull();
  });
});

describe('auto-grow', () => {
  it('grows a root to a water pocket, arrives in reach and the absorb then works', () => {
    const { field, network, ctx, world, resources, lengthLeft } = setup();
    const root = network.ofKind('root')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plan = tapPlans(root, target, world).find((p) => p.id === 'absorb')!;
    const auto = new LimbAutoGrow(A);
    expect(auto.start(root, target, plan, lengthLeft(root))).toBe('');
    const energy = resources.get('NatureEnergy');
    expect(drive(auto, network, root, ctx).kind).toBe('arrived');
    expect(plan.distance(root.tip())).toBeLessThanOrEqual(plan.reach);
    expect(resources.get('NatureEnergy')).toBeLessThan(energy); // growing cost energy as normal
    const water = resources.get('Water');
    expect(runLimbAction(root, 'absorb', world).ok).toBe(true);
    expect(resources.get('Water')).toBeGreaterThan(water);
  });

  it('runs at once when already in reach, refuses beyond the limb max length', () => {
    const { field, network, world } = setup();
    const root = network.ofKind('root')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plan = tapPlans(root, target, world).find((p) => p.id === 'absorb')!;
    const auto = new LimbAutoGrow(A);
    const need = growNeeded(plan, root.tip(), A);
    expect(need).toBeGreaterThan(0);
    expect(auto.start(root, target, plan, need * 0.5)).toMatch(/^Too far: needs about/);
    expect(auto.active).toBe(false);
    root.tip().copy(pocket.pos).add(new THREE.Vector3(pocket.radius + 0.05, 0, 0));
    root.changed();
    expect(auto.start(root, target, plan, 99)).toBe('now');
    expect(auto.active).toBe(false);
  });

  it('stops with a warning when Nature Energy runs out', () => {
    const { field, network, ctx, world, resources, lengthLeft } = setup();
    const root = network.ofKind('root')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plan = tapPlans(root, target, world).find((p) => p.id === 'absorb')!;
    const auto = new LimbAutoGrow(A);
    expect(auto.start(root, target, plan, lengthLeft(root))).toBe('');
    resources.spend([{ Resource: 'NatureEnergy', Amount: resources.get('NatureEnergy') }]);
    const r = drive(auto, network, root, ctx);
    expect(r).toEqual({ kind: 'failed', reason: 'Out of Nature Energy - stopped' });
    expect(auto.active).toBe(false);
  });

  it('gives up when the tip stops getting closer, and when the target is gone', () => {
    const { field, network, world, lengthLeft } = setup();
    const root = network.ofKind('root')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plan = tapPlans(root, target, world).find((p) => p.id === 'absorb')!;
    const auto = new LimbAutoGrow(A);
    // Facing the target but not growing: stuck after StuckSeconds.
    const dir = pocket.pos.clone().sub(root.tip());
    [root.yaw, root.pitch] = headingFromDirection(dir);
    auto.start(root, target, plan, lengthLeft(root));
    let r = auto.tick(DT);
    let t = 0;
    for (; r.kind === 'steer' && t < A.TurnGraceSeconds + 1; t += DT) {
      network.step(root, NO_STEER, DT, setup().ctx); // never actually grows
      r = auto.tick(DT);
    }
    expect(r).toEqual({ kind: 'failed', reason: 'Cannot get any closer - stopped' });
    expect(t).toBeLessThan(A.StuckSeconds + 0.2);
    // Heading away and never turning: the turn grace runs out instead.
    [root.yaw, root.pitch] = headingFromDirection(dir.clone().negate());
    auto.start(root, target, plan, lengthLeft(root));
    r = auto.tick(DT);
    for (t = 0; r.kind === 'steer' && t < A.TurnGraceSeconds + 1; t += DT) r = auto.tick(DT);
    expect(r.kind).toBe('failed');
    expect(t).toBeGreaterThan(A.TurnGraceSeconds - 0.2);
    auto.start(root, target, plan, lengthLeft(root));
    pocket.gone = true;
    expect(auto.tick(DT)).toEqual({ kind: 'failed', reason: `The ${pocket.label.toLowerCase()} is gone` });
  });

  it('a target behind the tip: the U-turn moves away first but does not count as stuck', () => {
    const { field, network, ctx, world, lengthLeft } = setup();
    const root = network.ofKind('root')[0];
    const pocket = nearestWater(field, root.tip());
    const target: TapTarget = { kind: 'buried', obj: pocket };
    const plan = tapPlans(root, target, world).find((p) => p.id === 'absorb')!;
    [root.yaw, root.pitch] = headingFromDirection(pocket.pos.clone().sub(root.tip()).negate());
    root.pitch = Math.max(root.pitch, -20); // stay clear of the surface / depth limits while turning
    const auto = new LimbAutoGrow(A);
    expect(auto.start(root, target, plan, lengthLeft(root))).toBe('');
    expect(drive(auto, network, root, ctx).kind).toBe('arrived');
  });

  it('tuning validation rejects a bad arrive fraction', () => {
    const t = structuredClone(G);
    t.AutoGrow.ArriveFraction = 1.5;
    expect(() => validateGrowthTuning(t)).toThrow();
  });
});

describe('skills from the tip', () => {
  function skillSetup() {
    const rank = new TreeRank(RANK);
    const skills = new ActiveSkills(RANK, rank);
    const { tree } = setup();
    const e = new Evolution();
    e.restore(1000);
    rank.breakthrough(e);
    rank.choose('razor_leaves');
    rank.breakthrough(e);
    rank.choose('drowse_spores');
    skills.tick(0, 0);
    return { rank, skills, tree };
  }
  const creatureAt = (x: number, z: number) => ({ focusPoint: () => [x, 0.3, z], isCreatureForm: () => true, isAvailable: () => true }) as unknown as Interactable;
  const tipAt = (x: number, z: number) => ({ tip: () => new THREE.Vector3(x, 1, z) }) as unknown as Limb;

  it('Razor Leaves range counts from the tip; the plan needs growing only when out of range', () => {
    const { rank, skills, tree } = skillSetup();
    const range = skills.def('razor_leaves').RangeMetres;
    const it = creatureAt(range + 5, 0);
    expect(skills.blocked('razor_leaves', tree, it)).toMatch(/^Out of range/); // from the trunk
    expect(skills.blocked('razor_leaves', tree, it, [range + 4, 0])).toBe(''); // from a tip 1 m away
    expect(skills.blocked('razor_leaves', tree, it, [0, 0])).toMatch(/from the tip/);
    expect(skills.blocked('razor_leaves', tree, it, [0, 0], true)).toBe('');
    expect(skills.blocked('razor_leaves', tree, null, [0, 0])).toBe('Tap a creature first');
    const target: TapTarget = { kind: 'surface', it, pos: new THREE.Vector3(range + 5, 0, 0), creature: true };
    const plan = razorPlan(skills, tree, tipAt(0, 0), target)!;
    expect(plan.enabled).toBe(true);
    expect(plan.reach).toBe(range);
    expect(plan.distance(new THREE.Vector3(0, -2, 0))).toBeCloseTo(range + 5); // horizontal only
    expect(controlSkillPlans(rank, skills, tree, tipAt(0, 0), target).map((p) => p.id)).toEqual(['skill:razor_leaves']);
    const prop: TapTarget = { ...target, creature: false };
    expect(controlSkillPlans(rank, skills, tree, tipAt(0, 0), prop)).toEqual([]);
  });

  it('Drowse Spores centre on the origin they were fired from', () => {
    const { skills, tree } = skillSetup();
    const d = skills.def('drowse_spores');
    expect(skills.use('drowse_spores', tree, null, [20, 20]).ok).toBe(true);
    expect(skills.speedFactor(20.5, 20)).toBe(d.SlowFactor);
    expect(skills.speedFactor(0, 0)).toBe(1);
  });
});
