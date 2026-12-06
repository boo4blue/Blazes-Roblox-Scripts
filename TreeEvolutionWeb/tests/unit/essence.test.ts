// Step 5: Life Essence (regen, brew, heal), creature bonds (trust -> friendly -> evolve, guard),
// spirit fruit (pour, Spirit branch, eat gifts, lure, creatures stealing it) and the rebirth reset.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { ESSENCE, validateEssenceTuning, type EssenceTuning } from '../../src/data/essenceTypes';
import { RANK } from '../../src/data/rankTypes';
import { GROWTH } from '../../src/data/growthTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { executeAction } from '../../src/game/actionExecutor';
import { LifeEssence, type Healable } from '../../src/game/lifeEssence';
import { CreatureBonds } from '../../src/game/creatureBond';
import { lifeState } from '../../src/game/lifespan';
import { rebornSave } from '../../src/game/rebirth';
import type { GameSave } from '../../src/game/save';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { BranchTypeSystem, setBranchType, type BranchWorld } from '../../src/game/growth/branchTypes';
import { SpiritFruitSystem, isSpirit, spiritRipe } from '../../src/game/growth/spiritFruit';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import type { Limb } from '../../src/game/growth/limb';
import { EssencePonds, pondEssenceText } from '../../src/game/essencePond';
import { PondDrinking } from '../../src/game/pondDrinking';
import { PondDripSystem } from '../../src/game/growth/pondDrip';
import { FruitStore } from '../../src/game/fruit/fruitStore';
import { FruitFeeding } from '../../src/game/fruit/fruitFeeding';

const data = new DataStore(tuningJson as unknown as Tuning);
const E = ESSENCE;
const DAY = data.tuning.DayNight.DaySeconds + data.tuning.DayNight.NightSeconds;
const flat = () => 0;

function resources(): TreeResources {
  const r = new TreeResources();
  r.configure(data.tuning.Resources);
  return r;
}

function fill(r: TreeResources): void {
  for (const c of E.Essence.BrewCost) r.add(c.Resource, c.Amount * 10);
}

function hare(distanceM = 3) {
  const clock = new GameClock(0.25);
  return new Interactable(0, 'animal_hare', data, clock, () => [distanceM, 0.3, 0], 0.5, () => [distanceM, 0, 0], 0.3, () => 0);
}

function limb(health: number, withered = false): Healable & { healed: number } {
  return {
    health,
    maxHealth: 10,
    withered,
    healed: 0,
    heal(amount: number) {
      this.health = Math.min(this.maxHealth, this.health + amount);
      this.withered = false;
      this.healed++;
    },
  };
}

function branchWorld(tier = 0, creatures: { it: Interactable; pos: THREE.Vector3 }[] = []) {
  const res = resources();
  const evolution = new Evolution();
  const upgrades = new TreeUpgrades(data.tuning.Upgrades);
  const tree: TreeContext = { resources: res, progress: new TreeProgress(), evolution, upgrades, trunk: [0, 0, 0], tier };
  const origin = new THREE.Vector3(0, 0, 0);
  const field = new UndergroundField(GROWTH.Underground, origin, flat);
  const network = new LimbNetwork(GROWTH, origin, 0.042, flat);
  const rootSpace = field.rootSpace();
  const branchSpace = createSurfaceSpace(flat, GROWTH.Branches.MinGroundClearance, GROWTH.Branches.MaxHeight, () => []);
  network.createStarting((k) => (k === 'root' ? rootSpace : branchSpace));
  const messages: string[] = [];
  const world: BranchWorld = {
    data,
    growth: GROWTH,
    network,
    field,
    soil: new SoilCreatures(GROWTH.SoilCreatures, field, 99, flat),
    tree: () => tree,
    surfaceItems: [],
    worldTime: () => 0,
    message: (m) => messages.push(m),
    wisp: () => {},
    surfaceCreatures: () => creatures,
    motesNear: () => 0,
    boostTarget: () => null,
    ground: flat,
  };
  const essence = new LifeEssence(E, () => 0);
  const bonds = new CreatureBonds(E);
  let eaten = 0;
  const sys = new BranchTypeSystem(world);
  sys.spirit = new SpiritFruitSystem(world, E, { essence, bonds, eaten: () => eaten++ });
  const b: Limb = network.ofKind('branch')[0];
  return { world, network, essence, bonds, sys, b, messages, eatenCount: () => eaten, tree };
}

