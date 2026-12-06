// Step 6c: creature Stamina / Mana and abilities (unlocks, costs, the tree's Mana while possessed,
// effects, creatures choosing abilities on their own).
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST, type AbilityId } from '../../src/data/beastTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { CreatureEnergy } from '../../src/game/creatureEnergy';
import { CreatureAbilities } from '../../src/game/creatureAbilities';
import type { OrderKind } from '../../src/game/monsterOrders';

const data = new DataStore(tuningJson as unknown as Tuning);
const E = BEAST.Energy;
const A = BEAST.Abilities;
const def = (id: AbilityId) => A.List.find((a) => a.Id === id)!;

function world() {
  const clock = new GameClock(0.25);
  let now = 0;
  let treeMana = 0;
  let drinking = false;
  const pos = new Map<number, [number, number, number]>();
  const all: Interactable[] = [];
  const friends = new Set<number>();
  const possessed = new Set<number>();
  const fighting = new Set<number>();
  const orders = new Map<number, OrderKind>();
  const hits: { by: number; tg: number; scale: number }[] = [];
  const shoves: { it: number; dx: number; dz: number }[] = [];
  const fx: string[] = [];
  const notes: string[] = [];
  let nutrients = 0;
  let seeds = 0;
  const energy = new CreatureEnergy(E, () => drinking);
  const abilities = new CreatureAbilities(A, energy, {
    creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
    isFriendly: (x) => friends.has(x.index),
    where: (x) => {
      const p = pos.get(x.index);
      return p ? { x: p[0], y: p[1], z: p[2] } : null;
    },
    trunk: () => ({ x: 0, z: 0 }),
    now: () => now,
    isPossessed: (x) => possessed.has(x.index),
    treeMana: () => treeMana,
    spendTreeMana: (n) => {
      if (treeMana < n) return false;
      treeMana -= n;
      return true;
    },
    hit: (x, tg, scale) => {
      hits.push({ by: x.index, tg: tg.index, scale });
      return false;
    },
    shove: (x, dx, dz) => shoves.push({ it: x.index, dx, dz }),
    order: (x) => orders.get(x.index) ?? null,
    fighting: (x) => fighting.has(x.index),
    resting: () => false,
    nutrients: (n) => (nutrients += n, n),
    seed: () => (seeds++, true),
    fx: (d) => fx.push(d.Id),
    notify: (t) => notes.push(t),
    rand: () => 0, // a seed every time a friend digs
  });
  const add = (index: number, species: 'animal_hare' | 'animal_glowmoth', x: number, z: number, level: number, friendly = false) => {
    pos.set(index, [x, 0, z]);
    const it = new Interactable(index, species, data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
    all.push(it);
    it.setLevel(level);
    it.heal();
    it.untouchable = () => abilities.untouchable(it);
    if (friendly) friends.add(index);
    return it;
  };
  return {
    energy,
    abilities,
    add,
    hits,
    shoves,
    fx,
    notes,
    possessed,
    fighting,
    orders,
    advance: (s: number) => (now += s),
    setTreeMana: (m: number) => (treeMana = m),
    treeMana: () => treeMana,
    setDrinking: (d: boolean) => (drinking = d),
    nutrients: () => nutrients,
    seeds: () => seeds,
  };
}

describe('creature energy', () => {
  it('grows with level, spends all-or-nothing, refills faster at a pond and survives a save', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 5);
    expect(w.energy.maxStamina(hare)).toBeCloseTo(E.StaminaBase + E.StaminaPerLevel * 4, 6);
    expect(w.energy.maxMana(hare)).toBeCloseTo(E.ManaBase + E.ManaPerLevel * 4, 6);
    expect(w.energy.spend(hare, 1, 1000)).toBe(false); // not enough Mana: nothing is taken
    expect(w.energy.stamina(hare)).toBeCloseTo(w.energy.maxStamina(hare), 6);
    expect(w.energy.spend(hare, 2, 1)).toBe(true);
    const m = w.energy.mana(hare);
    w.energy.tick([hare], 1);
    expect(w.energy.mana(hare) - m).toBeCloseTo(E.ManaRegenPerSecond, 6);
    w.setDrinking(true);
    w.energy.tick([hare], 1);
    expect(w.energy.mana(hare) - m).toBeCloseTo(E.ManaRegenPerSecond * (1 + E.PondManaRegenFactor), 6);
    const save = JSON.parse(JSON.stringify(w.energy.toSave()));
    const w2 = world();
    const again = w2.add(1, 'animal_hare', 5, 0, 5);
    w2.energy.restore(save);
    expect(w2.energy.stamina(again)).toBeCloseTo(w.energy.stamina(hare), 6);
    expect(w2.energy.text(again)).toContain('Stamina');
  });
});

