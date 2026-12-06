// The monster management screen's game side: the new orders (follow spirit / follow me / guard spirit /
// guard tree / attack what I attack), Auto Fight, PlayerFocus and the roster list.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST } from '../../src/data/beastTypes';
import { ESSENCE } from '../../src/data/essenceTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { Evolution } from '../../src/game/evolution';
import { TreeResources } from '../../src/game/treeResources';
import { TreeProgress } from '../../src/game/progress';
import { TreeUpgrades } from '../../src/game/upgrades';
import { CreatureBonds } from '../../src/game/creatureBond';
import { MonsterOrders, type OrderHost } from '../../src/game/monsterOrders';
import { PlayerFocus } from '../../src/game/playerFocus';
import { roster, type RosterHost } from '../../src/game/monsterRoster';
import type { TreeContext } from '../../src/game/actionEvaluator';

const data = new DataStore(tuningJson as unknown as Tuning);
const O = BEAST.Orders;

function world() {
  const clock = new GameClock(0.25);
  let now = 0;
  const pos = new Map<number, [number, number, number]>();
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution: new Evolution(), upgrades: new TreeUpgrades([]), trunk: [0, 0, 0], tier: 0 };
  const bonds = new CreatureBonds(ESSENCE);
  const all: Interactable[] = [];
  const at = { spirit: null as { x: number; z: number } | null, leader: { x: 0, z: 0 } };
  const focus = new PlayerFocus(O.AssistMemorySeconds, () => now, (x) => bonds.isFriendly(x));
  const host: OrderHost = {
    byIndex: (i) => all.find((x) => x.index === i),
    creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
    isFriendly: (x) => bonds.isFriendly(x),
    trunk: () => ({ x: 0, z: 0 }),
    clearingRadius: 30,
    ponds: [],
    tree: () => tree,
    grantXp: () => {},
    now: () => now,
    rand: () => 0.5,
    notify: () => {},
    spirit: () => at.spirit,
    leader: () => at.leader,
    playerFoe: () => focus.foe(),
  };
  const orders = new MonsterOrders(BEAST, host);
  const add = (index: number, id: string, x: number, z: number, friendly = false) => {
    pos.set(index, [x, 0, z]);
    const it = new Interactable(index, id, data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
    all.push(it);
    bonds.attach(it);
    if (friendly) bonds.restore({ ...bonds.toSave(), [index]: { trust: ESSENCE.Bond.TrustToBefriend, friendly: true } });
    return it;
  };
  return { orders, add, at, focus, bonds, all, advance: (s: number) => (now += s) };
}

describe('follow / guard orders', () => {
  it('follow spirit goes to her and stays within FollowDistance; re-plans when she moves', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 0, true);
    w.at.spirit = { x: 10, z: 5 };
    w.orders.give(pet, 'followSpirit');
    const t = w.orders.task(pet, 0, 0)!;
    expect([t.x, t.z]).toEqual([10, 5]);
    expect(t.reach).toBe(O.FollowDistance);
    expect(t.act(0.1, 10, 5)).toBe(true);
    w.at.spirit = { x: 10 + O.FollowDistance, z: 5 };
    expect(t.act(0.1, 10, 5)).toBe(false); // she moved: re-plan
    expect(w.orders.task(pet, 10, 5)!.x).toBe(10 + O.FollowDistance);
    expect(w.orders.describe(pet)).not.toBe('');
  });

  it('follow spirit waits where it was while she is not here', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 3, 4, true);
    w.at.spirit = { x: 3, z: 4 };
    w.orders.give(pet, 'followSpirit');
    w.orders.task(pet, 3, 4);
    w.at.spirit = null;
    const t = w.orders.task(pet, 3, 4)!;
    expect([t.x, t.z]).toEqual([3, 4]);
  });

  it('follow me follows the leader (what the player controls)', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 0, true);
    w.at.leader = { x: -6, z: 2 };
    w.orders.give(pet, 'followMe');
    const t = w.orders.task(pet, 0, 0)!;
    expect([t.x, t.z]).toEqual([-6, 2]);
  });

  it('guard tree stays by the trunk and fights a wild creature that comes near', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 1, 1, true);
    w.orders.give(pet, 'guardTree');
    const idle = w.orders.task(pet, 1, 1)!;
    expect([idle.x, idle.z]).toEqual([0, 0]);
    expect(idle.act(0.1, 0, 0)).toBe(true);
    w.add(2, 'animal_hare', O.GuardRadius - 1, 0);
    expect(idle.act(0.1, 0, 0)).toBe(false); // an intruder
    const chase = w.orders.task(pet, 0, 0)!;
    expect(chase.x).toBeCloseTo(O.GuardRadius - 1, 6);
  });
});

