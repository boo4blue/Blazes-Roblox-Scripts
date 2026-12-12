// Roots that break out of the soil and dig back in, with a dirt mound per ground crossing (user 2026-12-06).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { TreeResources } from '../../src/game/treeResources';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { findRootCrossings } from '../../src/game/growth/rootCrossings';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { DirtMounds } from '../../src/world/growth/dirtMounds';

const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure((tuningJson as unknown as Tuning).Resources);
  const origin = new THREE.Vector3();
  const field = new UndergroundField(G.Underground, origin, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace(G.Roots.SurfaceMaxHeight);
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rootSpace : branchSpace);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 0, boostFactor: 1, space };
  return { network, ctx, resources };
}

const grow = (n: LimbNetwork, ctx: GrowthContext, res: TreeResources, vertical: number, seconds: number) => {
  const root = n.ofKind('root')[0];
  for (let t = 0; t < seconds; t += 0.05) {
    res.add('NatureEnergy', 5);
    n.step(root, { forward: 1, turn: 0, vertical }, 0.05, ctx);
  }
  return root;
};

describe('roots above the ground', () => {
  it('a root steered up breaks out of the soil, up to SurfaceMaxHeight', () => {
    const { network, ctx, resources } = setup();
    const root = grow(network, ctx, resources, 1, 20);
    expect(root.tip().y).toBeGreaterThan(0.2);
    for (const p of root.points) expect(p.y).toBeLessThanOrEqual(G.Roots.SurfaceMaxHeight + 1e-6);
    const c = findRootCrossings(network.limbs, flat, network.origin, network.trunkRadius + 0.35);
    expect(c.length).toBe(1);
    expect(c[0].out).toBe(true);
    expect(c[0].point.y).toBe(0);
    expect(c[0].radius).toBeGreaterThan(0);
  });

  it('going back in makes a second crossing; pulling back removes them one by one', () => {
    const { network, ctx, resources } = setup();
    grow(network, ctx, resources, 1, 12);
    const root = grow(network, ctx, resources, -1, 12);
    const cross = () => findRootCrossings(network.limbs, flat, network.origin, network.trunkRadius + 0.35);
    expect(root.tip().y).toBeLessThan(0);
    expect(cross().map((c) => c.out)).toEqual([true, false]);
    // Pull back until the tip is above ground again: the "back in" mound is gone.
    while (root.tip().y < 0 && root.length > root.t.MinLength + 0.01) network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.05, ctx);
    expect(cross().length).toBe(1);
    while (root.tip().y >= 0 && root.length > root.t.MinLength + 0.01) network.step(root, { forward: -1, turn: 0, vertical: 0 }, 0.05, ctx);
    expect(cross().length).toBe(0);
  });

  it('the starting roots (at the trunk flare) make no mounds; mound size follows root thickness', () => {
    const { network } = setup();
    expect(findRootCrossings(network.limbs, flat, network.origin, network.trunkRadius + 0.35)).toEqual([]);
    expect(DirtMounds.size(0.04).width).toBeGreaterThan(DirtMounds.size(0.03).width);
    expect(DirtMounds.size(0.0001).width).toBeGreaterThan(0); // minimum size
  });
});
