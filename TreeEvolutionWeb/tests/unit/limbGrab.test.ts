// Grab / Carry / Drop / Choke for vines and branches (game/growth/limbGrab.ts, user 2026-12-12): the strength vs weight ×
// level rule, carrying, struggling free and a choke kill.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { GROWTH as G } from '../../src/data/growthTypes';
import { GRAB } from '../../src/data/grabTypes';
import { GameClock } from '../../src/game/clock';
import { Interactable } from '../../src/game/interactable';
import { TreeProgress } from '../../src/game/progress';
import { TreeResources } from '../../src/game/treeResources';
import type { TreeContext } from '../../src/game/actionEvaluator';
import { Evolution } from '../../src/game/evolution';
import { TreeUpgrades } from '../../src/game/upgrades';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import type { LimbWorld, SurfaceItem } from '../../src/game/growth/limbActions';
import { creatureWeight, grabActions, gripStrength, neededStrength, runGrabAction, tickGrab } from '../../src/game/growth/limbGrab';
import { NO_MODS } from '../../src/game/growth/limbUpgrades';

const data = new DataStore(tuningJson as unknown as Tuning);
const flat = () => 0;

/** A vine with a hare (level by `rand`) right at its tip; `level` = your level. */
function setup(rand: () => number, level: number) {
  const clock = new GameClock(0.25);
  const resources = new TreeResources();
  resources.configure(data.tuning.Resources);
  resources.add('NatureEnergy', 1e6);
  const evolution = new Evolution();
  const tree: TreeContext = { resources, progress: new TreeProgress(), evolution, upgrades: new TreeUpgrades(data.tuning.Upgrades), trunk: [0, 0, 0] };
  const network = new LimbNetwork(G, new THREE.Vector3(), 0.042, flat);
  const space = createSurfaceSpace(flat, 0.03, 3, () => []);
  network.mods = { ...NO_MODS };
  const vine = network.addVine(space);
  const body = new THREE.Vector3().copy(vine.tip()).add(new THREE.Vector3(0.1, 0, 0));
  const hare = new Interactable(7, 'animal_hare', data, clock, () => [body.x, body.y + 0.1, body.z], 0.12, () => [body.x, body.y, body.z], 0.1, rand);
  const root = new THREE.Object3D();
  root.position.copy(body);
  let carried: THREE.Vector3 | null = null;
  const item: SurfaceItem = {
    interactable: hare,
    root,
    home: body.clone(),
    body: {
      setCarried: (p) => {
        carried = p ? p.clone() : null;
        if (p) {
          body.copy(p);
          root.position.copy(p);
        }
      },
    },
  };
  const messages: string[] = [];
  const world = { data, growth: G, network, tree: () => tree, surfaceItems: [item], message: (m: string) => messages.push(m), treeLevel: () => level } as unknown as LimbWorld;
  return { vine, hare, world, messages, evolution, carried: () => carried, network };
}

describe('vine grab', () => {
  it('strength, weight and the level rule', () => {
    const s = setup(() => 0, 10);
    expect(gripStrength(s.vine, 0)).toBeCloseTo(GRAB.Strength.vine, 5);
    expect(gripStrength(s.vine, 0.5)).toBeCloseTo(GRAB.Strength.vine * 1.5, 5);
    expect(creatureWeight('area_wolf')).toBe(7);
    expect(creatureWeight('area_wolf_boss')).toBe(7 * GRAB.BossWeightScale);
    expect(creatureWeight('something_else')).toBe(GRAB.DefaultWeight);
    expect(neededStrength(7, 20, 10)).toBeCloseTo(14, 5);
    expect(neededStrength(1, 1, 10)).toBeCloseTo(GRAB.MinLevelRatio, 5);
  });

  it('grabs, carries the creature with the tip, chokes it to death (kill rewards)', () => {
    const s = setup(() => 0, 10); // hare L1, you L10: needs 0.25
    const view = grabActions(s.vine, s.world)[0];
    expect(view.id).toBe('creature_grab');
    expect(view.enabled).toBe(true);
    expect(runGrabAction(s.vine, 'creature_grab', s.world).ok).toBe(true);
    expect(s.vine.carrying).toBe(7);
    // The tip moves: the body comes along, hanging under it.
    s.vine.extend(new THREE.Vector3(1, 0, 0), 0.5);
    tickGrab(s.world, 0.1);
    const c = s.carried()!;
    expect(c.distanceTo(s.vine.tip())).toBeLessThan(0.5);
    expect(grabActions(s.vine, s.world).map((a) => a.id)).toEqual(['creature_drop', 'choke']);
    expect(runGrabAction(s.vine, 'choke', s.world).ok).toBe(true);
    for (let i = 0; i < 200 && s.vine.carrying !== null; i++) tickGrab(s.world, 0.1);
    expect(s.vine.carrying).toBeNull();
    expect(s.hare.isCreatureForm()).toBe(false); // remains
    expect(s.carried()).toBeNull(); // dropped
    expect(s.messages.join(' ')).toMatch(/Killed Hare Lv 1 · Evolution \+/); // the normal kill rewards
  });

  it('too heavy: greyed with both numbers, and refused', () => {
    const s = setup(() => 0.999, 1); // hare L5, you L1: needs 5, a vine has 3
    const view = grabActions(s.vine, s.world)[0];
    expect(view.enabled).toBe(false);
    expect(view.detail).toMatch(/Too heavy: needs 5\.0 grip, you have 3\.0/);
    const r = runGrabAction(s.vine, 'creature_grab', s.world);
    expect(r.ok).toBe(false);
    expect(s.vine.carrying).toBeNull();
  });

  it('a heavy catch struggles free; Drop lets go', () => {
    const s = setup(() => 0.999, 2); // hare L5, you L2: needs 2.5 of 3 → struggle ~0.21/s
    expect(runGrabAction(s.vine, 'creature_grab', s.world).ok).toBe(true);
    for (let i = 0; i < 30; i++) tickGrab(s.world, 0.1);
    expect(s.vine.carrying).toBe(7); // 3 s: not yet
    for (let i = 0; i < 40; i++) tickGrab(s.world, 0.1);
    expect(s.vine.carrying).toBeNull();
    expect(s.messages.join(' ')).toMatch(/struggles free/);
    const t = setup(() => 0, 10);
    runGrabAction(t.vine, 'creature_grab', t.world);
    expect(runGrabAction(t.vine, 'creature_drop', t.world).ok).toBe(true);
    expect(t.vine.carrying).toBeNull();
    expect(t.carried()).toBeNull();
  });
});
