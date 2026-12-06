// AreaBosses with a fake population: a spared boss that trusts the tree is peaceful (and so are its followers)
// until hurt; reigning bosses gain levels with play time, up to a cap, and that survives a save.
import { describe, expect, it } from 'vitest';
import { AREA_LIFE } from '../../src/data/areaLifeTypes';
import { WORLD } from '../../src/data/worldTypes';
import { compileAreas } from '../../src/world/terrain/areas';
import { AreaBosses, type AreaBossHost } from '../../src/game/areaBosses';
import type { AreaPopulation, AreaSlot } from '../../src/world/areaLife/areaPopulation';
import type { Interactable } from '../../src/game/interactable';

// A creature with just what AreaBosses reads.
function fakeIt(index: number) {
  let consumed = true;
  let level = 1;
  let health = 10;
  const max = () => 10 + level;
  return {
    index,
    isAvailable: () => !consumed,
    isCreatureForm: () => true,
    isConsumed: () => consumed,
    consume: () => (consumed = true),
    getLevel: () => level,
    setLevel: (l: number) => {
      const f = health / max();
      level = l;
      health = f * max();
    },
    getHealth: () => health,
    maxHealth: max,
    healBy: (n: number) => (health = Math.min(max(), health + n)),
    levelDef: () => ({ MinLevel: 5, MaxLevel: 5 }),
    place(l: number) {
      consumed = false;
      level = l;
      health = max();
    },
  };
}

function world() {
  const area = compileAreas(WORLD.Areas).find((a) => a.t.Id === 'mire')!;
  const kind = AREA_LIFE.Kinds.find((k) => k.Area === 'mire')!;
  const slots: AreaSlot[] = [];
  const mk = (role: AreaSlot['role'], n: number) =>
    Array.from({ length: n }, () => {
      const s = { index: 100000 + slots.length, role, kind, area, creature: null, definitionId: '', it: fakeIt(100000 + slots.length) } as unknown as AreaSlot;
      slots.push(s);
      return s;
    });
  const group = { kind, area, bosses: mk('boss', 2), wild: mk('wild', 2), followers: mk('follower', 40) };
  const pop = {
    groups: [group],
    slots,
    slot: (i: number) => slots.find((s) => s.index === i),
    place: (s: AreaSlot, _x: number, _z: number, level: number) => (s.it as unknown as ReturnType<typeof fakeIt>).place(level),
    setHome: () => {},
    home: () => ({ x: 0, y: 0, z: 0 }),
  } as unknown as AreaPopulation;
  const trust = new Map<number, number>();
  const bonded = new Set<number>();
  const notes: string[] = [];
  const host: AreaBossHost = {
    rand: () => 0.5,
    dry: () => true,
    isFriendly: (x) => bonded.has(x.index),
    befriend: (x) => bonded.add(x.index),
    here: () => null,
    notify: (t) => notes.push(t),
    trust: (x) => trust.get(x.index) ?? 0,
    forgetTrust: (x) => trust.delete(x.index),
  };
  const b = new AreaBosses(AREA_LIFE, pop, host);
  b.start();
  b.update(0); // the first boss rises at once
  const boss = b.reigning('mire')!.it as Interactable;
  return { b, boss, trust, notes, followers: () => b.following(boss) };
}