describe('life essence', () => {
  it('tuning validates, and bad values are rejected', () => {
    expect(() => validateEssenceTuning(E)).not.toThrow();
    const bad = JSON.parse(JSON.stringify(E)) as EssenceTuning;
    bad.Essence.Capacity = -1;
    expect(() => validateEssenceTuning(bad)).toThrow();
  });

  it('starts at StartAmount, trickles RegenPerDay per day and stops at capacity', () => {
    const e = new LifeEssence(E);
    expect(e.amount).toBe(E.Essence.StartAmount);
    e.tick(DAY, DAY);
    expect(e.amount).toBeCloseTo(E.Essence.StartAmount + E.Essence.RegenPerDay, 6);
    e.tick(DAY * 100, DAY);
    expect(e.amount).toBe(E.Essence.Capacity);
  });

  it('brewing spends Nature Energy + Mana + Water and is blocked when poor or full', () => {
    const e = new LifeEssence(E);
    const r = resources();
    for (const c of E.Essence.BrewCost) r.drain(c.Resource, r.get(c.Resource));
    expect(e.brewBlock(r)).toContain('Needs');
    expect(e.brew(r).ok).toBe(false);
    fill(r);
    const before = E.Essence.BrewCost.map((c) => r.get(c.Resource));
    const out = e.brew(r);
    expect(out.ok).toBe(true);
    expect(e.amount).toBeCloseTo(E.Essence.StartAmount + E.Essence.BrewAmount, 6);
    E.Essence.BrewCost.forEach((c, i) => expect(r.get(c.Resource)).toBeCloseTo(before[i] - c.Amount, 6));
    e.amount = e.capacity;
    expect(e.brewBlock(r)).toBe('Essence is full');
  });

  it('healing repairs damaged and withered limbs and adds life up to the per-life cap', () => {
    const e = new LifeEssence(E);
    e.amount = e.capacity;
    const limbs = [limb(3), limb(10), limb(0, true)];
    const out = e.healTree(limbs);
    expect(out.ok).toBe(true);
    expect(limbs.map((l) => l.health)).toEqual([10, 10, 10]);
    expect(limbs[2].withered).toBe(false);
    expect(limbs[1].healed).toBe(0);
    expect(e.healedYears).toBe(E.HealTree.YearsPerUse);
    expect(e.amount).toBeCloseTo(e.capacity - E.HealTree.Cost, 6);
    for (let i = 0; i < 20; i++) {
      e.amount = e.capacity;
      limbs[0].health = 1;
      e.healTree(limbs);
    }
    expect(e.healedYears).toBe(E.HealTree.MaxYearsPerLife);
    // Nothing hurt and the years are used up: nothing to do.
    expect(e.healBlock([limb(10)])).toBe('Nothing to heal');
    e.amount = 0;
    expect(e.healBlock([limb(1)])).toContain('Needs');
  });

  it('spirit fruit gives a stat gift and life (capped), and the bonus feeds upgrades', () => {
    let roll = 0;
    const e = new LifeEssence(E, () => roll);
    const changes: number[] = [];
    e.onChange(() => changes.push(1));
    roll = 0; // EnergyRegen
    expect(e.eatSpiritFruit().gift).toBe('EnergyRegen');
    roll = 0.5; // AttackDamage
    expect(e.eatSpiritFruit().gift).toBe('AttackDamage');
    roll = 0.99; // Capacity
    expect(e.eatSpiritFruit().gift).toBe('Capacity');
    expect(e.bonus('EnergyRegen')).toBeCloseTo(E.SpiritFruit.EnergyRegen, 6);
    expect(e.bonus('AttackDamage')).toBeCloseTo(E.SpiritFruit.AttackDamage, 6);
    expect(e.bonus('Capacity')).toBe(E.SpiritFruit.Capacity);
    expect(e.bonus('RootReach')).toBe(0);
    expect(changes.length).toBe(3);
    for (let i = 0; i < 40; i++) e.eatSpiritFruit();
    expect(e.spiritYears).toBe(E.SpiritFruit.MaxYearsPerLife);
    expect(e.bonusYears).toBe(E.SpiritFruit.MaxYearsPerLife);
  });

  it('extra years raise the lifespan cap', () => {
    const base = RANK.Tiers[0].LifespanYears;
    expect(lifeState(RANK, 0, base + 1).withered).toBe(true);
    expect(lifeState(RANK, 0, base + 1, 5).withered).toBe(false);
  });

  it('save / restore round-trips and clamps junk', () => {
    const e = new LifeEssence(E, () => 0.99);
    e.amount = 4.5;
    e.eatSpiritFruit();
    const s = e.toSave();
    const f = new LifeEssence(E);
    f.restore(s);
    expect(f.toSave()).toEqual(s);
    f.restore({ amount: 999, healedYears: -3, spiritYears: NaN, gifts: { Capacity: Infinity } });
    expect(f.amount).toBe(E.Essence.Capacity);
    expect(f.healedYears).toBe(0);
  });

  it('rebirth drops the essence (and its gifts) but keeps creature bonds', () => {
    const s = { resources: {}, abilities: [], objects: {}, creatures: {}, evolution: 5, daySeconds: 100, upgrades: {}, essence: { amount: 9, healedYears: 2, spiritYears: 3, gifts: { Capacity: 5 } }, bonds: { '3': { trust: 3, friendly: true } } } as unknown as GameSave;
    const n = rebornSave(RANK, s, { kind: 'legacy' });
    expect(n.essence).toBeUndefined();
    expect(n.bonds).toEqual({ '3': { trust: 3, friendly: true } });
  });
});

