// Bosses ruling areas for the tree (game/bossRule.ts) and their crews' autopilot (game/bossCrewAi.ts), with a
// fake population: assigning needs the area's wild boss gone; no wild boss rises in a ruled area; the crew is
// the boss's tamed followers plus one new member every CrewSpawnMinutes up to MaxCrew; the focus decides what
// is stocked; couriers carry the stock to the tree; members move between crews; it all survives a save.
import { describe, expect, it } from 'vitest';
import { AREA_LIFE } from '../../src/data/areaLifeTypes';
import { WORLD } from '../../src/data/worldTypes';
import { BOSS_RULE } from '../../src/data/bossRuleTypes';
import { compileAreas } from '../../src/world/terrain/areas';
import { AreaBosses, type AreaBossHost } from '../../src/game/areaBosses';
import { BossRule, type BossRuleHost } from '../../src/game/bossRule';
import { BossCrewAi } from '../../src/game/bossCrewAi';
import type { AreaGroup, AreaPopulation, AreaSlot } from '../../src/world/areaLife/areaPopulation';
import type { Interactable } from '../../src/game/interactable';
import type { ResourceId } from '../../src/core/resourceLedger';

function fakeIt(index: number, name: string) {
  let consumed = true;
  let level = 1;
  let health = 10;
  let x = 0;
  let z = 0;
  const max = () => 10 + level;
  return {
    index,
    definition: { DisplayName: name },
    isAvailable: () => !consumed,
    isCreatureForm: () => true,
    isConsumed: () => consumed,
    consume: () => (consumed = true),
    getLevel: () => level,
    setLevel: (l: number) => (level = l),
    getHealth: () => health,
    maxHealth: max,
    healBy: (n: number) => (health = Math.min(max(), health + n)),
    levelDef: () => ({ MinLevel: 5, MaxLevel: 5 }),
    origin: () => [x, 0, z],
    horizontalDistanceFrom: (px: number, pz: number) => Math.hypot(x - px, z - pz),
    kill: () => {
      consumed = true;
      health = 0;
    },
    at(px: number, pz: number) {
      x = px;
      z = pz;
    },
    place(l: number, px: number, pz: number) {
      consumed = false;
      level = l;
      health = max();
      x = px;
      z = pz;
    },
  };
}
type Fake = ReturnType<typeof fakeIt>;

function world() {
  const areas = compileAreas(WORLD.Areas);
  const slots: AreaSlot[] = [];
  const groups: AreaGroup[] = [];
  for (const id of ['mire', 'glowdeep']) {
    const area = areas.find((a) => a.t.Id === id)!;
    const kind = AREA_LIFE.Kinds.find((k) => k.Area === id)!;
    const mk = (role: AreaSlot['role'], n: number) =>
      Array.from({ length: n }, () => {
        const i = 100000 + slots.length;
        const s = { index: i, role, kind, area, creature: null, definitionId: '', it: fakeIt(i, role === 'boss' ? kind.BossName : kind.Name) } as unknown as AreaSlot;
        slots.push(s);
        return s;
      });
    groups.push({ kind, area, bosses: mk('boss', 2), wild: mk('wild', 2), followers: mk('follower', 60) } as AreaGroup);
  }
  const homes = new Map<number, { x: number; z: number }>();
  const pop = {
    groups,
    slots,
    slot: (i: number) => slots.find((s) => s.index === i),
    place: (s: AreaSlot, x: number, z: number, level: number) => (s.it as unknown as Fake).place(level, x, z),
    setHome: (s: AreaSlot, x: number, z: number) => homes.set(s.index, { x, z }),
    home: () => ({ x: 0, y: 0, z: 0 }),
  } as unknown as AreaPopulation;
  const bonded = new Set<number>();
  const servants = new Set<number>();
  const orders = new Set<number>();
  const notes: string[] = [];
  const got: Partial<Record<ResourceId, number>> = {};
  let rule: BossRule | null = null;
  const abHost: AreaBossHost = {
    rand: () => 0.5,
    dry: () => true,
    isFriendly: (x) => bonded.has(x.index),
    befriend: (x) => bonded.add(x.index),
    here: () => null,
    notify: (t) => notes.push(t),
    trust: () => 0,
    forgetTrust: () => {},
    ruled: (id) => rule?.ruled(id) ?? false,
  };
  const ab = new AreaBosses(AREA_LIFE, pop, abHost);
  ab.start();
  ab.update(0); // a boss rises in each area at once
  const host: BossRuleHost = {
    groups,
    slot: (i) => pop.slot(i),
    byIndex: (i) => pop.slot(i)?.it,
    place: (s, x, z, lv) => pop.place(s, x, z, lv),
    setHome: (x, hx, hz) => homes.set(x.index, { x: hx, z: hz }),
    reigning: (id) => ab.reigning(id),
    isFriendly: (x) => bonded.has(x.index),
    befriend: (x) => bonded.add(x.index),
    isServant: (x) => servants.has(x.index),
    spiritBody: () => null,
    hasOrder: (x) => orders.has(x.index),
    clearOrder: (x) => orders.delete(x.index),
    deliver: (id, v) => {
      got[id] = (got[id] ?? 0) + v;
      return v;
    },
    rand: () => 0.5,
    dry: () => true,
    notify: (t) => notes.push(t),
  };
  rule = new BossRule(host);
  const r = rule;
  /** Tames the reigning boss of an area (its followers become the tree's, as the game does). */
  const tame = (id: string) => {
    const b = ab.reigning(id)!.it!;
    bonded.add(b.index);
    ab.endReign(b);
    return b;
  };
  return { ab, rule: r, host, groups, homes, bonded, servants, orders, notes, got, tame };
}