describe('area bosses: peace and growth', () => {
  it('a spared boss with trust and its followers are peaceful until one of them is hurt', () => {
    const { b, boss, trust, notes, followers } = world();
    const f = followers()[0];
    expect(b.peaceful(boss)).toBe(false); // not spared
    b.spare(boss);
    expect(b.peaceful(boss)).toBe(false); // spared but no trust yet
    trust.set(boss.index, 1);
    expect(b.peaceful(boss)).toBe(true);
    expect(b.peaceful(f)).toBe(true);
    b.hurt(f); // attacking a follower breaks it too
    expect(trust.get(boss.index)).toBeUndefined();
    expect(b.peaceful(boss)).toBe(false);
    expect(b.wasSpared(boss)).toBe(false);
    expect(b.trustBlock(boss)).toMatch(/spare it/);
    expect(notes.at(-1)).toMatch(/turn on you/);
  });

  it('a reigning boss gains a level every LevelUpMinutes of play, no cap by default (a tuned MaxGrowthLevels stops it), kept in the save', () => {
    const { b, boss } = world();
    const every = AREA_LIFE.Boss.LevelUpMinutes * 60;
    const lv = boss.getLevel();
    b.update(every - 1);
    expect(boss.getLevel()).toBe(lv);
    expect(b.levelUpIn('mire')).toBeCloseTo(1, 6);
    b.update(1);
    expect(boss.getLevel()).toBe(lv + 1);
    b.update(every * 2.5);
    expect(boss.getLevel()).toBe(lv + 3);
    const save = b.toSave();
    expect(save.grown![boss.index]).toBe(3);
    expect(AREA_LIFE.Boss.MaxGrowthLevels).toBeUndefined();
    b.update(every * 100);
    expect(boss.getLevel()).toBe(lv + 103);
    expect(b.levelUpIn('mire')).toBeLessThan(Infinity);
    const B = AREA_LIFE.Boss as { MaxGrowthLevels?: number };
    B.MaxGrowthLevels = 110;
    try {
      b.update(every * 50);
      expect(boss.getLevel()).toBe(lv + 110);
      expect(b.levelUpIn('mire')).toBe(Infinity);
    } finally {
      delete B.MaxGrowthLevels;
    }
  });
});

describe('area bosses: new followers over time', () => {
  const every = AREA_LIFE.Boss.FollowerSpawnMinutes * 60;

  it('a reigning boss gains one follower every FollowerSpawnMinutes, and replaces the ones that die', () => {
    const { b, followers } = world();
    const n = followers().length;
    expect(n).toBeGreaterThan(0);
    b.update(every - 1);
    expect(followers().length).toBe(n);
    expect(b.followerIn('mire')).toBeCloseTo(1, 6);
    b.update(1);
    expect(followers().length).toBe(n + 1);
    // Two die: the count drops, and they come back one period apart.
    for (const f of followers().slice(0, 2)) f.consume();
    b.update(0);
    expect(followers().length).toBe(n - 1);
    b.update(every);
    expect(followers().length).toBe(n);
    b.update(every);
    expect(followers().length).toBe(n + 1);
  });

  it('stops when no follower slot is free (the fake area has 40; MaxFollowers is checked by the same rule)', () => {
    const { b, followers } = world();
    b.update(every * 100);
    expect(followers().length).toBe(Math.min(40, AREA_LIFE.Boss.MaxFollowers));
    expect(b.followerIn('mire')).toBe(Infinity);
    // One dies: a slot is free again and the clock starts from a full period.
    followers()[0].consume();
    b.update(0);
    expect(b.followerIn('mire')).toBeCloseTo(every, 6);
  });

  it('a spared, trusting boss still gains followers, and they are peaceful too', () => {
    const { b, boss, trust, followers } = world();
    b.spare(boss);
    trust.set(boss.index, 1);
    const n = followers().length;
    b.update(every);
    expect(followers().length).toBe(n + 1);
    expect(followers().every((f) => b.peaceful(f))).toBe(true);
  });

  it('after the boss is killed nothing spawns until the next boss rises; the clock is saved', () => {
    const { b, boss, followers } = world();
    b.update(every / 2);
    expect(b.toSave().spawnIn!.mire).toBeCloseTo(every / 2, 6);
    const before = followers().length;
    b.endReign(boss); // what Kill and Tame both do first (the fake has no body to damage)
    expect(b.reigning('mire')).toBeNull();
    expect(b.followerIn('mire')).toBe(Infinity);
    b.update(AREA_LIFE.Boss.SpawnMinutes * 60 - 1); // just before the next boss
    expect(b.reigning('mire')).toBeNull();
    expect(b.toSave().spawnIn!.mire).toBeUndefined();
    expect(before).toBeGreaterThan(0);
  });
});