describe('creature bonds', () => {
  it('three feedings make a creature friendly; then feedings evolve it with no level cap', () => {
    const e = new LifeEssence(E);
    const bonds = new CreatureBonds(E);
    const h = hare();
    bonds.attach(h);
    e.amount = e.capacity;
    expect(bonds.feedBlock(h, e, false)).toBe('Out of root reach');
    const lv = h.getLevel();
    for (let i = 1; i < E.Bond.TrustToBefriend; i++) {
      const r = bonds.feed(h, e, true);
      expect(r.ok).toBe(true);
      expect(r.befriended).toBe(false);
      expect(bonds.get(h).trust).toBe(i);
    }
    // No levels while it is not friendly: essence cannot fatten prey.
    expect(h.getLevel()).toBe(lv);
    expect(bonds.isFriendly(h)).toBe(false);
    const r = bonds.feed(h, e, true);
    expect(r.befriended).toBe(true);
    expect(bonds.isFriendly(h)).toBe(true);
    expect(bonds.friendlyCount).toBe(1);
    expect(e.amount).toBeCloseTo(e.capacity - E.Bond.TrustToBefriend * E.Bond.FeedCost, 6);
    e.amount = e.capacity;
    expect(bonds.feed(h, e, true).message).toContain(`Lv ${lv + E.Bond.EvolveLevels}`);
    expect(h.getLevel()).toBe(lv + E.Bond.EvolveLevels);
    h.setLevel(200); // no cap
    expect(bonds.feedBlock(h, e, true)).toBe('');
    bonds.feed(h, e, true);
    expect(h.getLevel()).toBe(201);
  });

  it('a wary creature (an unspared boss) refuses trust; one that needs more trust takes more feedings', () => {
    const e = new LifeEssence(E);
    e.amount = e.capacity;
    const bonds = new CreatureBonds(E);
    const h = hare();
    let wary = 'It does not trust you: beat it, then spare it';
    bonds.trustBlock = () => wary;
    bonds.trustNeeded = () => E.Bond.TrustToBefriend + 2;
    expect(bonds.feedBlock(h, e, true)).toBe(wary);
    expect(bonds.feed(h, e, true).ok).toBe(false);
    expect(bonds.addTrust(h, 5)).toBe(false);
    expect(bonds.get(h).trust).toBe(0);
    wary = ''; // spared
    expect(bonds.addTrust(h, 1)).toBe(false);
    expect(bonds.feedDetail(h)).toContain(`trust 2/${E.Bond.TrustToBefriend + 2}`);
    for (let i = 2; i < E.Bond.TrustToBefriend + 2; i++) {
      e.amount = e.capacity;
      expect(bonds.feed(h, e, true).befriended).toBe(false);
    }
    e.amount = e.capacity;
    expect(bonds.feed(h, e, true).befriended).toBe(true);
    // befriendNow ignores trust and wariness (the spirit's servant, a tamed boss's followers).
    const fresh = new CreatureBonds(E); // hare() always has the same index
    fresh.trustBlock = () => 'no';
    const g = hare();
    expect(fresh.befriendNow(g)).toBe(true);
    expect(fresh.isBonded(g)).toBe(true);
    expect(fresh.befriendNow(g)).toBe(false);
  });

  it('a friendly creature cannot be hurt, and attacking it is refused', () => {
    const e = new LifeEssence(E);
    e.amount = e.capacity;
    const bonds = new CreatureBonds(E);
    const h = hare();
    bonds.attach(h);
    for (let i = 0; i < E.Bond.TrustToBefriend; i++) bonds.feed(h, e, true);
    const hp = h.getHealth();
    expect(h.applyDamage(100).dealt).toBe(0);
    expect(h.getHealth()).toBe(hp);
    const res = resources();
    const tree: TreeContext = { resources: res, progress: new TreeProgress(), evolution: new Evolution(), upgrades: new TreeUpgrades(data.tuning.Upgrades), trunk: [0, 0, 0] };
    for (const r of data.tuning.Resources) res.add(r.Resource, 1000);
    const out = executeAction(data, 'attack', h, tree);
    expect(out.message).toContain('friend');
    expect(h.isAvailable()).toBe(true);
  });

  it('feeding heals a hurt creature; forget() starts it over; save round-trips', () => {
    const e = new LifeEssence(E);
    e.amount = e.capacity;
    const bonds = new CreatureBonds(E);
    const h = hare();
    bonds.attach(h);
    h.applyDamage(0.5);
    expect(h.getHealth()).toBeLessThan(h.maxHealth());
    bonds.feed(h, e, true);
    expect(h.getHealth()).toBeCloseTo(h.maxHealth(), 6);
    const s = bonds.toSave();
    const b2 = new CreatureBonds(E);
    b2.restore(s);
    expect(b2.get(h).trust).toBe(1);
    bonds.forget(h);
    expect(bonds.get(h).trust).toBe(0);
  });
});

