// Step 6a: beast powers (unlock, buy, breakthrough pick, quest grant) and creature orders (stay,
// move, follow, gather, attack, guard, adventure, save).
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST } from '../../src/data/beastTypes';
import { ESSENCE } from '../../src/data/essenceTypes';
import { RANK } from '../../src/data/rankTypes';
import { QUESTS } from '../../src/data/questTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { Evolution } from '../../src/game/evolution';
import { TreeResources } from '../../src/game/treeResources';
import { TreeProgress } from '../../src/game/progress';
import { TreeUpgrades } from '../../src/game/upgrades';
import { TreeRank } from '../../src/game/treeRank';
import { BeastPowers } from '../../src/game/beastPowers';
import { CreatureBonds } from '../../src/game/creatureBond';
import { MonsterOrders, type OrderHost } from '../../src/game/monsterOrders';
import type { TreeContext } from '../../src/game/actionEvaluator';

const data = new DataStore(tuningJson as unknown as Tuning);
const O = BEAST.Orders;

describe('beast powers', () => {
  it('show up once the tree has had a friendly creature, then cost Evolution', () => {
    const b = new BeastPowers(BEAST);
    const ev = new Evolution();
    ev.restore(5);
    expect(b.learn('beast_command', ev)).toBe('locked');
    b.noteFriendly();
    const cost = b.def('beast_command').EvolutionCost;
    const poor = new Evolution();
    poor.restore(cost - 0.01);
    expect(b.learn('beast_command', poor)).toBe('points');
    expect(b.learn('beast_command', ev)).toBe('ok');
    expect(ev.points).toBeCloseTo(5 - cost, 6);
    expect(b.learn('beast_command', ev)).toBe('known');
    const copy = new BeastPowers(BEAST);
    copy.restore(b.toSave());
    expect(copy.has('beast_command')).toBe(true);
    expect(copy.unlocked).toBe(true);
  });

  it('a breakthrough can be settled with a beast power instead of a skill', () => {
    const rank = new TreeRank(RANK);
    const b = new BeastPowers(BEAST);
    rank.extraChoices = () => (b.unlearned().length ? 1 : 0);
    const ev = new Evolution();
    ev.restore(100);
    expect(b.unlearned()).toEqual([]); // hidden until the first friendly creature
    b.noteFriendly();
    expect(rank.breakthrough(ev)).toBe('ok');
    expect(rank.choosing).toBe(true);
    expect(b.grant(b.unlearned()[0])).toBe(true);
    expect(rank.closeChoice()).toBe(true);
    expect(rank.choosing).toBe(false);
    expect(rank.skills).toEqual([]);
  });

  it('a main quest grants Beast Command (after the befriend quest)', () => {
    const q = QUESTS.Main.find((d) => d.Reward.Power === 'beast_command');
    expect(q?.Objective.Type).toBe('befriend');
    const b = new BeastPowers(BEAST);
    expect(b.grant('beast_command')).toBe(true);
    expect(b.grant('beast_command')).toBe(false);
  });
});

/** A small world: creatures and objects at fixed spots, a tree at the origin. */
function world() {
  const clock = new GameClock(0.25);
  let now = 0;
  const pos = new Map<number, [number, number, number]>();
  const make = (index: number, id: string, x: number, z: number) => {
    pos.set(index, [x, 0, z]);
    return new Interactable(index, id, data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
  };
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const evolution = new Evolution();
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution, upgrades: new TreeUpgrades([]), trunk: [0, 0, 0], tier: 0 };
  const bonds = new CreatureBonds(ESSENCE);
  const all: Interactable[] = [];
  const xp = new Map<number, number>();
  const notes: string[] = [];
  const host: OrderHost = {
    byIndex: (i) => all.find((x) => x.index === i),
    creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
    isFriendly: (x) => bonds.isFriendly(x),
    trunk: () => ({ x: 0, z: 0 }),
    clearingRadius: 30,
    ponds: [{ x: 8, z: 0, radius: 3 }],
    tree: () => tree,
    grantXp: (x, n) => xp.set(x.index, (xp.get(x.index) ?? 0) + n),
    now: () => now,
    rand: () => 0.5,
    notify: (t) => notes.push(t),
  };
  const orders = new MonsterOrders(BEAST, host);
  const add = (index: number, id: string, x: number, z: number, friendly = false) => {
    const it = make(index, id, x, z);
    all.push(it);
    bonds.attach(it);
    if (friendly) bonds.restore({ ...bonds.toSave(), [index]: { trust: ESSENCE.Bond.TrustToBefriend, friendly: true } });
    return it;
  };
  const moveTo = (it: Interactable, x: number, z: number) => pos.set(it.index, [x, 0, z]);
  return { orders, add, moveTo, tree, resources, evolution, xp, notes, advance: (s: number) => (now += s), bonds, all };
}

