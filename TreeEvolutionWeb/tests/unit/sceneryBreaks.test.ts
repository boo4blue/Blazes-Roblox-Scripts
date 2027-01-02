import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SceneryBreaks, type SceneryItem } from '../../src/game/surface/sceneryBreaks';
import { GROWTH } from '../../src/data/growthTypes';
import type { Limb } from '../../src/game/growth/limb';

const T = GROWTH.SceneryBreak;
const items: SceneryItem[] = [
  { kind: 'tree', x: 10, y: 0, z: 0, size: 12, leafy: true },
  { kind: 'rock', x: -10, y: 0, z: 0, size: 2 },
  { kind: 'giant', x: 0, y: 0, z: 30, size: 40, leafy: true },
];
const find = (x0: number, x1: number, z0: number, z1: number) => items.filter((i) => i.x >= x0 && i.x <= x1 && i.z >= z0 && i.z <= z1);
const limb = (id: number, tip: THREE.Vector3): Limb => ({ id, withered: false, tip: () => tip.clone(), points: [new THREE.Vector3(0, 0, 0), tip.clone()] }) as unknown as Limb;

describe('breaking scenery (digging overhaul phase E)', () => {
  it('a tip on a trunk breaks the tree; one in its crown or beside it does not', () => {
    const s = new SceneryBreaks(T, find);
    s.update([limb(1, new THREE.Vector3(10, 12 * T.TrunkTop + 1, 0))]); // in the crown
    s.update([limb(2, new THREE.Vector3(12, 2, 0))]); // 2 m to the side
    expect(s.broken.size).toBe(0);
    s.update([limb(3, new THREE.Vector3(10.5, 2, 0))]);
    expect(s.isBroken('tree', 10, 0)).toBe(true);
    const b = s.takeBreaks();
    expect(b.length).toBe(1);
    expect(b[0].item.kind).toBe('tree');
    expect(s.takeBreaks().length).toBe(0);
  });

  it('a root just under a tree undermines it; a deep one does not', () => {
    const s = new SceneryBreaks(T, find);
    s.update([limb(1, new THREE.Vector3(10, -T.UndermineDepth - 0.5, 0))]);
    expect(s.broken.size).toBe(0);
    s.update([limb(1, new THREE.Vector3(10.2, -T.UndermineDepth + 0.3, 0))]);
    expect(s.isBroken('tree', 10, 0)).toBe(true);
  });

  it('rocks break on touch; a skill strike breaks what is near and nothing far', () => {
    const s = new SceneryBreaks(T, find);
    s.update([limb(1, new THREE.Vector3(-10 + 2 * T.RockShare, 0.5, 0))]);
    expect(s.isBroken('rock', -10, 0)).toBe(true);
    const n = s.strike(1, 0, 30); // 1 m from the giant's trunk
    expect(n).toBe(1);
    expect(s.isBroken('giant', 0, 30)).toBe(true);
    expect(s.strike(10, 0, 20)).toBe(0); // nothing within reach
    expect(s.strike(1, 0, 30)).toBe(0); // already broken
  });

  it('saves and restores the broken set', () => {
    const s = new SceneryBreaks(T, find);
    s.strike(10, 0, 0);
    const w = new SceneryBreaks(T, find);
    w.restore(s.toSave());
    expect(w.isBroken('tree', 10, 0)).toBe(true);
    expect(w.takeBreaks().length).toBe(0); // restored ones stay down without falling again
    expect(new SceneryBreaks(T, find).toSave()).toBeUndefined();
  });
});
