import { describe, expect, it } from 'vitest';
import { AREA_LIFE, animalId, areaLifeObjects, bossId, isAreaFlyer, validateAreaLife } from '../../src/data/areaLifeTypes';
import { WORLD } from '../../src/data/worldTypes';
import { compileAreas, areaDistance } from '../../src/world/terrain/areas';
import { bossTameDays, planFollowers, spotInArea } from '../../src/game/areaBosses';
import { buildAreaCreature } from '../../src/world/areaLife/areaCreatureModels';
import { SLOT } from '../../src/wasm/coreBridge';

// Deterministic [0, 1) sequence.
function seq(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const areas = compileAreas(WORLD.Areas);

describe('area life tuning', () => {
  it('has one kind per named area and builds animal, boss and remains objects', () => {
    expect(new Set(AREA_LIFE.Kinds.map((k) => k.Area))).toEqual(new Set(WORLD.Areas.map((a) => a.Id)));
    const objs = areaLifeObjects();
    expect(objs.length).toBe(AREA_LIFE.Kinds.length * 4);
    for (const k of AREA_LIFE.Kinds) {
      const animal = objs.find((o) => o.Id === animalId(k))!;
      const boss = objs.find((o) => o.Id === bossId(k))!;
      expect(objs.some((o) => o.Id === animal.RemainsId)).toBe(true);
      expect(objs.some((o) => o.Id === boss.RemainsId)).toBe(true);
      expect(boss.Level!.MinLevel).toBeGreaterThan(animal.Level!.MaxLevel); // a boss is above its followers
      expect(animal.RespawnSeconds ?? 0).toBe(0); // area life manages comebacks itself
    }
  });

  it('rejects bad numbers', () => {
    const bad = structuredClone(AREA_LIFE);
    bad.Boss.FloorFraction = 0;
    expect(() => validateAreaLife(bad)).toThrow(/FloorFraction/);
    const few = structuredClone(AREA_LIFE);
    few.FollowerSlots = few.Boss.Followers[1] - 1;
    expect(() => validateAreaLife(few)).toThrow(/FollowerSlots/);
  });

  it('knows which kinds fly', () => {
    const hawk = AREA_LIFE.Kinds.find((k) => k.Gait === 'fly')!;
    const toad = AREA_LIFE.Kinds.find((k) => k.Gait === 'hop')!;
    expect(isAreaFlyer(animalId(hawk))).toBe(true);
    expect(isAreaFlyer(bossId(hawk))).toBe(true);
    expect(isAreaFlyer(animalId(toad))).toBe(false);
  });
});

describe('area creature models', () => {
  it('builds every animal and its boss, the boss bigger, flyers with wings', () => {
    for (const k of AREA_LIFE.Kinds) {
      const a = buildAreaCreature(k, false);
      const b = buildAreaCreature(k, true);
      expect(a.slots[SLOT.surface]!.positions.length).toBeGreaterThan(0);
      expect(b.selectRadius).toBeGreaterThan(a.selectRadius);
      // The boss is a different body, not a scaled copy: more parts.
      expect(b.slots[SLOT.surface]!.positions.length + (b.slots[SLOT.emissive]?.positions.length ?? 0)).toBeGreaterThan(
        a.slots[SLOT.surface]!.positions.length + (a.slots[SLOT.emissive]?.positions.length ?? 0),
      );
      const wings = !!a.slots[SLOT.wingLeft] && !!a.slots[SLOT.wingRight];
      expect(wings).toBe(k.Gait === 'fly');
      for (const m of [a, b]) for (const s of m.slots) if (s) expect([...s.positions].every(Number.isFinite)).toBe(true);
    }
  });
});

describe('area bosses', () => {
  const mire = areas.find((a) => a.t.Id === 'mire')!;

  it('finds spots inside the area', () => {
    const r = seq(7);
    for (let i = 0; i < 50; i++) {
      const p = spotInArea(mire, 0.5, r);
      expect(areaDistance(mire, p.x, p.z)).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });

  it('places exactly n followers for every pattern', () => {
    const boss = { x: mire.cx, z: mire.cz };
    for (const pattern of ['cluster', 'pack', 'spread'] as const) {
      for (const n of [1, 7, 40]) {
        const out = planFollowers(pattern, n, boss, [3, 6], 5, seq(n), () => spotInArea(mire, 0.75, seq(n + 3)));
        expect(out.length).toBe(n);
      }
    }
  });

  it('keeps a cluster close to its boss and spreads loners out', () => {
    const boss = { x: mire.cx, z: mire.cz };
    const r = seq(3);
    const spot = () => spotInArea(mire, 0.75, r);
    const cluster = planFollowers('cluster', 20, boss, [3, 6], 5, seq(4), spot);
    const spread = planFollowers('spread', 20, boss, [3, 6], 5, seq(4), spot);
    const meanDist = (ps: { x: number; z: number }[]) => ps.reduce((s, p) => s + Math.hypot(p.x - boss.x, p.z - boss.z), 0) / ps.length;
    expect(Math.max(...cluster.map((p) => Math.hypot(p.x - boss.x, p.z - boss.z)))).toBeLessThanOrEqual(5 * Math.sqrt(20) + 1e-9);
    expect(meanDist(spread)).toBeGreaterThan(meanDist(cluster));
  });

  it('takes longer to tame the stronger the boss, up to MaxDays', () => {
    const t = AREA_LIFE.Tame;
    const weak = bossTameDays(t, 5, 1);
    const strong = bossTameDays(t, 30, 40);
    expect(weak).toBeGreaterThan(t.BaseDays);
    expect(strong).toBeGreaterThan(weak);
    expect(bossTameDays(t, 1000, 1000)).toBe(t.MaxDays);
  });
});

describe('area spots and water', () => {
  it('finds dry ground beyond a wet core', () => {
    const mire = areas.find((a) => a.t.Id === 'mire')!;
    const wet = (x: number, z: number) => Math.hypot(x - mire.cx, z - mire.cz) < Math.max(mire.rx, mire.rz) * 0.5;
    const r = seq(11);
    for (let i = 0; i < 20; i++) {
      const p = spotInArea(mire, 0.35, r, (x, z) => !wet(x, z));
      expect(wet(p.x, p.z)).toBe(false);
      expect(areaDistance(mire, p.x, p.z)).toBeLessThanOrEqual(1);
    }
  });
});