describe('creature orders', () => {
  it('stay holds the spot it was on; move goes to a tapped spot (moved off the water)', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 4, 4, true);
    w.orders.give(pet, 'stay');
    const t = w.orders.task(pet, 4, 4)!;
    expect([t.x, t.z]).toEqual([4, 4]);
    expect(t.act(0.1, 4, 4)).toBe(true);
    w.orders.giveSpot(pet, 'move', 8, 0); // pond centre
    const m = w.orders.task(pet, 4, 4)!;
    expect(Math.hypot(m.x - 8, m.z)).toBeCloseTo(3 + O.SpotPondGap, 6);
    expect(t.act(0.1, 4, 4)).toBe(false); // the old task ends with the new order
    w.orders.giveSpot(pet, 'move', 0.1, 0); // at the trunk
    const n = w.orders.task(pet, 4, 4)!;
    expect(Math.hypot(n.x, n.z)).toBeCloseTo(O.SpotTrunkGap, 6);
  });

  it('only friendly creatures take orders; attack refuses friends and non-creatures', () => {
    const w = world();
    const wild = w.add(1, 'animal_hare', 4, 4);
    const pet = w.add(2, 'animal_hare', 5, 5, true);
    const rock = w.add(3, 'rock_mossy', 6, 6);
    w.orders.give(wild, 'stay');
    expect(w.orders.task(wild, 4, 4)).toBeNull();
    expect(w.orders.targetBlock('attack', pet, rock)).not.toBe('');
    const pet2 = w.add(4, 'animal_hare', 7, 7, true);
    expect(w.orders.targetBlock('attack', pet, pet2)).not.toBe('');
    expect(w.orders.giveTarget(pet, 'attack', wild)).toBe(true);
    expect(w.orders.targetBlock('gather', pet, wild)).not.toBe('');
  });

  it('attack strikes every AttackIntervalSeconds until the target dies; the kill pays Evolution and XP', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 0, 3, true);
    const prey = w.add(2, 'animal_hare', 0, 4);
    expect(w.orders.giveTarget(pet, 'attack', prey)).toBe(true);
    const lv = prey.getLevel();
    let hits = 0;
    for (let i = 0; i < 200 && prey.isCreatureForm(); i++) {
      const t = w.orders.task(pet, 0, 3);
      if (!t) break;
      expect(Math.hypot(t.x, t.z - 4)).toBeLessThan(1e-6);
      t.act(0.1, 0, 3.5);
      w.advance(O.AttackIntervalSeconds);
      hits++;
    }
    expect(prey.isCreatureForm()).toBe(false);
    expect(hits).toBeGreaterThan(1);
    expect(w.evolution.points).toBeGreaterThan(0);
    expect(w.xp.get(pet.index)).toBe(O.KillXpPerLevel * lv);
    expect(w.orders.get(pet)).toBeNull(); // done
    expect(w.notes.join()).toMatch(/killed/);
  });

  it('gather carries CarryAmount at a time to the trunk and keeps going', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 5, 0, true);
    const plant = w.add(2, 'plant_sunpetal', 6, 6);
    w.resources.drain('NatureEnergy', 1000);
    const before = plant.amount('NatureEnergy');
    expect(w.orders.giveTarget(pet, 'gather', plant)).toBe(true);
    let t = w.orders.task(pet, 6, 6)!;
    expect(t.act(0.1, 6, 6)).toBe(false); // took a load
    expect(plant.amount('NatureEnergy')).toBeCloseTo(before - O.CarryAmount, 6);
    expect(w.orders.describe(pet)).toMatch(`carrying ${O.CarryAmount} / ${O.CarryAmount}`);
    t = w.orders.task(pet, 6, 6)!;
    expect(Math.hypot(t.x, t.z)).toBe(0); // heading for the trunk
    expect(t.reach).toBe(O.TrunkReach);
    expect(t.act(0.1, 1, 1)).toBe(false); // delivered
    expect(w.resources.get('NatureEnergy')).toBeCloseTo(O.CarryAmount, 6);
    t = w.orders.task(pet, 1, 1)!;
    expect([t.x, t.z]).toEqual([6, 6]); // and back for more
  });

  it('guard holds its spot and goes for wild creatures that come within GuardRadius', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 10, 10, true);
    w.orders.giveSpot(pet, 'guard', 10, 10);
    const idle = w.orders.task(pet, 10, 10)!;
    expect([idle.x, idle.z]).toEqual([10, 10]);
    const wild = w.add(2, 'animal_hare', 10 + O.GuardRadius + 5, 10);
    expect(idle.act(0.1, 10, 10)).toBe(true);
    w.moveTo(wild, 10 + O.GuardRadius - 1, 10);
    expect(idle.act(0.1, 10, 10)).toBe(false); // an intruder: re-plan
    const chase = w.orders.task(pet, 10, 10)!;
    expect(chase.x).toBeCloseTo(10 + O.GuardRadius - 1, 6);
    expect(w.orders.describe(pet)).toMatch(/fighting/);
  });

  it('adventure: out to the edge, away (hidden) for AdventureSeconds, back with loot and XP; survives a save', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 5, 0, true);
    w.orders.give(pet, 'adventure');
    const out = w.orders.task(pet, 5, 0)!;
    expect(Math.hypot(out.x, out.z)).toBeCloseTo(30 * O.AdventureEdgeFraction, 6);
    out.act(0.1, out.x, out.z);
    expect(pet.away).toBe(true);
    expect(pet.isAvailable()).toBe(false);
    w.advance(60);
    const saved = w.orders.toSave();
    const w2 = world();
    const pet2 = w2.add(1, 'animal_hare', 5, 0, true);
    w2.orders.restore(saved);
    expect(pet2.away).toBe(true);
    expect(w2.orders.awayLeft(pet2)).toBeCloseTo(O.AdventureSeconds - 60, 6);
    const r0 = Object.fromEntries(O.AdventureLoot.Resources.map((id) => [id, w2.resources.get(id)]));
    w2.advance(O.AdventureSeconds);
    const away = w2.orders.task(pet2, out.x, out.z)!;
    expect(away.act(0.1, out.x, out.z)).toBe(false);
    expect(pet2.away).toBe(false);
    expect(w2.orders.get(pet2)).toBeNull();
    expect(w2.xp.get(pet2.index)).toBe(O.AdventureLoot.XpBase + O.AdventureLoot.XpPerLevel * pet2.getLevel());
    expect(O.AdventureLoot.Resources.some((id) => w2.resources.get(id) > r0[id])).toBe(true);
    expect(w2.notes.join()).toMatch(/back from its adventure/);
  });

  it('a creature that is no longer friendly (or died) drops its order; Free clears it', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 5, 0, true);
    w.orders.give(pet, 'stay');
    w.bonds.forget(pet);
    expect(w.orders.task(pet, 5, 0)).toBeNull();
    expect(w.orders.get(pet)).toBeNull();
    const pet2 = w.add(2, 'animal_hare', 6, 0, true);
    w.orders.give(pet2, 'adventure');
    w.orders.clear(pet2);
    expect(w.orders.get(pet2)).toBeNull();
  });
});
