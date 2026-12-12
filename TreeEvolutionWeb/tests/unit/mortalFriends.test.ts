// Mortal friends: creatures fight back, wild ones attack weaker friends, fighters rest at the trunk
// when badly hurt, Auto Hunt, and fallen friends (body, revive, weakness, save).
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
import { LifeEssence } from '../../src/game/lifeEssence';
import { MonsterOrders } from '../../src/game/monsterOrders';
import { CreatureCombat } from '../../src/game/creatureCombat';
import { FallenFriends } from '../../src/game/fallenFriends';
import { evaluateActions, type TreeContext } from '../../src/game/actionEvaluator';

const data = new DataStore(tuningJson as unknown as Tuning);
const O = BEAST.Orders;
const C = BEAST.Combat;
const F = BEAST.Fallen;
const DAY = 1200;

function world() {
  const clock = new GameClock(0.25);
  let now = 0;
  const pos = new Map<number, [number, number, number]>();
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution: new Evolution(), upgrades: new TreeUpgrades([]), trunk: [0, 0, 0], tier: 0 };
  const bonds = new CreatureBonds(ESSENCE);
  const essence = new LifeEssence(ESSENCE);
  const all: Interactable[] = [];
  const notes: string[] = [];
  let reach = true;
  const byIndex = (i: number) => all.find((x) => x.index === i);
  const creatures = () => all.filter((x) => x.isCreatureForm() && x.isAvailable());
  const fallen = new FallenFriends(F, { byIndex, now: () => now, daySeconds: () => DAY, essence, inReach: () => reach, notify: (t) => notes.push(t) });
  let combat!: CreatureCombat;
  const orders = new MonsterOrders(BEAST, {
    byIndex,
    creatures,
    isFriendly: (x) => bonds.isFriendly(x),
    trunk: () => ({ x: 0, z: 0 }),
    clearingRadius: 30,
    ponds: [],
    tree: () => tree,
    grantXp: () => {},
    now: () => now,
    rand: () => 0.5,
    notify: (t) => notes.push(t),
    attackScale: (x) => fallen.attackScale(x),
    provoked: (v, a) => combat.provoked(v, a),
  });
  combat = new CreatureCombat(BEAST, {
    creatures,
    byIndex,
    isFriendly: (x) => bonds.isFriendly(x),
    order: (x) => orders.get(x),
    trunk: () => ({ x: 0, z: 0 }),
    now: () => now,
    friendStrike: (x, tg, cd) => orders.strike(x, tg, cd),
    damage: (x, tg) => orders.damageAgainst(x, tg),
    notify: (t) => notes.push(t),
  });
  const add = (index: number, x: number, z: number, level: number, friendly = false) => {
    pos.set(index, [x, 0, z]);
    const it = new Interactable(index, 'animal_hare', data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
    all.push(it);
    bonds.attach(it);
    fallen.attach(it);
    it.setLevel(level);
    it.heal();
    if (friendly) bonds.restore({ ...bonds.toSave(), [index]: { trust: ESSENCE.Bond.TrustToBefriend, friendly: true } });
    it.events.died = () => {
      if (bonds.isFriendly(it)) fallen.died(it, it.getLevel());
      combat.forget(it);
    };
    return it;
  };
  const moveTo = (it: Interactable, x: number, z: number) => pos.set(it.index, [x, 0, z]);
  return { orders, combat, fallen, essence, add, moveTo, notes, tree, advance: (s: number) => (now += s), setReach: (r: boolean) => (reach = r) };
}

