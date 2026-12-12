// Friend skill tree: points per level, stats, early unlocks, ranks, branch nodes, Auto by species, wild
// creatures spending at random, refunds (level loss, Reset, a new friend) and the save.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { BEAST, type AbilityId } from '../../src/data/beastTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { CreatureEnergy } from '../../src/game/creatureEnergy';
import { CreatureAbilities } from '../../src/game/creatureAbilities';
import { CreatureSkillTree } from '../../src/game/creatureSkillTree';

const data = new DataStore(tuningJson as unknown as Tuning);
const T = BEAST.SkillTree;
const A = BEAST.Abilities;
const def = (id: AbilityId) => A.List.find((a) => a.Id === id)!;
const stat = (id: string) => T.Stats.find((s) => s.Id === id)!;
const node = (id: string) => T.Nodes.find((n) => n.Id === id)!;

function world(rand: () => number = () => 0) {
  const clock = new GameClock(0.25);
  let now = 0;
  const pos = new Map<number, [number, number, number]>();
  const all: Interactable[] = [];
  const friends = new Set<number>();
  const hits: { by: number; tg: number; scale: number }[] = [];
  const stuns: { tg: number; s: number }[] = [];
  let abilities: CreatureAbilities;
  const tree = new CreatureSkillTree(T, { isFriendly: (x) => friends.has(x.index), abilities: (x) => abilities.list(x), rand });
  const energy = new CreatureEnergy(BEAST.Energy, () => false, (x) => ({ stamina: tree.flat(x, 'stamina'), mana: tree.flat(x, 'mana') }));
  abilities = new CreatureAbilities(A, energy, {
    creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
    isFriendly: (x) => friends.has(x.index),
    where: (x) => {
      const p = pos.get(x.index);
      return p ? { x: p[0], y: p[1], z: p[2] } : null;
    },
    trunk: () => ({ x: 0, z: 0 }),
    now: () => now,
    isPossessed: () => false,
    treeMana: () => 0,
    spendTreeMana: () => false,
    hit: (x, tg, scale) => {
      hits.push({ by: x.index, tg: tg.index, scale });
      return false;
    },
    shove: () => {},
    order: () => null,
    fighting: () => false,
    resting: () => false,
    nutrients: (n) => n,
    seed: () => true,
    fx: () => {},
    notify: () => {},
    rand: () => 0,
    stun: (x, s) => stuns.push({ tg: x.index, s }),
  });
  abilities.attachTree(T, tree);
  const add = (index: number, species: 'animal_hare' | 'animal_glowmoth', x: number, z: number, level: number, friendly = false) => {
    pos.set(index, [x, 0, z]);
    const it = new Interactable(index, species, data, clock, () => pos.get(index)!, 0.5, () => pos.get(index)!, 0.3, () => 0);
    all.push(it);
    it.setLevel(level);
    it.heal();
    it.statScale = () => ({ health: tree.scale(it, 'health'), defense: tree.scale(it, 'defense'), speed: tree.scale(it, 'speed') });
    if (friendly) friends.add(index);
    return it;
  };
  return { tree, energy, abilities, add, all, friends, hits, stuns, advance: (s: number) => (now += s), now: () => now };
}

