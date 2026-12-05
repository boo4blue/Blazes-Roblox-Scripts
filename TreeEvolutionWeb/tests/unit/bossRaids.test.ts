// BossRaids with a fake population: an angry boss raids every Raid.EveryDays world days; a trusting one does not;
// raiders go for any friend nearby; the raid ends after DurationSeconds and the survivors go home.
import { describe, expect, it } from 'vitest';
import { AREA_LIFE } from '../../src/data/areaLifeTypes';
import { WORLD } from '../../src/data/worldTypes';
import { compileAreas } from '../../src/world/terrain/areas';
import { AreaBosses } from '../../src/game/areaBosses';
import { BossRaids, ringSpot } from '../../src/game/bossRaids';
import type { AreaPopulation, AreaSlot } from '../../src/world/areaLife/areaPopulation';
import type { Interactable } from '../../src/game/interactable';

const DAY = 100;

function world() {
  const area = compileAreas(WORLD.Areas).find((a) => a.t.Id === 'mire')!;
  const kind = AREA_LIFE.Kinds.find((k) => k.Area === 'mire')!;
  const slots: AreaSlot[] = [];
  const homes = new Map<number, { x: number; z: number }>();
  const mk = (role: AreaSlot['role'], n: number) =>
    Array.from({ length: n }, () => {
      const index = 100000 + slots.length;
      let consumed = true;
      let level = 5;
      const it = {
        index,
        isAvailable: () => !consumed,
        isCreatureForm: () => true,
        isConsumed: () => consumed,
        consume: () => (consumed = true),
        getLevel: () => level,
        setLevel: (l: number) => (level = l),
        getHealth: () => 10,
        maxHealth: () => 10,
        healBy: () => {},
        levelDef: () => ({ MinLevel: 5, MaxLevel: 5 }),
        refresh: (l: number) => {
          consumed = false;
          level = l;
        },
      };
      const creature = { moveHome: (x: number, _y: number, z: number) => homes.set(index, { x, z }), setHome: (x: number, _y: number, z: number) => homes.set(index, { x, z }), homeSpot: () => ({ ...homes.get(index)!, y: 0 }) };
      const s = { index, role, kind, area, creature, definitionId: '', it } as unknown as AreaSlot;
      slots.push(s);
      return s;
    });
  const group = { kind, area, bosses: mk('boss', 2), wild: mk('wild', 2), followers: mk('follower', 40) };
  const pop = {
    groups: [group],
    slots,
    slot: (i: number) => slots.find((s) => s.index === i),
    homeY: () => 0,
    place: (s: AreaSlot, x: number, z: number, level: number) => {
      homes.set(s.index, { x, z });
      (s.it as unknown as { refresh(l: number): void }).refresh(level);
    },
    setHome: (s: AreaSlot, x: number, z: number) => homes.set(s.index, { x, z }),
    home: (s: AreaSlot) => ({ ...homes.get(s.index)!, y: 0 }),
  } as unknown as AreaPopulation;
  const trust = new Map<number, number>();
  const bonded = new Set<number>();
  const notes: string[] = [];
  const bosses = new AreaBosses(AREA_LIFE, pop, {
    rand: () => 0.5,
    dry: () => true,
    isFriendly: (x) => bonded.has(x.index),
    befriend: (x) => bonded.add(x.index),
    here: () => null,
    notify: (t) => notes.push(t),
    trust: (x) => trust.get(x.index) ?? 0,
    forgetTrust: (x) => trust.delete(x.index),
  });
  bosses.start();
  bosses.update(0);
  const boss = bosses.reigning('mire')!.it as Interactable;
  const raids = new BossRaids(AREA_LIFE, pop, bosses, {
    rand: () => 0.3,
    trunk: () => ({ x: 0, z: 0 }),
    ok: () => true,
    daySeconds: () => DAY,
    isFriendly: (x) => bonded.has(x.index),
    notify: (t) => notes.push(t),
  });
  return { bosses, raids, boss, homes, trust, notes, bonded };
}

describe('boss raids', () => {
  it('an angry boss sends its followers to the tree every EveryDays; the survivors go home after the raid', () => {
    const { bosses, raids, boss, homes, notes } = world();
    const fol = bosses.following(boss);
    const before = new Map(fol.map((f) => [f.index, { ...homes.get(f.index)! }]));
    const every = AREA_LIFE.Raid.EveryDays * DAY;
    expect(raids.nextIn('mire')).toBe(every);
    raids.update(every - 1);
    expect(raids.active.length).toBe(0);
    raids.update(1);
    expect(raids.active.length).toBe(1);
    expect(notes.at(-1)).toMatch(/^Raid!/);
    for (const f of fol) {
      expect(raids.raider(f)).toBe(true);
      const h = homes.get(f.index)!;
      expect(Math.hypot(h.x, h.z)).toBeLessThanOrEqual(AREA_LIFE.Raid.CampRadius * 1.15 + 1e-9); // heading for camp by the trunk
    }
    expect(raids.nextIn('mire')).toBe(Infinity); // no second raid while one is on
    raids.update(AREA_LIFE.Raid.DurationSeconds);
    expect(raids.active.length).toBe(0);
    for (const f of fol) {
      expect(raids.raider(f)).toBe(false);
      expect(homes.get(f.index)).toEqual(before.get(f.index));
    }
    expect(notes.at(-1)).toMatch(/raid is over/);
  });

  it('a boss that trusts the tree does not raid (its clock waits)', () => {
    const { bosses, raids, boss, trust } = world();
    bosses.spare(boss);
    trust.set(boss.index, 1);
    expect(raids.nextIn('mire')).toBe(Infinity);
    raids.update(AREA_LIFE.Raid.EveryDays * DAY * 3);
    expect(raids.active.length).toBe(0);
  });

  it('raiders that become friends stop raiding; a save keeps the raid', () => {
    const { bosses, raids, boss, bonded } = world();
    raids.start('mire', boss);
    const fol = bosses.following(boss);
    const save = JSON.parse(JSON.stringify(raids.toSave()));
    bonded.add(fol[0].index);
    expect(raids.raider(fol[0])).toBe(false);
    raids.restore(undefined);
    expect(raids.active.length).toBe(0);
    raids.restore(save);
    expect(raids.active[0].members.length).toBe(fol.length);
  });

  it('finds ring spots around a centre', () => {
    let k = 0;
    const r = () => ((k = (k * 7 + 3) % 11), k / 11);
    for (let i = 0; i < 20; i++) {
      const p = ringSpot(10, -5, 40, r, () => true);
      const d = Math.hypot(p.x - 10, p.z + 5);
      expect(d).toBeGreaterThanOrEqual(40 * 0.85 - 1e-9);
      expect(d).toBeLessThanOrEqual(40 * 1.15 + 1e-9);
    }
  });
});
