// Spirit tap-to-act: the trip (arrive and act, wait for a cooldown, hold, chain, give up, cancel) and
// gathering for the tree (her hands, the tree's room, carry back, deposit).
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { SPIRIT } from '../../src/data/spiritTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import { SpiritAutoMove, type AutoJob } from '../../src/game/spiritAutoMove';
import { SpiritCarry, collectInto, collectOptions } from '../../src/game/spiritCarry';

const data = new DataStore(tuningJson as unknown as Tuning);
const T = SPIRIT.Tap;

/** Walks `me` along the trip at speed m/s for `seconds`, 0.1 s steps. */
function walk(a: SpiritAutoMove, me: { x: number; z: number }, speed: number, seconds: number): void {
  for (let t = 0; t < seconds; t += 0.1) {
    const d = a.tick(0.1, me);
    me.x += d.x * speed * 0.1;
    me.z += d.z * speed * 0.1;
  }
}

describe('spirit trip', () => {
  it('walks to the target, acts once in reach, then chains the follow-up', () => {
    const a = new SpiritAutoMove(T);
    const msgs: string[] = [];
    a.onMessage = (m) => msgs.push(m);
    let ran = 0;
    let back = 0;
    const second: AutoJob = { verb: 'Bring it to the tree', label: 'the trunk', where: () => ({ x: 0, z: 0, r: 0 }), reach: T.DepositReach, run: () => (back++, 'delivered') };
    a.start({ verb: 'Harvest', label: 'the Sunpetal', where: () => ({ x: 10, z: 0, r: 0 }), reach: 2, run: () => (ran++, 'took 5'), then: () => second });
    const me = { x: 0, z: 0 };
    for (let i = 0; i < 100 && !ran; i++) walk(a, me, 3, 0.1);
    expect(ran).toBe(1);
    expect(me.x).toBeGreaterThan(10 - 2);
    expect(me.x).toBeLessThan(10 - a.arriveAt(2) + 0.5);
    walk(a, me, 3, 6);
    expect(back).toBe(1);
    expect(a.active).toBe(false);
    expect(msgs).toEqual(['took 5', 'delivered']);
  });

  it('measures reach from the edge (ponds) and waits for a cooldown', () => {
    const a = new SpiritAutoMove(T);
    let cd = 1;
    let ran = 0;
    a.start({ verb: 'Attack', label: 'the Hare', where: () => ({ x: 5, z: 0, r: 3 }), reach: 1, wait: () => cd, run: () => (ran++, '') });
    const me = { x: 0, z: 0 };
    expect(a.tick(0.1, me).x).toBeCloseTo(1, 6); // 2 m from the edge: walks on
    walk(a, me, 2, 1);
    expect(a.state).toBe('wait');
    expect(a.text()).toMatch(/waiting/);
    cd = 0;
    a.tick(0.1, me);
    expect(ran).toBe(1);
  });

  it('holds after acting until hold() says stop', () => {
    const a = new SpiritAutoMove(T);
    let sips = 0;
    a.start({ verb: 'Drink', label: 'the pond', where: () => ({ x: 0, z: 0, r: 0 }), reach: 1, run: () => '', hold: () => ++sips < 3 });
    const me = { x: 0, z: 0 };
    for (let i = 0; i < 5; i++) a.tick(0.1, me);
    expect(sips).toBe(3);
    expect(a.active).toBe(false);
  });

  it('gives up when the target is gone or she makes no progress, and cancels on request', () => {
    const msgs: string[] = [];
    const a = new SpiritAutoMove(T);
    a.onMessage = (m) => msgs.push(m);
    let here = true;
    a.start({ verb: 'Attack', label: 'the Hare', where: () => (here ? { x: 10, z: 0, r: 0 } : null), reach: 1, run: () => '' });
    a.tick(0.1, { x: 0, z: 0 });
    here = false;
    a.tick(0.1, { x: 0, z: 0 });
    expect(a.active).toBe(false);
    expect(msgs.pop()).toMatch(/gone/);
    a.start({ verb: 'Attack', label: 'the Hare', where: () => ({ x: 10, z: 0, r: 0 }), reach: 1, run: () => '' });
    for (let t = 0; t <= T.StuckSeconds + 0.5; t += 0.1) a.tick(0.1, { x: 0, z: 0 }); // she never moves
    expect(a.active).toBe(false);
    expect(msgs.pop()).toMatch(/cannot get closer/);
    a.start({ verb: 'Attack', label: 'the Hare', where: () => ({ x: 10, z: 0, r: 0 }), reach: 1, run: () => '' });
    a.cancel('Stopped');
    expect(a.active).toBe(false);
    expect(msgs.pop()).toBe('Stopped');
  });
});

function setup(defId: string) {
  const clock = new GameClock(0.25);
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const progress = new TreeProgress();
  const tree: TreeContext = { resources, progress, evolution: new Evolution(), upgrades: new TreeUpgrades(data.tuning.Upgrades), trunk: [0, 0, 0] };
  const obj = new Interactable(0, defId, data, clock, () => [40, 0.3, 0], 0.5, () => [40, 0, 0], 0.3, () => 0);
  return { resources, tree, obj };
}

describe('spirit gathering', () => {
  it('offers the tree Collect actions far from the trunk and carries them, not straight into the stock', () => {
    const { resources, tree, obj } = setup('plant_sunpetal');
    const carry = new SpiritCarry(SPIRIT.Storage.Caps);
    const opts = collectOptions(data, obj, tree, carry);
    const absorb = opts.find((o) => o.action.Id === 'absorb')!;
    expect(absorb.block).toBe(''); // 40 m from the trunk: no root reach needed
    const before = resources.get('NatureEnergy');
    const msg = collectInto(data, absorb.action, obj, tree, carry);
    expect(msg).toMatch(/carries/);
    expect(carry.amount('NatureEnergy')).toBeCloseTo(14 * 0.35, 4);
    expect(resources.get('NatureEnergy')).toBeCloseTo(before, 6);
    const got = carry.deposit(tree);
    expect(got[0].Amount).toBeCloseTo(14 * 0.35, 4);
    expect(resources.get('NatureEnergy')).toBeCloseTo(before + 14 * 0.35, 4);
    expect(carry.total).toBe(0);
  });

  it('each resource has its own cap; a full one blocks more of it but not the others', () => {
    const { tree, obj } = setup('plant_sunpetal');
    const carry = new SpiritCarry({ NatureEnergy: 2, Mana: 30, Water: 30, Nutrients: 30 });
    carry.add('Water', 25);
    expect(carry.room('Water')).toBe(5);
    const absorb = collectOptions(data, obj, tree, carry).find((o) => o.action.Id === 'absorb')!;
    collectInto(data, absorb.action, obj, tree, carry);
    expect(carry.amount('NatureEnergy')).toBeCloseTo(2, 6);
    expect(carry.amount('Water')).toBe(25);
    expect(collectOptions(data, obj, tree, carry).find((o) => o.action.Id === 'absorb')!.block).toMatch(/Nature Energy storage is full/);
    expect(collectInto(data, absorb.action, obj, tree, carry)).toMatch(/storage is full/);
  });

  it('keeps what the tree has no room for', () => {
    const { resources, tree } = setup('plant_sunpetal');
    const carry = new SpiritCarry(1000);
    carry.add('NatureEnergy', 5);
    resources.add('NatureEnergy', resources.room('NatureEnergy') - 2);
    carry.deposit(tree);
    expect(carry.amount('NatureEnergy')).toBeCloseTo(3, 6);
  });
});
