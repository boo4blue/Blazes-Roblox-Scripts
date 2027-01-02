// Fruit off the branch: the stock, falling / rotting ground fruit, planting Spirit Blooms, creatures
// eating fruit by reach (hares low, glowmoths anywhere), giving fruit, the fruit card (Eat / Take /
// Drop, Take / Plant) and roots drinking a bloom.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { ESSENCE } from '../../src/data/essenceTypes';
import { GROWTH } from '../../src/data/growthTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { TreeResources } from '../../src/game/treeResources';
import { LifeEssence } from '../../src/game/lifeEssence';
import { CreatureBonds } from '../../src/game/creatureBond';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { FruitStore } from '../../src/game/fruit/fruitStore';
import { FruitFeeding } from '../../src/game/fruit/fruitFeeding';
import { FruitActions } from '../../src/game/fruit/fruitActions';
import { rebornSave } from '../../src/game/rebirth';
import { RANK } from '../../src/data/rankTypes';
import type { GameSave } from '../../src/game/save';

const data = new DataStore(tuningJson as unknown as Tuning);
const E = ESSENCE;
const F = E.Fruit;
const DAY = data.tuning.DayNight.DaySeconds + data.tuning.DayNight.NightSeconds;
const flat = () => 0;
const R = { normal: 0.07, spirit: 0.11 };

function creature(id: 'animal_hare' | 'animal_glowmoth', index = 0) {
  return new Interactable(index, id, data, new GameClock(0.25), () => [3, 0.3, 0], 0.5, () => [3, 0, 0], 0.3, () => 0);
}

function setup(reach = true) {
  const messages: string[] = [];
  const res = new TreeResources();
  res.configure(data.tuning.Resources);
  const origin = new THREE.Vector3();
  const field = new UndergroundField(GROWTH.Underground, origin, flat);
  const network = new LimbNetwork(GROWTH, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, GROWTH.Branches.MinGroundClearance, GROWTH.Branches.MaxHeight, () => []);
  network.createStarting((k) => (k === 'root' ? rootSpace : branchSpace));
  const store = new FruitStore(E, R, { ground: flat, daySeconds: () => DAY, message: (m) => messages.push(m) });
  const bonds = new CreatureBonds(E);
  const befriended: Interactable[] = [];
  const feeding = new FruitFeeding(E, store, {
    bonds,
    limbs: () => network.limbs,
    ground: flat,
    message: (m) => messages.push(m),
    befriended: (it) => befriended.push(it),
    branchLure: { normal: GROWTH.BranchTypes.Fruit.LureRadius, spirit: E.SpiritFruit.LureRadius },
  });
  const essence = new LifeEssence(E, () => 0);
  let saves = 0;
  let spiritEaten = 0;
  const actions = new FruitActions(E, GROWTH, {
    store,
    essence,
    resources: res,
    limbs: () => network.limbs,
    ground: flat,
    inRootReach: () => reach,
    wisp: () => {},
    eatSpirit: () => {
      spiritEaten++;
      return 'spirit gift';
    },
    changed: () => saves++,
  });
  const branch = network.ofKind('branch')[0];
  const root = network.ofKind('root')[0];
  return { messages, res, network, store, bonds, feeding, essence, actions, branch, root, befriended, saves: () => saves, spiritEaten: () => spiritEaten };
}

