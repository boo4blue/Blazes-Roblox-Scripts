import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GroundDamage } from '../../src/game/surface/groundDamage';
import { GROWTH } from '../../src/data/growthTypes';
import type { Limb } from '../../src/game/growth/limb';

const T = GROWTH.GroundDamage;
const ground = () => 0;
const tipLimb = (id: number, kind: string, p: THREE.Vector3) => ({ id, kind, withered: false, tip: () => p }) as unknown as Limb;

describe('ground damage (digging overhaul phase D)', () => {
  it('a tip moving along the ground scars it; high up it does not', () => {
    const g = new GroundDamage(T, new THREE.Vector3(), 20, ground);
    const p = new THREE.Vector3(5, 0.1, 5);
    const l = tipLimb(1, 'branch', p);
    for (let k = 0; k < 10; k++) {
      p.x = 5 + k * 0.2;
      g.update([l]);
    }
    expect(g.isScarred(6, 5)).toBe(true);
    expect(g.isHole(6, 5)).toBe(false);
    const high = new THREE.Vector3(-5, 2, -5);
    g.update([tipLimb(2, 'branch', high)]);
    expect(g.isScarred(-5, -5)).toBe(false);
  });

  it('a shallow root tip breaks through, but not near the trunk', () => {
    const g = new GroundDamage(T, new THREE.Vector3(), 20, ground);
    g.update([tipLimb(1, 'root', new THREE.Vector3(6, -0.3, 0))]);
    expect(g.isHole(6, 0)).toBe(true);
    expect(g.isScarred(6 + T.HoleRadius + 0.1, 0)).toBe(true); // torn rim
    g.update([tipLimb(2, 'root', new THREE.Vector3(1, -0.3, 0))]);
    expect(g.isHole(1, 0)).toBe(false);
    g.update([tipLimb(3, 'root', new THREE.Vector3(-6, -2, 0))]); // deep: no damage
    expect(g.isScarred(-6, 0)).toBe(false);
  });

  it('skill strikes scar, and the damage saves and restores', () => {
    const g = new GroundDamage(T, new THREE.Vector3(), 20, ground);
    g.strike(-3, 4);
    g.holeAt(7, 7, 0.5);
    expect(g.isScarred(-3 + T.SkillScarRadius * 0.8, 4)).toBe(true);
    const h = new GroundDamage(T, new THREE.Vector3(), 20, ground);
    h.restore(g.toSave());
    expect(h.isScarred(-3, 4)).toBe(true);
    expect(h.isHole(7, 7)).toBe(true);
    expect(h.holeCells).toBe(g.holeCells);
    expect(new GroundDamage(T, new THREE.Vector3(), 20, ground).toSave()).toBeUndefined();
  });
});
