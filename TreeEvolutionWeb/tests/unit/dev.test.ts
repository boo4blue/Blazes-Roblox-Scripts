// Dev tab: spawn picking (gone first, then farthest, never locked) and Interactable.devRefresh.
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { DEV, devSections, pickSpawn, type DevHost, type SpawnCandidate } from '../../src/game/devTools';

const data = new DataStore(tuningJson as unknown as Tuning);
const c = (item: number, o: Partial<SpawnCandidate<number>>): SpawnCandidate<number> => ({ item, kind: 'a', gone: false, locked: false, x: 0, z: 0, ...o });

describe('dev spawn picking', () => {
  it('takes a gone one first, else the farthest; never a locked one or another kind', () => {
    expect(pickSpawn([c(1, { x: 1 }), c(2, { x: 50 }), c(3, { x: 2, gone: true })], 'a', 0, 0)).toBe(3);
    expect(pickSpawn([c(1, { x: 1 }), c(2, { x: 50 })], 'a', 0, 0)).toBe(2);
    expect(pickSpawn([c(1, { x: 1 }), c(2, { x: 50, locked: true }), c(3, { x: 90, kind: 'b' })], 'a', 0, 0)).toBe(1);
    expect(pickSpawn([c(1, { locked: true })], 'a', 0, 0)).toBeNull();
  });
});

describe('Interactable.devRefresh', () => {
  it('brings a dead creature back fresh at the given level', () => {
    const clock = new GameClock(0.25);
    const it0 = new Interactable(1, 'animal_hare', data, clock, () => [0, 0, 0], 0.5, () => [0, 0, 0], 0.3, () => 0);
    let respawned = 0;
    it0.events.respawned = () => respawned++;
    it0.applyDamage(1e6, true);
    expect(it0.isCreatureForm()).toBe(false); // remains now
    it0.devRefresh(12);
    expect(it0.isCreatureForm()).toBe(true);
    expect(it0.isAvailable()).toBe(true);
    expect(it0.getLevel()).toBe(12);
    expect(it0.getHealth()).toBeCloseTo(it0.maxHealth(), 6);
    expect(respawned).toBe(1);
  });
});

describe('dev sections', () => {
  it('clamps typed numbers to the limits before calling the game', () => {
    const calls: [string, number][] = [];
    const rec = (k: string) => (n: number) => {
      calls.push([k, n]);
      return k;
    };
    const host: DevHost = {
      resourceNames: () => [{ id: 'Water', name: 'Water' }],
      giveResource: (_id, n) => rec('res')(n),
      fillResources: () => 'fill',
      giveEvolution: rec('evo'),
      giveEssence: rec('ess'),
      learnAllPowers: () => '',
      learnAllSkills: () => '',
      setTier: rec('tier'),
      advanceDays: rec('days'),
      befriendSelected: () => '',
      setSelectedLevel: rec('lvl'),
      healSelected: () => '',
      summonSpirit: () => '',
      spiritLevels: rec('sp'),
      finishServant: () => '',
      spawnKinds: () => [{ id: 'animal_hare', name: 'Hare' }],
      spawn: (k, n) => rec(`spawn:${k}`)(n),
    };
    const rows = devSections(host).flatMap((s) => s.rows);
    const row = (id: string) => rows.find((r) => r.id === id)!;
    row('evolution').run(-5, '');
    row('res-Water').run(Number.NaN, '');
    row('days').run(DEV.Limits.MaxDays * 10, '');
    row('level').run(0, '');
    row('spawn').run(7.6, 'animal_hare');
    expect(calls).toEqual([
      ['evo', 0],
      ['res', 0],
      ['days', DEV.Limits.MaxDays],
      ['lvl', 1],
      ['spawn:animal_hare', 8],
    ]);
  });
});
