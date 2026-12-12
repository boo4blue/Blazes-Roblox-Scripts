import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { WalkSpace } from '../../src/game/underground/walkSpace';
import { GROWTH } from '../../src/data/growthTypes';

const W = GROWTH.WalkSpace;
const ground = () => 0;
const R = 0.5; // dug radius
const FLOOR = -1.8 - R; // tunnel floor

/** Flat ground; a shaft at x = z = 0 down to a tunnel along +x at y = -1.8 (0.5 m radius); the opening over the shaft. */
function world(): WalkSpace {
  const dirt = new DirtVolume(GROWTH.Dirt, ground, -10);
  const dig = (p: THREE.Vector3) => {
    dirt.ensureSoil(p, R);
    dirt.dig(p, R);
  };
  for (let y = 0; y >= -1.8; y -= 0.15) dig(new THREE.Vector3(0, y, 0));
  for (let x = 0; x <= 6; x += 0.15) dig(new THREE.Vector3(x, -1.8, 0));
  return new WalkSpace(W, { ground, dugAir: (p) => dirt.isAir(p), opening: (x, z) => Math.hypot(x, z) < R });
}

describe('walk space (connected underground phase 1)', () => {
  const w = world();
  const small = { r: 0.2, h: 0.5 };
  const big = { r: 0.7, h: 1.6 };

  it('away from openings bodies stand on the ground; the lid holds over dug soil', () => {
    expect(w.floor(3, 0, 0)).toEqual({ y: 0, under: false, solid: false }); // over the tunnel, no opening
    expect(w.air(3, -0.1, 0)).toBe(false);
    expect(w.air(3, -1.8, 0)).toBe(true);
  });

  it('a small body drops down the opening to the tunnel floor and walks along it', () => {
    const s = w.step(new THREE.Vector3(-0.8, 0, 0), 0, 0, small.r, small.h);
    expect(s.blocked).toBe(false);
    expect(s.under).toBe(true);
    expect(s.y).toBeLessThan(FLOOR + 0.2);
    let feet = new THREE.Vector3(s.x, s.y, s.z);
    for (let i = 1; i <= 20; i++) {
      const m = w.step(feet, i * 0.2, 0, small.r, small.h);
      expect(m.blocked).toBe(false);
      feet = new THREE.Vector3(m.x, m.y, m.z);
    }
    expect(feet.x).toBeCloseTo(4, 5);
    expect(feet.y).toBeLessThan(-1.8);
    // Sideways into the dirt: a wall.
    expect(w.step(feet, 4, 0.8, small.r, small.h).blocked).toBe(true);
  });

  it('a big body does not fit: it walks across the opening on the ground', () => {
    const s = w.step(new THREE.Vector3(-0.8, 0, 0), 0, 0, big.r, big.h);
    expect(s.under).toBe(false);
    expect(s.y).toBe(0);
    expect(w.fits(3, FLOOR, 0, big.r, big.h)).toBe(false);
    expect(w.fits(3, FLOOR, 0, small.r, small.h)).toBe(true);
  });

  it('climbs back out under the opening', () => {
    const feet = new THREE.Vector3(0.2, FLOOR + 0.05, 0);
    const out = w.climbOut(feet, small.r, small.h)!;
    expect(out).not.toBeNull();
    expect(out.under).toBe(false);
    expect(out.y).toBe(0);
    // Walking under the opening does not pop a body out; far from it there is no way up through the lid.
    expect(w.step(feet, 0.1, 0, small.r, small.h).under).toBe(true);
    expect(w.climbOut(new THREE.Vector3(3, FLOOR + 0.05, 0), small.r, small.h)).toBeNull();
  });
});