describe('attack what I attack', () => {
  it('strikes the creature the player hit; follows the leader otherwise', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 0, true);
    const prey = w.add(2, 'animal_hare', 5, 0);
    w.at.leader = { x: 2, z: 2 };
    w.orders.give(pet, 'assist');
    let t = w.orders.task(pet, 0, 0)!;
    expect([t.x, t.z]).toEqual([2, 2]);
    w.focus.mark(prey);
    expect(t.act(0.1, 2, 2)).toBe(false); // the player is fighting: re-plan
    t = w.orders.task(pet, 2, 2)!;
    expect(t.x).toBeCloseTo(5, 6);
    const hp = prey.getHealth();
    t.act(0.1, 5, 0);
    expect(prey.getHealth()).toBeLessThan(hp);
  });

  it('PlayerFocus forgets after AssistMemorySeconds, and drops a foe that became a friend', () => {
    const w = world();
    const prey = w.add(2, 'animal_hare', 5, 0);
    w.focus.mark(prey);
    expect(w.focus.foe()).toBe(prey);
    w.advance(O.AssistMemorySeconds + 0.1);
    expect(w.focus.foe()).toBeNull();
    w.focus.mark(prey);
    w.bonds.restore({ ...w.bonds.toSave(), [prey.index]: { trust: ESSENCE.Bond.TrustToBefriend, friendly: true } });
    expect(w.focus.foe()).toBeNull();
  });
});

describe('auto fight', () => {
  it('with no order, goes for the nearest wild creature within AutoFightRadius; off = none; saved', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 0, true);
    w.add(2, 'animal_hare', O.AutoFightRadius + 3, 0);
    const near = w.add(3, 'animal_hare', 0, O.AutoFightRadius - 1);
    expect(w.orders.task(pet, 0, 0)).toBeNull();
    w.orders.setAutoFight(pet, true);
    const t = w.orders.task(pet, 0, 0)!;
    expect(t.z).toBeCloseTo(O.AutoFightRadius - 1, 6);
    const hp = near.getHealth();
    t.act(0.1, 0, O.AutoFightRadius - 1);
    expect(near.getHealth()).toBeLessThan(hp);
    expect(w.orders.autoFightSave()).toEqual([1]);
    w.orders.restoreAutoFight([1, 999]);
    expect(w.orders.autoFightSave()).toEqual([1]);
    w.orders.setAutoFight(pet, false);
    expect(w.orders.task(pet, 0, 0)).toBeNull();
  });

  it('an order comes first: Auto Fight only acts with no order', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 0, true);
    w.add(2, 'animal_hare', 1, 0);
    w.orders.setAutoFight(pet, true);
    w.orders.give(pet, 'stay');
    const t = w.orders.task(pet, 0, 0)!;
    expect([t.x, t.z]).toEqual([0, 0]);
    expect(t.act(0.1, 0, 0)).toBe(true);
  });
});

describe('roster', () => {
  it('lists living friends only: the tree’s first, then the spirit’s; levels high to low', () => {
    const w = world();
    const a = w.add(1, 'animal_hare', 3, 4, true);
    const b = w.add(2, 'animal_hare', 0, 1, true);
    const c = w.add(3, 'animal_hare', 0, 2, true);
    w.add(4, 'animal_hare', 0, 3); // wild
    a.setLevel(1);
    b.setLevel(3);
    c.setLevel(5);
    const h: RosterHost = {
      all: () => w.all,
      isFriendly: (x) => w.bonds.isFriendly(x),
      isServant: (x) => x === c,
      spiritBody: () => null,
      xp: () => 2.5,
      xpPerLevel: 8,
      order: (x) => w.orders.describe(x),
      autoFight: (x) => w.orders.isAutoFight(x),
      skillPoints: () => 1,
      skillAuto: () => false,
      trunk: () => ({ x: 0, z: 0 }),
    };
    const list = roster(h);
    expect(list.map((e) => e.it)).toEqual([b, a, c]);
    expect(list[2].owner).toBe('spirit');
    const ea = list.find((e) => e.it === a)!;
    expect(ea.distance).toBeCloseTo(5, 6);
    expect([ea.xp, ea.xpNext]).toEqual([2.5, 8]);
  });
});