describe('fruit store', () => {
  it('dropped fruit falls, lands resting on the ground, and a normal one rots after RotDays', () => {
    const { store, messages } = setup();
    const g = store.drop(1, 2, 0, false);
    const s = store.drop(2, 2, 0, true);
    for (let i = 0; i < 200 && !g.landed; i++) store.tick(0.02);
    expect(g.landed).toBe(true);
    expect(g.y).toBeCloseTo(R.normal, 6);
    store.tick(0.1);
    expect(s.landed).toBe(true);
    expect(s.y).toBeCloseTo(R.spirit, 6);
    store.tick(F.RotDays * DAY);
    expect(store.ground).toEqual([s]); // the spirit fruit never rots
    expect(messages.some((m) => m.includes('rotted'))).toBe(true);
  });

  it('a landed spirit fruit plants into a bloom that opens after BloomGrowDays and fills to its capacity', () => {
    const { store, messages } = setup();
    const n = store.drop(0, 0.05, 0, false);
    const g = store.drop(1, 1, 1, true);
    expect(store.plantBlock(g)).toMatch(/land/);
    store.tick(1);
    expect(store.plantBlock(n)).toMatch(/spirit/);
    const b = store.plant(g)!;
    expect(b).not.toBeNull();
    expect(store.ground).toEqual([n]);
    store.tick(F.BloomGrowDays * DAY * 0.5);
    expect(store.isGrown(b)).toBe(false);
    expect(store.daysLeft(b)).toBeCloseTo(F.BloomGrowDays * 0.5, 6);
    expect(b.essence).toBe(0);
    store.tick(F.BloomGrowDays * DAY * 0.5);
    expect(store.isGrown(b)).toBe(true);
    expect(messages.some((m) => m.includes('Spirit Bloom opens'))).toBe(true);
    store.tick(DAY);
    expect(b.essence).toBeCloseTo(F.BloomEssencePerDay, 6);
    store.tick(DAY * 100);
    expect(b.essence).toBe(F.BloomCapacity);
  });

  it('stock, ground fruit and blooms survive a save; bad values are cleaned', () => {
    const { store } = setup();
    store.add(false, 3);
    store.add(true, 1);
    store.drop(1, 0.5, 2, false);
    store.tick(1);
    const g = store.drop(4, 0.5, 4, true);
    store.tick(1);
    store.plant(g);
    const save = JSON.parse(JSON.stringify(store.toSave()));
    const { store: b } = setup();
    b.restore(save);
    expect(b.stock).toEqual({ normal: 3, spirit: 1 });
    expect(b.ground.length).toBe(1);
    expect(b.ground[0].landed).toBe(true);
    expect(b.blooms.length).toBe(1);
    b.restore({ stock: { normal: -4, spirit: NaN }, ground: [null as never], blooms: [{ x: 0, z: 0, growth: -1, essence: 999 }] });
    expect(b.stock).toEqual({ normal: 0, spirit: 0 });
    expect(b.ground).toEqual([]);
    expect(b.blooms[0].growth).toBe(0);
    expect(b.blooms[0].essence).toBe(F.BloomCapacity);
  });

  it('rebirth keeps ground fruit and blooms but empties the stock', () => {
    const { store } = setup();
    store.add(false, 2);
    store.drop(1, 0.5, 1, false);
    const s = { version: 1, layout: 'x', savedAt: 0, resources: {}, abilities: [], objects: {}, creatures: {}, camera: { yaw: 0, pitch: 0, mode: 'eye' }, fruit: store.toSave() } as unknown as GameSave;
    const next = rebornSave(RANK, s, { kind: 'legacy' });
    expect(next.fruit!.stock).toEqual({ normal: 0, spirit: 0 });
    expect(next.fruit!.ground.length).toBe(1);
  });
});

describe('creatures eating fruit', () => {
  it('a hare reaches fruit only up to HareReachHeight; a glowmoth reaches any height', () => {
    const { feeding, branch } = setup();
    branch.type = 'fruit';
    branch.fruit = 1;
    const tip = branch.tip();
    tip.y = F.HareReachHeight + 1;
    branch.changed();
    const hare = creature('animal_hare');
    const moth = creature('animal_glowmoth', 1);
    expect(feeding.target(hare, tip.x + 1, tip.z)).toBeNull();
    expect(feeding.target(moth, tip.x + 1, tip.z)).toEqual({ kind: 'branch', limb: branch });
    tip.y = F.HareReachHeight - 0.05;
    branch.changed();
    expect(feeding.target(hare, tip.x + 1, tip.z)).toEqual({ kind: 'branch', limb: branch });
  });

  it('wild creatures are lured to landed ground fruit within GroundLureRadius; eating heals and builds trust to friendly', () => {
    const { feeding, store, bonds, befriended, messages } = setup();
    const hare = creature('animal_hare');
    const far = store.drop(F.GroundLureRadius + 5, 0.5, 0, false);
    store.tick(1);
    expect(feeding.target(hare, 0, 0)).toBeNull();
    for (let i = 0; i < E.Bond.TrustToBefriend / F.NormalTrust; i++) {
      const g = store.drop(1, 0.5, 0, false);
      expect(feeding.target(hare, 0, 0)).toBeNull(); // still falling
      store.tick(1);
      const task = feeding.task(hare, 0, 0)!;
      expect(task.x).toBe(1);
      task.act(0.1, 1, 0);
      expect(store.ground.includes(g)).toBe(false);
    }
    expect(bonds.isFriendly(hare)).toBe(true);
    expect(befriended).toEqual([hare]);
    expect(messages.some((m) => m.includes('Friendly'))).toBe(true);
    // Friendly: no longer comes for fruit.
    store.drop(1, 0.5, 0, false);
    store.tick(1);
    expect(feeding.target(hare, 0, 0)).toBeNull();
    expect(store.ground.includes(far)).toBe(true);
  });

  it('giving fruit uses the stock; a spirit fruit also gives levels', () => {
    const { feeding, store, bonds } = setup();
    const hare = creature('animal_hare');
    expect(feeding.give(hare, false)).toMatch(/No fruit/);
    store.add(false, 1);
    store.add(true, 1);
    expect(feeding.give(hare, false)).toBe('');
    expect(store.stock.normal).toBe(0);
    expect(bonds.get(hare).trust).toBe(F.NormalTrust);
    const lv = hare.getLevel();
    expect(feeding.give(hare, true)).toBe('');
    expect(store.stock.spirit).toBe(0);
    expect(hare.getLevel()).toBe(lv + E.SpiritFruit.StealLevels);
    expect(bonds.get(hare).trust).toBe(Math.min(F.NormalTrust + F.SpiritTrust, E.Bond.TrustToBefriend));
  });
});