describe('creature fights', () => {
  it('a wild creature fights back against the friend that hit it; the tree still cannot hurt friends', () => {
    const w = world();
    const pet = w.add(1, 0, 3, 3, true);
    const wild = w.add(2, 0, 3.4, 3);
    expect(w.orders.giveTarget(pet, 'attack', wild)).toBe(true);
    const t = w.orders.task(pet, 0, 3)!;
    t.act(0.1, 0, 3);
    expect(w.combat.fighting(wild)).toBe(true);
    expect(w.combat.stands(wild)).toBe(true); // it does not flee from the hit
    const hp = pet.getHealth();
    w.advance(O.AttackIntervalSeconds);
    const back = w.combat.task(wild, 0, 3.4)!;
    expect(back.z).toBeCloseTo(3, 6); // goes for the pet
    back.act(0.1, 0, 3.4);
    expect(pet.getHealth()).toBeLessThan(hp);
    expect(pet.applyDamage(1).dealt).toBe(0); // the tree's own attack is still guarded
  });

  it('a wild creature attacks a lower-level friend within AggroRadius only', () => {
    const w = world();
    const wild = w.add(1, 0, 10, 5);
    const pet = w.add(2, 0, 10 + C.AggroRadius + 1, 3, true);
    expect(w.combat.task(wild, 0, 10)).toBeNull(); // too far
    w.moveTo(pet, 0, 10 + C.AggroRadius - 1);
    const t = w.combat.task(wild, 0, 10)!;
    expect(t.z).toBeCloseTo(10 + C.AggroRadius - 1, 6);
    const w2 = world();
    const wild2 = w2.add(1, 0, 10, 3);
    w2.add(2, 0, 11, 3, true); // same level: left alone
    expect(w2.combat.task(wild2, 0, 10)).toBeNull();
  });

  it('a friend with no order defends itself; a wild one too hurt gives up and flees', () => {
    const w = world();
    const pet = w.add(1, 0, 3, 6, true);
    const wild = w.add(2, 0, 3.4, 4);
    let fled = 0;
    wild.events.damaged = () => {
      if (!w.combat.stands(wild)) fled++;
    };
    w.combat.provoked(pet, wild); // the wild one is about to hit it
    expect(w.combat.fighting(pet)).toBe(true);
    const t0 = w.combat.task(pet, 0, 3)!;
    expect(t0.z).toBeCloseTo(3.4, 6);
    expect(t0.act(0.1, 0, 3)).toBe(true); // one strike back
    expect(wild.getHealth()).toBeLessThan(wild.maxHealth());
    // Hit down past the give-up line: the next plan drops the fight and it flees.
    while (wild.getHealth() >= C.WildGiveUpFraction * wild.maxHealth()) wild.applyDamage(0.2, true);
    expect(w.combat.task(wild, 0, 3.4)).toBeNull();
    expect(w.combat.fighting(wild)).toBe(false);
    expect(fled).toBeGreaterThan(0);
  });

  it('a hurt fighter goes back to rest at the trunk, heals to ResumeFraction, then carries on; wild ones leave it alone', () => {
    const w = world();
    const pet = w.add(1, 5, 0, 4, true);
    w.orders.give(pet, 'hunt');
    const wild = w.add(2, 6, 0, 8); // higher level: it would attack the pet
    while (pet.getHealth() >= C.RetreatFraction * pet.maxHealth()) pet.applyDamage(0.2, true);
    const rest = w.combat.task(pet, 5, 0)!;
    expect([rest.x, rest.z, rest.reach]).toEqual([0, 0, O.TrunkReach]);
    expect(w.combat.isResting(pet)).toBe(true);
    expect(w.notes.join()).toMatch(/goes back to the tree to rest/);
    expect(w.combat.task(wild, 6, 0)).toBeNull(); // the tree shelters it
    let s = 0;
    while (rest.act(1, 1, 0) && s < 1000) s++;
    expect(pet.getHealth()).toBeGreaterThanOrEqual(C.ResumeFraction * pet.maxHealth() - 1e-6);
    expect(s).toBeGreaterThan(5);
    expect(w.combat.task(pet, 1, 0)).toBeNull(); // back to its order
    expect(w.orders.get(pet)).toBe('hunt');
  });
});

describe('auto hunt', () => {
  it('hunts the nearest wild creature at or below its level anywhere; waits when there is none', () => {
    const w = world();
    const pet = w.add(1, 0, 0, 4, true);
    const strong = w.add(2, 0, 2, 6);
    const friend = w.add(3, 0, 1, 1, true);
    w.orders.give(pet, 'hunt');
    const idle = w.orders.task(pet, 0, 0)!;
    expect([idle.x, idle.z]).toEqual([0, 0]); // the strong one and the friend are not prey
    expect(idle.act(0.1, 0, 0)).toBe(true);
    expect(w.orders.describe(pet)).toMatch(/looking for prey up to Lv 4/);
    const far = w.add(4, 0, -20, 4);
    w.add(5, 0, -25, 2);
    expect(idle.act(0.1, 0, 0)).toBe(false); // prey showed up: re-plan
    const t = w.orders.task(pet, 0, 0)!;
    expect(t.z).toBeCloseTo(-20, 6);
    expect(w.orders.describe(pet)).toMatch(/fighting the Hare Lv 4/);
    for (let i = 0; i < 400 && far.isCreatureForm(); i++) {
      w.orders.task(pet, 0, -19.6)?.act(0.1, 0, -19.6);
      w.advance(O.AttackIntervalSeconds);
    }
    expect(far.isCreatureForm()).toBe(false); // killed
    const next = w.orders.task(pet, 0, -19.6)!;
    expect(next.z).toBeCloseTo(-25, 6); // on to the next one
    expect(strong.isCreatureForm() && friend.isCreatureForm()).toBe(true);
    const saved = w.orders.toSave();
    expect(saved[pet.index].k).toBe('hunt');
  });
});