describe('creature abilities', () => {
  it('unlock by level, three per species', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 1, true);
    const moth = w.add(2, 'animal_glowmoth', -5, 0, 10, true);
    expect(w.abilities.list(hare).map((a) => a.Id)).toEqual(['kick', 'dash', 'burrow']);
    expect(w.abilities.list(moth).map((a) => a.Id)).toEqual(['glow_dust', 'soar', 'lure_light']);
    expect(w.abilities.unlocked(hare).map((a) => a.Id)).toEqual(['kick']);
    expect(w.abilities.block(hare, 'dash')).toBe(`Unlocks at Lv ${def('dash').UnlockLevel}`);
    expect(w.abilities.block(hare, 'soar')).toBe('Not its ability');
    expect(w.abilities.unlocked(moth)).toHaveLength(3);
  });

  it('Kick needs a foe in range, hits for Power, knocks it back and goes on cooldown', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 3, true);
    const wild = w.add(2, 'animal_hare', 5, 3, 3);
    expect(w.abilities.block(hare, 'kick')).toBe(`No foe within ${def('kick').Range} m`);
    w.add(3, 'animal_hare', 6, 0, 3, true); // another friend is not a foe
    expect(w.abilities.block(hare, 'kick')).toContain('No foe');
    // Move the wild one close.
    const close = w.add(4, 'animal_hare', 5, 1, 3);
    const s = w.energy.stamina(hare);
    const r = w.abilities.use(hare, 'kick');
    expect(r.ok).toBe(true);
    expect(w.hits).toEqual([{ by: 1, tg: close.index, scale: def('kick').Power }]);
    expect(w.shoves[0].it).toBe(close.index);
    expect(w.shoves[0].dz).toBeCloseTo(def('kick').Knockback, 6); // pushed straight away
    expect(w.energy.stamina(hare)).toBeCloseTo(s - def('kick').Stamina, 6);
    expect(w.abilities.block(hare, 'kick')).toMatch(/^Ready in \d+ s$/);
    w.advance(def('kick').CooldownSeconds);
    expect(w.abilities.block(hare, 'kick')).toBe('');
    expect(wild.getHealth()).toBe(wild.maxHealth());
  });

  it('a possessed friend spends its own Mana first, then the tree\'s', () => {
    const w = world();
    const moth = w.add(1, 'animal_glowmoth', 5, 0, 10, true);
    const need = def('lure_light').Mana;
    w.energy.spend(moth, 0, w.energy.maxMana(moth) - 1); // 1 Mana left
    expect(w.abilities.block(moth, 'lure_light')).toBe(`Needs ${need} Mana`);
    w.possessed.add(moth.index);
    w.setTreeMana(10);
    expect(w.abilities.block(moth, 'lure_light')).toBe('');
    expect(w.abilities.use(moth, 'lure_light').ok).toBe(true);
    expect(w.energy.mana(moth)).toBeCloseTo(0, 6);
    expect(w.treeMana()).toBeCloseTo(10 - (need - 1), 6);
  });

  it('Burrow: nothing can hit it, the body hides, and a friend digs up Nutrients and a seed', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 10, true);
    expect(w.abilities.use(hare, 'burrow').ok).toBe(true);
    expect(w.abilities.hidden(hare)).toBe(true);
    expect(w.abilities.untouchable(hare)).toBe(true);
    expect(hare.applyDamage(5, true).dealt).toBe(0);
    expect(w.abilities.block(hare, 'kick')).toBe('Underground');
    expect(w.abilities.block(hare, 'burrow')).toBe('Underground');
    w.advance(def('burrow').Seconds);
    w.abilities.tick();
    expect(w.abilities.hidden(hare)).toBe(false);
    expect(w.nutrients()).toBeCloseTo(def('burrow').Power + def('burrow').PerLevel * 10, 6);
    expect(w.seeds()).toBe(1);
    expect(w.notes.at(-1)).toContain('dug up');
  });

  it('Soar lifts and protects, Dash speeds up, Glow Dust slows foes in range', () => {
    const w = world();
    const moth = w.add(1, 'animal_glowmoth', 5, 0, 5, true);
    const hare = w.add(2, 'animal_hare', 0, 5, 5, true);
    const near = w.add(3, 'animal_hare', 6, 0, 2);
    const far = w.add(4, 'animal_hare', 5, 9, 2);
    expect(w.abilities.use(moth, 'soar').ok).toBe(true);
    expect(w.abilities.lift(moth)).toBe(def('soar').Power);
    expect(w.abilities.untouchable(moth)).toBe(true);
    expect(w.abilities.use(hare, 'dash').ok).toBe(true);
    expect(w.abilities.speed(hare)).toBe(def('dash').Power);
    expect(w.abilities.status(hare)).toBe('Dashing');
    expect(w.abilities.use(moth, 'glow_dust').ok).toBe(true);
    expect(w.abilities.speed(near)).toBe(def('glow_dust').Power);
    expect(w.abilities.speed(far)).toBe(1);
    w.advance(def('soar').Seconds);
    w.abilities.tick();
    expect(w.abilities.lift(moth)).toBe(0);
    expect(w.abilities.speed(near)).toBe(1);
  });

  it('creatures choose abilities: a hurt wild hare burrows away, a fighting friend kicks', () => {
    const w = world();
    const pet = w.add(1, 'animal_hare', 5, 0, 10, true);
    const wild = w.add(2, 'animal_hare', 5, 1, 10);
    while (wild.getHealth() > wild.maxHealth() * 0.3) wild.applyDamage(1, true); // defence cuts big hits
    w.fighting.add(pet.index);
    w.advance(A.ThinkSeconds);
    w.abilities.tick();
    expect(w.hits).toEqual([{ by: pet.index, tg: wild.index, scale: def('kick').Power }]); // the pet thinks first
    expect(w.abilities.hidden(wild)).toBe(true); // then the hurt wild hare escapes underground
    expect(w.abilities.block(pet, 'kick')).toMatch(/^Ready in/);
  });

  it('Lure Light draws creatures of the other side, not friends with an order', () => {
    const w = world();
    const moth = w.add(1, 'animal_glowmoth', 0, 0, 10, true);
    const wild = w.add(2, 'animal_hare', 6, 0, 3);
    const pet = w.add(3, 'animal_hare', 4, 0, 3, true);
    expect(w.abilities.lureFor(wild, 6, 0)).toBeNull();
    w.abilities.use(moth, 'lure_light');
    expect(w.abilities.lureFor(wild, 6, 0)).toEqual({ x: 0, z: 0 });
    expect(w.abilities.lureFor(pet, 4, 0)).toBeNull(); // same side
    expect(w.abilities.lureFor(wild, 0.5, 0)).toBeNull(); // already there
    const wildMoth = w.add(4, 'animal_glowmoth', 20, 0, 10);
    w.abilities.use(wildMoth, 'lure_light');
    w.orders.set(pet.index, 'guard');
    expect(w.abilities.lureFor(pet, 14, 0)).toBeNull(); // its order steers it
    w.orders.delete(pet.index);
    expect(w.abilities.lureFor(pet, 14, 0)).toEqual({ x: 20, z: 0 });
  });
});
