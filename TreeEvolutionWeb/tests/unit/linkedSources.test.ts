// Underground sources under ponds, map trees and plants (user 2026-12-06).
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { ESSENCE } from '../../src/data/essenceTypes';
import { TreeResources } from '../../src/game/treeResources';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { placeLinkedSources } from '../../src/game/growth/linkedSourcePlacement';
import { linkedSourceViews, linkedWorld, sourceRates, tickLinkedSources } from '../../src/game/growth/linkedSources';
import { EssencePonds } from '../../src/game/essencePond';
import { LifeEssence } from '../../src/game/lifeEssence';
import type { LimbWorld, SurfaceItem } from '../../src/game/growth/limbActions';

const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure((tuningJson as unknown as Tuning).Resources);
  const origin = new THREE.Vector3();
  const field = new UndergroundField(G.Underground, origin, flat);
  const network = new LimbNetwork(G, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  network.createStarting((k) => (k === 'root' ? rootSpace : branchSpace));
  const fern = { index: 7, id: 'plant_dewfern', definition: { Category: 'Plant', DisplayName: 'Dewfern', Actions: ['absorb'] }, isAvailable: () => true } as unknown as SurfaceItem['interactable'];
  const rock = { index: 8, id: 'rock_mossy', definition: { Category: 'Rock', DisplayName: 'Rock' } } as unknown as SurfaceItem['interactable'];
  const items: SurfaceItem[] = [
    { interactable: fern, root: new THREE.Object3D(), home: new THREE.Vector3(5, 0, 0) },
    { interactable: rock, root: new THREE.Object3D(), home: new THREE.Vector3(6, 0, 0) },
  ];
  placeLinkedSources(field, G.LinkedSources, flat, [{ x: 0, z: 8, radius: 3, name: 'Still Pond' }], items, [
    { x: 30, z: 0, height: 9, kind: 1 },
    { x: -30, z: 0, height: 6, kind: 2 },
  ]);
  const messages: string[] = [];
  const world = { growth: G, field, network, surfaceItems: items, tree: () => ({ resources }), message: (t: string) => messages.push(t) } as unknown as LimbWorld;
  const ponds = new EssencePonds(ESSENCE, [{ x: 0, z: 8, radius: 3 }]);
  const essence = new LifeEssence(ESSENCE);
  linkedWorld.ponds = ponds;
  linkedWorld.essence = essence;
  return { field, network, world, resources, ponds, essence, messages };
}

describe('linked underground sources', () => {
  it('puts an aquifer under the pond floor, roots under each tree and under plants only', () => {
    const { field } = setup();
    const linked = field.objects.slice(field.baseCount);
    expect(linked.map((o) => o.kind)).toEqual(['aquifer', 'plantroots', 'treeroots', 'treeroots']);
    const aq = linked[0];
    expect(aq.pos.y).toBeLessThan(-G.LinkedSources.AquiferDepth);
    expect(aq.label).toBe('still pond aquifer');
    expect(linked[3].label).toBe('dead tree roots');
    // Nothing linked is saved.
    expect(Object.keys(field.toSave().amounts).every((id) => Number(id) < field.baseCount)).toBe(true);
    // Roots may now grow out to the map's trees.
    const far = field.rootSpace().clamp(new THREE.Vector3(30, -1, 0));
    expect(far.normal).toBeNull();
  });

  it('a tree shares an unlimited mix through Connect; a dead tree gives Nutrients only', () => {
    const { field, network, world, resources } = setup();
    const root = network.ofKind('root')[0];
    const tree = field.objects.find((o) => o.kind === 'treeroots')!;
    const dead = field.objects.filter((o) => o.kind === 'treeroots')[1];
    expect(sourceRates(world, tree, root).map((r) => r.id)).toEqual(['Water', 'Nutrients', 'NatureEnergy']);
    expect(sourceRates(world, dead, root).map((r) => r.id)).toEqual(['Nutrients']);
    const before = resources.get('Water');
    root.connection = tree.id;
    for (let i = 0; i < 100; i++) tickLinkedSources(world, 0.1);
    expect(resources.get('Water') - before).toBeCloseTo(G.LinkedSources.TreeWaterPerSecond * 10, 1);
    expect(root.connection).toBe(tree.id); // never runs dry
  });

  it('the aquifer of an essence pond gives 1 Life Essence a minute from the pond, no water', () => {
    const { field, network, world, resources, ponds, essence } = setup();
    const root = network.ofKind('root')[0];
    const aq = field.objects.find((o) => o.kind === 'aquifer')!;
    // Plain pond: unlimited water.
    expect(sourceRates(world, aq, root).map((r) => r.id)).toEqual(['Water']);
    ponds.ponds[0].essence = 3;
    expect(sourceRates(world, aq, root)).toEqual([]);
    const ess0 = essence.amount;
    const water0 = resources.get('Water');
    root.connection = aq.id;
    for (let i = 0; i < 1250; i++) tickLinkedSources(world, 0.1); // 125 s
    expect(essence.amount - ess0).toBe(2);
    expect(ponds.ponds[0].essence).toBe(1);
    expect(resources.get('Water')).toBe(water0);
  });

  it('shows Absorb / Connect when the tip is at the aquifer', () => {
    const { field, network, world } = setup();
    const root = network.ofKind('root')[0];
    const aq = field.objects.find((o) => o.kind === 'aquifer')!;
    root.points[root.points.length - 1].copy(aq.pos).add(new THREE.Vector3(0.5, 0.3, 0));
    const ids = linkedSourceViews(root, world).map((v) => v.id);
    expect(ids).toEqual(['source_absorb', 'source_connect']);
  });
});