describe('fallen friends', () => {
  it('a friend killed by a creature leaves a body the tree cannot absorb; it fades after BodyDays', () => {
    const w = world();
    const pet = w.add(1, 4, 0, 5, true);
    expect(pet.applyDamage(1e6, true).killed).toBe(true);
    expect(w.fallen.isFallen(pet)).toBe(true);
    expect(w.notes.join()).toMatch(/Hare Lv 5 has fallen/);
    w.fallen.tick();
    expect(pet.expiresIn()).toBeCloseTo(F.BodyDays * DAY, 6);
    const absorb = evaluateActions(data, pet, w.tree).find((a) => a.actionId === 'absorb_nutrients');
    expect(absorb?.state).toBe('unavailable');
    expect(absorb?.statusText).toMatch(/fallen friend/);
    expect(w.fallen.note(pet)).toMatch(/was Lv 5 · body fades in 3\.0 days/);
    pet.consume(); // the body is gone
    w.fallen.tick();
    expect(w.fallen.isFallen(pet)).toBe(false);
    expect(w.notes.join()).toMatch(/returned to the soil/);
  });

  it('revive: root reach and Life Essence; loses a quarter of its levels (at least 1, never below Lv 1); weakened for WeakDays', () => {
    expect(new FallenFriends(F, {} as never).revivedLevel(8)).toBe(6);
    expect(new FallenFriends(F, {} as never).revivedLevel(2)).toBe(1);
    expect(new FallenFriends(F, {} as never).revivedLevel(1)).toBe(1);
    const w = world();
    const pet = w.add(1, 4, 0, 8, true);
    const fullMax = pet.maxHealth();
    const dmg = w.orders.attackDamage(1);
    pet.applyDamage(1e6, true);
    w.setReach(false);
    expect(w.fallen.reviveBlock(pet)).toBe('Out of root reach');
    w.setReach(true);
    w.essence.spend(w.essence.amount);
    expect(w.fallen.reviveBlock(pet)).toMatch(/Needs 2 Life Essence/);
    w.essence.add(F.ReviveEssence);
    const e0 = w.essence.amount;
    const r = w.fallen.revive(pet);
    expect(r.ok).toBe(true);
    expect(w.essence.amount).toBeCloseTo(e0 - F.ReviveEssence, 6);
    expect(pet.isCreatureForm()).toBe(true);
    expect(pet.getLevel()).toBe(6);
    expect(w.fallen.isWeak(pet)).toBe(true);
    pet.setLevel(8);
    expect(pet.maxHealth()).toBeCloseTo(fullMax * F.WeakFactor, 6);
    expect(w.fallen.attackScale(pet)).toBe(F.WeakFactor);
    pet.setLevel(1);
    const wild = w.add(2, 4.4, 0, 1);
    expect(w.orders.damageAgainst(pet, wild)).toBeCloseTo(dmg * F.WeakFactor, 6);
    expect(w.fallen.note(pet)).toMatch(/Weakened \(−20% health and attack\) · 2\.0 days left/);
    // Save mid-weakness.
    w.advance(DAY);
    const saved = w.fallen.toSave();
    expect(saved.w[pet.index]).toBeCloseTo((F.WeakDays - 1) * DAY, 6);
    w.advance(F.WeakDays * DAY);
    w.fallen.tick();
    expect(w.fallen.isWeak(pet)).toBe(false);
    expect(w.notes.join()).toMatch(/has its strength back/);
    const w2 = world();
    const pet2 = w2.add(1, 4, 0, 3, true);
    w2.fallen.restore(saved);
    expect(w2.fallen.isWeak(pet2)).toBe(true);
  });

  it('a fallen body survives a save; the tree can absorb a wild creature body as before', () => {
    const w = world();
    const pet = w.add(1, 4, 0, 5, true);
    const wild = w.add(2, 6, 0, 2);
    pet.applyDamage(1e6, true);
    wild.applyDamage(1e6, true);
    expect(w.fallen.isFallen(wild)).toBe(false);
    expect(wild.locked?.()).toBe('');
    w.advance(DAY);
    const saved = w.fallen.toSave();
    expect(saved.f[pet.index]).toEqual({ lv: 5, left: (F.BodyDays - 1) * DAY });
    const w2 = world();
    const pet2 = w2.add(1, 4, 0, 5, true);
    pet2.applyDamage(1e6, true);
    w2.fallen.restore(saved);
    w2.fallen.tick();
    expect(pet2.expiresIn()).toBeCloseTo((F.BodyDays - 1) * DAY, 6);
    w2.essence.add(F.ReviveEssence);
    expect(w2.fallen.revive(pet2).ok).toBe(true);
    expect(pet2.getLevel()).toBe(4);
  });
});
