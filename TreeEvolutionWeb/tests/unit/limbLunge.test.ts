// Action motion (user 2026-12-06): the tip shoots at the thing, then the action runs.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { TreeResources } from '../../src/game/treeResources';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { isLungeAction, LimbLunge, lungeTarget } from '../../src/game/growth/limbLunge';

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
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: 1, space };
  return { network, ctx };
}

describe('limb lunge', () => {
  it('only actions on a real thing move the tip', () => {
    expect(isLungeAction('impale')).toBe(true);
    expect(isLungeAction('surface_wrap')).toBe(true);
    expect(isLungeAction('source_connect')).toBe(true);
    expect(isLungeAction('sense')).toBe(false);
    expect(isLungeAction('disconnect')).toBe(false);
  });

  it('shoots the tip to the target fast, keeps the length, then runs the action once', () => {
    const { network, ctx } = setup();
    const root = network.ofKind('root')[0];
    const tip = root.tip();
    const dir = tip.clone().sub(root.base()).normalize();
    const point = tip.clone().addScaledVector(dir, 0.4).add(new THREE.Vector3(0, -0.1, 0));
    const len0 = root.length;
    const lunge = new LimbLunge(G.Lunge);
    let runs = 0;
    lunge.start(root, { point, stopAt: 0.03 }, () => runs++);
    expect(runs).toBe(0);
    let frames = 0;
    while (lunge.active && frames < 100) {
      lunge.step(1 / 60, network, ctx);
      frames++;
    }
    expect(runs).toBe(1);
    expect(frames).toBeLessThan(40); // well under a second
    expect(root.tip().distanceTo(point)).toBeLessThan(0.06);
    expect(root.length).toBeGreaterThan(len0 + 0.3); // the limb really grew there
  });

  it('runs at once when already there or when there is no target', () => {
    const { network } = setup();
    const root = network.ofKind('root')[0];
    const lunge = new LimbLunge(G.Lunge);
    let runs = 0;
    lunge.start(root, null, () => runs++);
    lunge.start(root, { point: root.tip(), stopAt: 0.05 }, () => runs++);
    expect(runs).toBe(2);
    expect(lunge.active).toBe(false);
  });

  it('a limb holding something does not move', () => {
    const { network } = setup();
    const root = network.ofKind('root')[0];
    root.surfaceWrap = 3;
    expect(lungeTarget(root, 'wrap', {} as never, G.Lunge)).toBeNull();
    root.surfaceWrap = null;
    root.wrapping = 2;
    expect(lungeTarget(root, 'surface_impale', {} as never, G.Lunge)).toBeNull();
  });
});
