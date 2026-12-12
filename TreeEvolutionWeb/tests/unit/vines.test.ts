// Creeping Vines (user 2026-12-06): a third limb kind from the trunk base that creeps along the ground.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { UPGRADES } from '../../src/data/upgradeTypes';
import { TreeResources } from '../../src/game/treeResources';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { limbMods } from '../../src/game/growth/limbUpgrades';
import { maxLength } from '../../src/game/growth/growthCosts';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { TreeUpgrades } from '../../src/game/upgrades';

const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure((tuningJson as unknown as Tuning).Resources);
  resources.add('NatureEnergy', 1000);
  const origin = new THREE.Vector3();
  const field = new UndergroundField(G.Underground, origin, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const vineSpace = createSurfaceSpace(flat, G.Vines.MinGroundClearance, G.Vines.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : k === 'vine' ? vineSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: 1, space };
  return { network, ctx, resources };
}

describe('vines', () => {
  it('starts with none; Creeping Vines levels give the vine count', () => {
    const { network } = setup();
    expect(network.vineCount()).toBe(0);
    const u = new TreeUpgrades(UPGRADES);
    u.restore({ creeping_vines: 3, long_vines: 2 });
    const m = limbMods((e) => u.bonus(e));
    expect(m.vineCount).toBe(3);
    expect(u.bonus('VineReach')).toBeCloseTo(0.4);
  });

  it('a new vine sprouts at the trunk base, low over the ground, and vines spread apart', () => {
    const { network, ctx } = setup();
    const a = network.addVine(ctx.space('vine'));
    const b = network.addVine(ctx.space('vine'));
    expect(a.kind).toBe('vine');
    expect(a.name).toBe('Vine 1');
    expect(b.name).toBe('Vine 2');
    expect(network.vineCount()).toBe(2);
    expect(a.base().y).toBeCloseTo(G.Vines.BaseHeight, 5);
    expect(a.length).toBeGreaterThan(0.3);
    const da = a.tip().clone().setY(0).normalize();
    const db = b.tip().clone().setY(0).normalize();
    expect(da.dot(db)).toBeLessThan(0.5); // golden-angle spread
    expect(network.maxTips('vine')).toBe(G.Vines.MaxTips * 2);
  });

  it('grows along the ground (never above MaxHeight, never below the clearance) and Long Vines raises its length', () => {
    const { network, ctx } = setup();
    const v = network.addVine(ctx.space('vine'));
    for (let i = 0; i < 400; i++) network.step(v, { forward: 1, turn: 0, vertical: 0 }, 0.05, ctx);
    expect(v.length).toBeCloseTo(G.Vines.MaxLength, 1);
    for (const p of v.points) {
      expect(p.y).toBeGreaterThanOrEqual(G.Vines.MinGroundClearance - 1e-3);
      expect(p.y).toBeLessThan(0.5); // headed down: it creeps instead of climbing
    }
    expect(maxLength(v, 0, 0, 0.4)).toBeCloseTo(G.Vines.MaxLength * 1.4);
    expect(maxLength(v, 0.9, 0.9, 0)).toBeCloseTo(G.Vines.MaxLength); // root / branch bonuses do not apply
  });

  it('saves and restores vines', () => {
    const { network, ctx } = setup();
    network.addVine(ctx.space('vine'));
    const save = network.toSave();
    const { network: other } = setup();
    expect(other.restore(save)).toBe(true);
    expect(other.vineCount()).toBe(1);
    expect(other.ofKind('vine')[0].t).toBe(G.Vines);
  });
});

describe('growth speed upgrades', () => {
  it('Fast Roots / Fast Boughs / Fast Vines speed up only their own kind', () => {
    const { network, ctx } = setup();
    network.addVine(ctx.space('vine'));
    const u = new TreeUpgrades(UPGRADES);
    u.restore({ fast_roots: 2, fast_boughs: 1, fast_vines: 3 });
    network.mods = limbMods((e) => u.bonus(e));
    network.applyMods();
    expect(network.ofKind('root')[0].growFactor).toBeCloseTo(1.3);
    expect(network.ofKind('branch')[0].growFactor).toBeCloseTo(1.15);
    expect(network.ofKind('vine')[0].growFactor).toBeCloseTo(1.45);
  });
});