describe('spirit fruit', () => {
  it('Spirit branches need Tier 1 and grow a spirit fruit by themselves', () => {
    const { b, world, sys, messages, tree } = branchWorld(0);
    expect(setBranchType(b, 'spirit', world).ok).toBe(false);
    tree.tier = 1;
    expect(setBranchType(b, 'spirit', world).ok).toBe(true);
    expect(isSpirit(b)).toBe(true);
    for (let t = 0; t < E.SpiritFruit.SpiritBranchGrowSeconds + 2; t += 1) sys.tick(1);
    expect(spiritRipe(b)).toBe(true);
    expect(messages.some((m) => m.includes('spirit fruit ripens'))).toBe(true);
  });

  it('pouring essence makes a Fruit branch grow a spirit fruit; eating it gives a gift', () => {
    const { b, world, sys, essence, eatenCount } = branchWorld(0);
    setBranchType(b, 'fruit', world);
    essence.amount = 0;
    const pour = sys.actions(b).find((v) => v.id === 'pour_essence');
    expect(pour?.enabled).toBe(false);
    essence.amount = essence.capacity;
    expect(sys.run(b, 'pour_essence').ok).toBe(true);
    expect(essence.amount).toBeCloseTo(essence.capacity - E.SpiritFruit.PourCost, 6);
    expect(b.spirit).toBe(true);
    expect(sys.actions(b).map((v) => v.id)).toEqual(['eat_spirit']);
    expect(sys.run(b, 'eat_spirit').ok).toBe(false); // not ripe yet
    for (let t = 0; t < GROWTH.BranchTypes.Fruit.GrowSeconds + 2; t += 1) sys.tick(1);
    expect(spiritRipe(b)).toBe(true);
    // The wide spirit lure reaches creatures far away.
    const tip = b.tip();
    expect(sys.lure(tip.x + E.SpiritFruit.LureRadius - 1, tip.z)).not.toBeNull();
    const out = sys.run(b, 'eat_spirit');
    expect(out.ok).toBe(true);
    expect(essence.gifts.EnergyRegen).toBeCloseTo(E.SpiritFruit.EnergyRegen, 6);
    expect(essence.spiritYears).toBe(E.SpiritFruit.YearsPerFruit);
    expect(b.fruit).toBe(0);
    expect(b.spirit).toBe(false); // a Fruit branch goes back to plain fruit
    expect(eatenCount()).toBe(1);
  });

  it('a wild creature eats a ripe spirit fruit it can reach and levels up; a friendly one leaves it', () => {
    const h = hare();
    const { b, world, bonds, essence, messages, tree, network } = branchWorld(1);
    tree.tier = 1;
    setBranchType(b, 'spirit', world);
    bonds.attach(h);
    b.fruit = 1;
    const store = new FruitStore(E, { normal: 0.07, spirit: 0.11 }, { ground: flat, daySeconds: () => DAY, message: (m) => messages.push(m) });
    const feeding = new FruitFeeding(E, store, {
      bonds,
      limbs: () => network.limbs,
      ground: flat,
      message: (m) => messages.push(m),
      befriended: () => {},
      branchLure: { normal: GROWTH.BranchTypes.Fruit.LureRadius, spirit: E.SpiritFruit.LureRadius },
    });
    const tip = b.tip();
    tip.y = E.Fruit.HareReachHeight + 1; // out of a hare's reach
    b.changed();
    expect(feeding.target(h, tip.x + 0.5, tip.z)).toBeNull();
    tip.y = E.Fruit.HareReachHeight * 0.5;
    b.changed();
    // Friendly creatures leave the tree's fruit alone.
    essence.amount = essence.capacity;
    for (let i = 0; i < E.Bond.TrustToBefriend; i++) bonds.feed(h, essence, true);
    expect(feeding.target(h, tip.x + 0.5, tip.z)).toBeNull();
    // A wild one walks over and eats it.
    bonds.forget(h);
    const lv = h.getLevel();
    const task = feeding.task(h, tip.x + 0.5, tip.z)!;
    expect(task).not.toBeNull();
    expect(task.act(0.1, task.x, task.z)).toBe(false);
    expect(spiritRipe(b)).toBe(false);
    expect(h.getLevel()).toBe(lv + E.SpiritFruit.StealLevels);
    expect(bonds.get(h).trust).toBe(E.Fruit.SpiritTrust);
    expect(messages.some((m) => m.includes('ate the spirit fruit'))).toBe(true);
  });
});