const minutes = (m: number) => m * 60;

describe('bosses ruling areas', () => {
  it('needs the wild boss gone, keeps wild bosses from rising, and takes its tamed followers as crew', () => {
    const w = world();
    const mireBoss = w.ab.reigning('mire')!.it!;
    w.bonded.add(mireBoss.index); // tamed but its reign has not ended yet in this test
    const glow = w.tame('glowdeep');
    expect(w.rule.assignBlock(glow, 'mire')).toBe('');
    const mireFollowers = w.ab.following(mireBoss).length;
    w.bonded.delete(mireBoss.index);
    expect(w.rule.assignBlock(glow, 'mire')).toMatch(/still reigns there/);
    const followers = w.groups[1].followers.filter((s) => w.bonded.has(s.index)).length;
    expect(followers).toBeGreaterThan(0);
    expect(w.rule.assign(glow, 'glowdeep')).toBe('');
    expect(w.rule.crewOf(glow).length).toBe(followers); // its kind's tamed followers
    expect(w.rule.ruled('glowdeep')).toBe(true);
    expect(w.homes.has(glow.index)).toBe(true);
    // No wild boss rises while it rules, however long it waits.
    w.ab.hurry();
    w.ab.update(minutes(AREA_LIFE.Boss.SpawnMinutes) * 3);
    expect(w.ab.reigning('glowdeep')).toBeNull();
    // A second boss cannot take a ruled area; leaving lets a wild boss rise again.
    expect(mireFollowers).toBeGreaterThan(0);
    w.rule.unassign(glow);
    expect(w.rule.ruled('glowdeep')).toBe(false);
    w.ab.hurry();
    w.ab.update(1);
    expect(w.ab.reigning('glowdeep')).not.toBeNull();
    expect(w.rule.crewOf(glow).length).toBe(followers); // the crew waits with it
  });

  it('gains one crew member every CrewSpawnMinutes, with no cap by default (a tuned MaxCrew still stops it)', () => {
    const w = world();
    const b = w.tame('mire');
    w.rule.assign(b, 'mire');
    const start = w.rule.crewOf(b).length;
    expect(w.rule.crewIn(b)).toBeCloseTo(minutes(BOSS_RULE.CrewSpawnMinutes));
    w.rule.update(minutes(BOSS_RULE.CrewSpawnMinutes) - 1);
    expect(w.rule.crewOf(b).length).toBe(start);
    w.rule.update(2);
    expect(w.rule.crewOf(b).length).toBe(start + 1);
    expect(BOSS_RULE.MaxCrew).toBeUndefined();
    for (let i = 0; i < 5; i++) w.rule.update(minutes(BOSS_RULE.CrewSpawnMinutes));
    expect(w.rule.crewOf(b).length).toBe(start + 6);
    const cap = start + 8;
    (BOSS_RULE as { MaxCrew?: number }).MaxCrew = cap;
    try {
      for (let i = 0; i < 20; i++) w.rule.update(minutes(BOSS_RULE.CrewSpawnMinutes));
      expect(w.rule.crewOf(b).length).toBe(cap);
      expect(w.rule.crewIn(b)).toBe(Infinity);
    } finally {
      delete (BOSS_RULE as { MaxCrew?: number }).MaxCrew;
    }
  });

  it('forages on the resources focus and sends a courier who delivers at the trunk', () => {
    const w = world();
    const b = w.tame('mire');
    w.rule.assign(b, 'mire');
    const n = w.rule.crewOf(b).length;
    const t = BOSS_RULE;
    // Just under the courier threshold: nothing is sent yet.
    const toShip = (t.Courier.ShipAt / (n * t.Gather.PerMemberPerMinute)) * 60;
    w.rule.update(toShip * 0.9);
    expect(w.rule.courier(b)).toBeNull();
    w.rule.update(toShip * 0.2);
    const c = w.rule.courier(b)!;
    expect(c).not.toBeNull();
    const load = Object.values(c.load).reduce((a, v) => a + (v ?? 0), 0);
    expect(load).toBeGreaterThanOrEqual(t.Courier.ShipAt);
    expect(w.rule.arrive(b)).toBeCloseTo(load);
    expect(Object.values(w.got).reduce((a, v) => a + (v ?? 0), 0)).toBeCloseTo(load);
    expect(w.rule.courier(b)!.phase).toBe('back');
    w.rule.back(b);
    expect(w.rule.courier(b)).toBeNull();
  });

  it('hunting stocks hauls only from kills; a stuck courier still delivers after MaxMinutes', () => {
    const w = world();
    const b = w.tame('mire');
    w.rule.assign(b, 'mire');
    w.rule.setFocus(b, 'hunt');
    w.rule.update(60);
    expect(Object.keys(w.rule.stockOf(b)).length).toBe(0); // no foraging
    w.rule.addHaul(b, 10);
    const each = (BOSS_RULE.Hunt.HaulPerKill + BOSS_RULE.Hunt.HaulPerKillLevel * 10) / BOSS_RULE.Hunt.Resources.length;
    expect(w.rule.stockOf(b)[BOSS_RULE.Hunt.Resources[0]]).toBeCloseTo(each);
    w.rule.update(minutes(BOSS_RULE.Courier.ShipMinutes)); // any stock goes after ShipMinutes
    expect(w.rule.courier(b)?.phase).toBe('go');
    w.rule.update(minutes(BOSS_RULE.Courier.MaxMinutes) + 1);
    expect(w.rule.courier(b)).toBeNull();
    expect(Object.values(w.got).reduce((a, v) => a + (v ?? 0), 0)).toBeCloseTo(each * BOSS_RULE.Hunt.Resources.length);
  });

  it('moves members between crews, refuses bosses, and frees the crew when its boss dies', () => {
    const w = world();
    const a = w.tame('mire');
    const g = w.tame('glowdeep');
    w.rule.assign(a, 'mire');
    w.rule.assign(g, 'glowdeep');
    const m = w.rule.crewOf(a)[0];
    w.orders.add(m.index);
    expect(w.rule.joinBlock(g, a)).toMatch(/cannot serve/);
    expect(w.rule.join(g, m)).toBe('');
    expect(w.orders.has(m.index)).toBe(false); // the boss runs it now
    expect(w.rule.bossOf(m)).toBe(g);
    expect(w.rule.crewOf(a).includes(m)).toBe(false);
    expect(w.rule.join(g, m)).toMatch(/already/);
    w.rule.leave(m);
    expect(w.rule.bossOf(m)).toBeNull();
    (g as unknown as Fake).kill();
    w.rule.update(1);
    expect(w.rule.ruled('glowdeep')).toBe(false);
    expect(w.rule.rule(g)).toBeUndefined();
    expect(w.notes.some((n) => /is gone/.test(n))).toBe(true);
  });

  it('survives a save', () => {
    const w = world();
    const b = w.tame('mire');
    w.rule.assign(b, 'mire');
    w.rule.setFocus(b, 'defend');
    w.rule.addHaul(b, 3);
    w.rule.update(30);
    const save = JSON.parse(JSON.stringify(w.rule.toSave()));
    const crew = w.rule.crewOf(b).map((x) => x.index);
    const again = new BossRule(w.host);
    again.restore(save);
    expect(again.ruled('mire')).toBe(true);
    expect(again.focus(b)).toBe('defend');
    expect(again.crewOf(b).map((x) => x.index)).toEqual(crew);
    expect(again.crewIn(b)).toBeCloseTo(w.rule.crewIn(b));
    expect(again.stockOf(b)).toEqual(w.rule.stockOf(b));
    again.restore([{ boss: 5, area: 'nowhere' } as never]); // junk is dropped
    expect(again.bosses().length).toBe(0);
  });
});