describe('fruit card and limb actions', () => {
  it('ripe branch fruit: Eat gives resources, Take stores it, Drop makes it fall', () => {
    const { actions, branch, res, store } = setup();
    branch.type = 'fruit';
    const target = { kind: 'branch' as const, limb: branch };
    branch.fruit = 0.5;
    expect(actions.alive(target)).toBe(false);
    branch.fruit = 1;
    expect(actions.card(target).actions.map((a) => a.id)).toEqual(['eat', 'take', 'drop']);
    const n = res.get('Nutrients');
    expect(actions.run(target, 'eat').ok).toBe(true);
    expect(res.get('Nutrients')).toBeGreaterThan(n);
    expect(branch.fruit).toBe(0);
    branch.fruit = 1;
    actions.run(target, 'take');
    expect(store.stock.normal).toBe(1);
    branch.fruit = 1;
    actions.run(target, 'drop');
    expect(store.ground.length).toBe(1);
    expect(store.ground[0].y).toBeCloseTo(branch.tip().y - R.normal * 1.6, 6);
    expect(actions.run(target, 'eat').ok).toBe(false); // gone
  });

  it('eating a branch spirit fruit gives the gift; ground fruit Take / Plant need root reach', () => {
    const s = setup();
    s.branch.type = 'spirit';
    s.branch.fruit = 1;
    expect(s.actions.run({ kind: 'branch', limb: s.branch }, 'eat').message).toBe('spirit gift');
    expect(s.spiritEaten()).toBe(1);
    const far = setup(false);
    const g = far.store.drop(1, 0.5, 1, true);
    far.store.tick(1);
    const card = far.actions.card({ kind: 'ground', fruit: g });
    expect(card.actions.every((a) => !a.enabled && a.detail === 'Out of root reach')).toBe(true);
    const near = setup(true);
    const h = near.store.drop(1, 0.5, 1, true);
    near.store.tick(1);
    expect(near.actions.run({ kind: 'ground', fruit: h }, 'plant').ok).toBe(true);
    expect(near.store.blooms.length).toBe(1);
  });

  it('a branch drops stocked fruit at its tip', () => {
    const { actions, branch, store } = setup();
    expect(actions.actions(branch)).toEqual([]);
    store.add(true, 1);
    expect(actions.actions(branch).map((a) => a.id)).toEqual(['drop_spirit']);
    expect(actions.runLimb(branch, 'drop_spirit').ok).toBe(true);
    expect(store.stock.spirit).toBe(0);
    expect(store.ground[0].spirit).toBe(true);
    expect(store.ground[0].x).toBeCloseTo(branch.tip().x, 6);
  });

  it('a root at a grown bloom absorbs what fits, or connects and drinks steadily', () => {
    const { actions, root, store, essence } = setup();
    const tip = root.tip();
    const g = store.drop(tip.x, 0.5, tip.z, true);
    store.tick(1);
    const b = store.plant(g)!;
    expect(actions.actions(root)).toEqual([]); // still growing
    store.tick(F.BloomGrowDays * DAY + DAY * 100);
    tip.y = -0.3;
    root.changed();
    expect(actions.bloomAt(root)).toBe(b);
    essence.amount = essence.capacity - 1;
    expect(actions.runLimb(root, 'absorb_bloom').ok).toBe(true);
    expect(essence.amount).toBeCloseTo(essence.capacity, 6);
    expect(b.essence).toBeCloseTo(F.BloomCapacity - 1, 6);
    essence.amount = 0;
    actions.runLimb(root, 'connect_bloom');
    expect(actions.linkedBloom(root)).toBe(b);
    expect(actions.actions(root).map((a) => a.id)).toEqual(['disconnect_bloom']);
    actions.tick(10);
    expect(essence.amount).toBeCloseTo(F.BloomConnectPerSecond * 10, 6);
    actions.runLimb(root, 'disconnect_bloom');
    actions.tick(10);
    expect(essence.amount).toBeCloseTo(F.BloomConnectPerSecond * 10, 6);
  });
});