describe('essence ponds', () => {
  const P = E.Pond;
  function pondSetup() {
    let now = 0;
    const ponds = new EssencePonds(E, [{ x: 8, z: 0, radius: 3.2 }, { x: -11, z: 0, radius: 1.2 }]);
    const bonds = new CreatureBonds(E);
    const drink = new PondDrinking(E, ponds, bonds, () => now, () => 0);
    const advance = (s: number) => (now += s);
    return { ponds, bonds, drink, advance, pond: ponds.ponds[0] };
  }

  it('a branch over the water drips essence in (no limit); the pond card shows one number', () => {
    const { b, world } = branchWorld(0);
    const ponds = new EssencePonds(E, [{ x: 0, z: 0, radius: 50 }]);
    const essence = new LifeEssence(E);
    essence.amount = essence.capacity;
    const drip = new PondDripSystem(E, { essence, ponds, pondName: () => 'Still Pond' });
    setBranchType(b, 'fruit', world);
    expect(drip.actions(b).map((v) => v.id)).toEqual(['drip_essence']);
    for (let i = 0; i < 10; i++) drip.run(b, 'drip_essence');
    expect(ponds.ponds[0].essence).toBeCloseTo(10 * P.DripAmount, 6);
    expect(essence.amount).toBeCloseTo(0, 6);
    expect(drip.run(b, 'drip_essence').ok).toBe(false);
    essence.amount = essence.capacity;
    for (let i = 0; i < 10; i++) drip.run(b, 'drip_essence');
    expect(ponds.ponds[0].essence).toBeCloseTo(20, 6); // past the essence store's own capacity
    expect(pondEssenceText(3.2)).toBe('3.20');
    const far = new PondDripSystem(E, { essence, ponds: new EssencePonds(E, [{ x: 500, z: 0, radius: 1 }]), pondName: () => 'x' });
    expect(far.actions(b)).toEqual([]);
  });

  it('XP per second: more essence is faster, higher levels slower, never 0', () => {
    const { drink } = pondSetup();
    expect(drink.xpRate(1, 5)).toBeCloseTo(P.XpBase * (1 + P.XpPerEssence * 5), 6);
    expect(drink.xpRate(1, 50)).toBeGreaterThan(drink.xpRate(1, 5));
    expect(drink.xpRate(10, 5)).toBeCloseTo(drink.xpRate(1, 5) / 10, 6);
    expect(drink.xpRate(10000, 0)).toBeGreaterThan(0);
  });

  it('drinking drains 0.01/s, heals and levels with no cap; wild visits end and come back', () => {
    const { drink, ponds, pond, advance } = pondSetup();
    const h = hare();
    h.applyDamage(0.5);
    // Nothing in the pond: nobody comes.
    expect(drink.goal(h, 3, 0)).toBeNull();
    ponds.add(pond, 5);
    drink.visitNow(h);
    const g = drink.goal(h, 3, 0)!;
    expect(Math.hypot(g.x - pond.x, g.z - pond.z)).toBeCloseTo(pond.radius + P.EdgeGap, 6);
    const lv = h.getLevel();
    const e0 = pond.essence;
    let t = 0;
    while (drink.sip(h, 0.1)) {
      advance(0.1);
      t += 0.1;
    }
    expect(t).toBeGreaterThanOrEqual(P.DrinkMinSeconds - 0.11); // rand 0 -> shortest drink
    expect(pond.essence).toBeCloseTo(e0 - P.DrainPerSecond * (t + 0.1), 4);
    expect(h.getHealth()).toBeCloseTo(h.maxHealth(), 6);
    const gained = drink.xpRate(lv, 5) * (t + 0.1);
    expect(h.getLevel()).toBe(lv + Math.floor(gained / P.XpPerLevel));
    // Visit over: not again until the next visit is due.
    expect(drink.goal(h, 3, 0)).toBeNull();
    advance(P.VisitMinSeconds + 1);
    expect(drink.goal(h, 3, 0)).not.toBeNull();
    // Out of LureRadius: wild creatures do not come.
    drink.visitNow(h);
    expect(drink.goal(h, pond.x + pond.radius + P.LureRadius + 5, 0)).toBeNull();
  });

  it('levels keep climbing with a full pond (no cap), and a dry pond stops everyone', () => {
    const { drink, ponds, pond, bonds } = pondSetup();
    const h = hare();
    const essence = new LifeEssence(E);
    essence.amount = essence.capacity;
    bonds.attach(h);
    for (let i = 0; i < E.Bond.TrustToBefriend; i++) bonds.feed(h, essence, true);
    ponds.add(pond, 100000);
    drink.setCommand(h, true);
    expect(drink.goal(h, -50, 0)).not.toBeNull(); // commanded: any distance
    for (let i = 0; i < 20000; i++) drink.sip(h, 1);
    expect(h.getLevel()).toBeGreaterThan(40);
    expect(drink.order(h)).toBe('command'); // still drinking until told to stop
    drink.setCommand(h, false);
    expect(drink.goal(h, 3, 0)).toBeNull(); // friendly, no order: never drinks
    drink.setAuto(h, true);
    expect(drink.mode(h)).toBe('free');
    drink.setCommand(h, true);
    pond.essence = 0.001;
    drink.goal(h, 3, 0);
    drink.sip(h, 1);
    expect(pond.essence).toBe(0);
    expect(drink.sip(h, 1)).toBe(false);
    expect(drink.goal(h, 3, 0)).toBeNull();
  });

  it('drinkers are counted per pond; save / restore round-trips; glow scales', () => {
    const { drink, ponds, pond, advance } = pondSetup();
    const h = hare();
    ponds.add(pond, 3);
    drink.visitNow(h);
    drink.goal(h, 3, 0);
    drink.sip(h, 0.1);
    drink.tick();
    expect(pond.drinkers).toBe(1);
    expect(drink.isDrinking(h)).toBe(true);
    advance(5);
    drink.tick();
    expect(pond.drinkers).toBe(0);
    const s = { ponds: ponds.toSave(), drink: drink.toSave() };
    const p2 = new EssencePonds(E, [{ x: 8, z: 0, radius: 3.2 }, { x: -11, z: 0, radius: 1.2 }]);
    p2.restore(s.ponds);
    expect(p2.ponds[0].essence).toBeCloseTo(pond.essence, 9);
    const d2 = new PondDrinking(E, p2, new CreatureBonds(E), () => 0);
    d2.restore(s.drink);
    expect(d2.xpOf(h)).toBeCloseTo(drink.xpOf(h), 9);
    expect(ponds.glow(ponds.ponds[1])).toBe(0);
    expect(ponds.glow(pond)).toBeGreaterThan(0);
    ponds.add(pond, 1000);
    expect(ponds.glow(pond)).toBe(1);
  });
});