describe('crew autopilot', () => {
  function setup(focus: 'gather' | 'hunt' | 'defend') {
    const w = world();
    const b = w.tame('mire');
    w.rule.assign(b, 'mire');
    w.rule.setFocus(b, focus);
    const m = w.rule.crewOf(b)[0] as unknown as Fake;
    const post = w.rule.post(m as unknown as Interactable)!;
    m.at(post.x, post.z);
    for (const g of w.groups) for (const s of g.wild) (s.it as unknown as Fake).kill(); // only the prey we place
    const prey = w.groups[0].wild[0].it as unknown as Fake;
    let clock = 0;
    const ai = new BossCrewAi(w.rule, {
      creatures: () => w.groups.flatMap((g) => [...g.bosses, ...g.wild, ...g.followers]).map((s) => s.it!).filter((x) => x.isAvailable()),
      canAttack: (x, c) => c !== x && !w.bonded.has(c.index),
      strike: (_x, c) => {
        (c as unknown as Fake).kill();
        return true;
      },
      reachOf: () => 1,
      arriveReach: 0.5,
      hasOrder: (x) => w.orders.has(x.index),
      area: (id) => w.groups.find((g) => g.area.t.Id === id)?.area,
      trunk: () => ({ x: 0, z: 0 }),
      now: () => (clock += 10), // time passes between looks (ThinkSeconds)
    });
    return { w, b, m, post, prey, ai };
  }

  it('hunters chase prey in the area up to their level and stock the haul', () => {
    const { w, b, m, post, prey, ai } = setup('hunt');
    prey.place(m.getLevel(), post.x + 30, post.z);
    const t = ai.task(m as unknown as Interactable, post.x, post.z)!;
    expect(t.x).toBeCloseTo(post.x + 30);
    expect(t.act(0.1, post.x + 30, post.z)).toBe(false); // the kill
    expect(Object.values(w.rule.stockOf(b)).reduce((a, v) => a + (v ?? 0), 0)).toBeGreaterThan(0);
    // Too strong: left alone (and so is anything outside its radius).
    prey.place(m.getLevel() + 5, post.x + 30, post.z);
    expect(ai.task(m as unknown as Interactable, post.x, post.z)).toBeNull();
  });

  it('defenders guard their post; resources crews only fight what comes close; orders beat the autopilot', () => {
    const d = setup('defend');
    d.prey.place(99, d.post.x + BOSS_RULE.Defend.Radius - 1, d.post.z);
    expect(d.ai.task(d.m as unknown as Interactable, d.post.x, d.post.z)).not.toBeNull();
    const g = setup('gather');
    g.prey.place(1, g.post.x + BOSS_RULE.Guard.Radius + 2, g.post.z);
    expect(g.ai.task(g.m as unknown as Interactable, g.post.x, g.post.z)).toBeNull();
    g.prey.place(1, g.post.x + BOSS_RULE.Guard.Radius - 1, g.post.z);
    expect(g.ai.task(g.m as unknown as Interactable, g.post.x, g.post.z)).not.toBeNull();
    g.w.orders.add(g.m.index);
    expect(g.ai.task(g.m as unknown as Interactable, g.post.x, g.post.z)).toBeNull();
  });

  it('walks back to its post past the leash, and the courier heads for the trunk', () => {
    const { w, b, m, post, ai } = setup('gather');
    const far = ai.task(m as unknown as Interactable, post.x + BOSS_RULE.Leash + 5, post.z)!;
    expect([far.x, far.z]).toEqual([post.x, post.z]);
    w.rule.addHaul(b, 50);
    w.rule.update(1);
    const c = w.rule.courier(b)!;
    const courier = w.rule.crewOf(b).find((x) => x.index === c.index)!;
    const go = ai.task(courier, post.x, post.z)!;
    expect([go.x, go.z]).toEqual([0, 0]);
    go.act(0, 0, 0);
    expect(w.rule.courier(b)!.phase).toBe('back');
  });
});