describe('friend skill tree', () => {
  it('earns a point per level above 1 and spends them on stats that change the creature', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 4, true);
    expect(w.tree.earned(hare)).toBe(3 * T.PointsPerLevel);
    const hp = hare.stats()!.maxHealth;
    const speed = hare.stats()!.speed;
    const def0 = hare.stats()!.defense;
    const sta = w.energy.maxStamina(hare);
    expect(w.tree.spend(hare, 'stat:health')).toBe(true);
    expect(w.tree.spend(hare, 'stat:speed')).toBe(true);
    expect(w.tree.spend(hare, 'stat:stamina')).toBe(true);
    expect(w.tree.points(hare)).toBe(0);
    expect(w.tree.block(hare, 'stat:defense')).toBe('Needs 1 point');
    expect(w.tree.spend(hare, 'stat:defense')).toBe(false);
    expect(hare.stats()!.maxHealth).toBeCloseTo(hp * (1 + stat('health').PerPoint), 6);
    expect(hare.stats()!.speed).toBeCloseTo(speed * (1 + stat('speed').PerPoint), 6);
    expect(hare.stats()!.defense).toBeCloseTo(def0, 6);
    expect(w.energy.maxStamina(hare)).toBeCloseTo(sta + stat('stamina').PerPoint, 6);
    expect(w.tree.statText(hare, 'health')).toBe(`+${Math.round(stat('health').PerPoint * 100)}%`);
  });

  it('Defense points shrink the damage it takes (1 − defense) / scale', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 3, true);
    const d0 = hare.stats()!.defense;
    w.tree.spend(hare, 'stat:defense');
    w.tree.spend(hare, 'stat:defense');
    expect(1 - hare.stats()!.defense).toBeCloseTo((1 - d0) / (1 + 2 * stat('defense').PerPoint), 6);
  });

  it('unlocks an ability early for points, then ranks it up: stronger, longer, cheaper', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 4, true); // 3 points, Dash is Lv 5
    const dash = def('dash');
    expect(w.abilities.isUnlocked(hare, dash)).toBe(false);
    expect(w.tree.block(hare, 'rank:dash')).toBe('Unlock it first');
    expect(w.tree.cost(hare, 'unlock:dash')).toBe(T.EarlyUnlockPoints['5']);
    expect(w.tree.spend(hare, 'unlock:dash')).toBe(true);
    expect(w.abilities.isUnlocked(hare, dash)).toBe(true);
    expect(w.abilities.block(hare, 'dash')).toBe('');
    expect(w.tree.block(hare, 'unlock:burrow')).toBe(`Needs ${T.EarlyUnlockPoints['10']} points`);

    hare.setLevel(9); // 8 earned, 3 spent
    for (let k = 0; k < 3; k++) expect(w.tree.spend(hare, 'rank:kick')).toBe(true);
    const kick = def('kick');
    expect(w.abilities.rank(hare, 'kick')).toBe(3);
    expect(w.abilities.power(hare, kick)).toBeCloseTo(kick.Power + 3 * T.RankPower.kick, 6);
    expect(w.abilities.cost(hare, kick).stamina).toBeCloseTo(kick.Stamina * (1 - 3 * T.RankCostStep), 6);
    w.tree.spend(hare, 'rank:dash');
    expect(w.abilities.seconds(hare, dash)).toBeCloseTo(dash.Seconds * (1 + T.RankSecondsStep), 6);
    expect(w.abilities.detail(kick, hare)).toContain(`${Math.round(kick.Stamina * (1 - 3 * T.RankCostStep) * 10) / 10} Stamina`);
  });

  it('costs never fall below MinCostFraction; ranks have no cap by default (a tuned MaxRank stops them)', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 40, true);
    expect(T.MaxRank).toBeUndefined();
    const n = 30;
    for (let k = 0; k < n; k++) expect(w.tree.spend(hare, 'rank:kick')).toBe(true);
    expect(w.tree.block(hare, 'rank:kick')).not.toBe('Max rank');
    expect(w.abilities.cost(hare, def('kick')).stamina).toBeCloseTo(def('kick').Stamina * Math.max(T.MinCostFraction, 1 - n * T.RankCostStep), 6);
    const t = T as { MaxRank?: number };
    t.MaxRank = n;
    try {
      expect(w.tree.block(hare, 'rank:kick')).toBe('Max rank');
    } finally {
      delete t.MaxRank;
    }
  });

  it('branch nodes need their rank, then Double Kick hits twice and Stunning Kick stuns', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 20, true);
    const foe = w.add(2, 'animal_hare', 5, 1, 3);
    expect(w.tree.block(hare, 'node:double_kick')).toBe(`Needs Kick rank ${node('double_kick').NeedRank}`);
    for (let k = 0; k < node('double_kick').NeedRank; k++) w.tree.spend(hare, 'rank:kick');
    expect(w.tree.spend(hare, 'node:double_kick')).toBe(true);
    expect(w.tree.spend(hare, 'node:stunning_kick')).toBe(true);
    expect(w.tree.block(hare, 'node:double_kick')).toBe('Learned');
    expect(w.tree.spent(hare)).toBe(node('double_kick').NeedRank + node('double_kick').Cost + node('stunning_kick').Cost);
    const r = w.abilities.use(hare, 'kick');
    expect(r.ok).toBe(true);
    const p = w.abilities.power(hare, def('kick'));
    expect(w.hits).toEqual([
      { by: 1, tg: foe.index, scale: p },
      { by: 1, tg: foe.index, scale: p * node('double_kick').Value },
    ]);
    expect(w.stuns).toEqual([{ tg: foe.index, s: node('stunning_kick').Value }]);
    expect(r.message).toContain('twice');
  });

  it('Glow Dust nodes: Heavy Dust slows more, Sleep Dust puts foes to sleep', () => {
    const w = world();
    const moth = w.add(1, 'animal_glowmoth', 5, 0, 20, true);
    const foe = w.add(2, 'animal_hare', 5, 1, 3);
    for (let k = 0; k < 6; k++) w.tree.spend(moth, 'rank:glow_dust');
    const plain = w.abilities.power(moth, def('glow_dust'));
    w.tree.spend(moth, 'node:heavy_dust');
    w.tree.spend(moth, 'node:sleep_dust');
    expect(w.abilities.power(moth, def('glow_dust'))).toBeCloseTo(Math.max(0.1, plain * node('heavy_dust').Value), 6);
    expect(w.abilities.use(moth, 'glow_dust').message).toContain('asleep');
    expect(w.stuns).toEqual([{ tg: foe.index, s: node('sleep_dust').Value }]);
  });

  it('losing levels refunds the newest spends first; Reset refunds everything', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 6, true); // 5 points
    for (const k of ['stat:attack', 'rank:kick', 'rank:kick', 'stat:speed', 'stat:health']) expect(w.tree.spend(hare, k)).toBe(true);
    hare.setLevel(3); // 2 points
    w.tree.tick(w.all, 1);
    expect(w.tree.toSave()[1].l).toEqual(['stat:attack', 'rank:kick']);
    w.tree.reset(hare);
    expect(w.tree.spent(hare)).toBe(0);
    expect(w.tree.points(hare)).toBe(2);
  });

  it('Auto spends a friend’s points by its species list; friends without Auto keep theirs', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 6, true);
    const other = w.add(2, 'animal_hare', 8, 0, 6, true);
    w.tree.tick(w.all, 1);
    expect(w.tree.points(other)).toBe(5);
    w.tree.setAuto(hare, true);
    expect(w.tree.points(hare)).toBe(0);
    expect(w.tree.toSave()[1].l).toEqual(['stat:attack', 'rank:kick', 'stat:speed', 'rank:kick', 'stat:health']);
    hare.setLevel(7);
    w.tree.tick(w.all, 1 + T.AutoSeconds);
    expect(w.tree.points(hare)).toBe(0);
  });

  it('wild creatures spend at random; a new friend gets those points back', () => {
    const w = world(() => 0.99);
    const wild = w.add(1, 'animal_hare', 5, 0, 8);
    w.tree.tick(w.all, 1);
    expect(w.tree.spent(wild)).toBe(7);
    expect(w.tree.points(wild)).toBe(0);
    w.friends.add(1);
    w.tree.tick(w.all, 1 + T.AutoSeconds);
    expect(w.tree.spent(wild)).toBe(0);
    expect(w.tree.points(wild)).toBe(7);
  });

  it('survives a save, with Auto and the wild flag', () => {
    const w = world();
    const hare = w.add(1, 'animal_hare', 5, 0, 6, true);
    w.tree.spend(hare, 'stat:mana');
    w.tree.setAuto(hare, true);
    const wild = w.add(2, 'animal_hare', 8, 0, 3);
    w.tree.tick(w.all, 1);
    const save = JSON.parse(JSON.stringify(w.tree.toSave()));
    const w2 = world();
    const again = w2.add(1, 'animal_hare', 5, 0, 6, true);
    const wild2 = w2.add(2, 'animal_hare', 8, 0, 3);
    w2.tree.restore(save);
    expect(w2.tree.toSave()).toEqual(save);
    expect(w2.tree.isAuto(again)).toBe(true);
    expect(w2.tree.spent(wild2)).toBe(w.tree.spent(wild));
    expect(save[2].w).toBe(true);
    w2.tree.forget(again);
    expect(w2.tree.spent(again)).toBe(0);
  });
});
