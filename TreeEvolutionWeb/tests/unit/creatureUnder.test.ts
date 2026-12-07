import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { WalkSpace } from '../../src/game/underground/walkSpace';
import { GROWTH } from '../../src/data/growthTypes';
import { CreatureUnder, type UnderWorld } from '../../src/world/creatureUnder';

const ground = () => 0;
const R = 0.5;

/** Flat ground; a shaft at the origin down to a root-sized tunnel along +x at y = -1.8; the opening over the shaft;
 *  a "cave mouth" listed at the origin too (for the flyer's visit). */
function world(): UnderWorld {
  const dirt = new DirtVolume(GROWTH.Dirt, ground, -10);
  const dig = (p: THREE.Vector3) => {
    dirt.ensureSoil(p, R);
    dirt.dig(p, R);
  };
  for (let y = 0; y >= -1.8; y -= 0.15) dig(new THREE.Vector3(0, y, 0));
  for (let x = 0; x <= 6; x += 0.15) dig(new THREE.Vector3(x, -1.8, 0));
  const walk = new WalkSpace(GROWTH.WalkSpace, { ground, dugAir: (p) => dirt.isAir(p), opening: (x, z) => Math.hypot(x, z) < R });
  return { t: GROWTH.CreatureUnder, walk, mouths: () => [{ x: 0, z: 0, r: R }] };
}

/** A body of footprint w × l and height h (its model), standing on its root at the origin. */
function body(w: number, h: number, l: number): THREE.Object3D {
  const root = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(l, h, w));
  m.position.y = h / 2;
  root.add(m);
  return root;
}

describe('creatures underground (connected underground phase 3)', () => {
  const U = world();
  const T = GROWTH.CreatureUnder;

  it('measures its body from the model (narrower side, height)', () => {
    const u = new CreatureUnder(body(0.3, 0.4, 0.6), () => U);
    const b = u.body();
    expect(b.r).toBeCloseTo(0.15 * T.RadiusShare, 5);
    expect(b.h).toBeCloseTo(0.4 * T.HeightShare, 5);
  });

  it('a hare-sized body drops down the opening, walks the tunnel, and climbs out under the opening', () => {
    const root = body(0.3, 0.4, 0.6);
    const u = new CreatureUnder(root, () => U);
    let x = -0.8;
    const s0 = u.step(x, 0, 0, 0)!;
    u.apply(s0, x, 0);
    x = s0.x;
    expect(u.under).toBe(true);
    expect(u.entry).toEqual({ x: -0.8, z: 0 });
    expect(u.y).toBeLessThan(-1.8);
    for (let i = 1; i <= 15; i++) {
      const s = u.step(x, 0, i * 0.2, 0);
      expect(s).not.toBeNull();
      u.apply(s!, x, 0);
      x = s!.x;
    }
    expect(x).toBeCloseTo(3, 5);
    expect(u.under).toBe(true);
    expect(u.step(x, 0, x, 0.8)).toBeNull(); // into the dirt
    u.tick(5);
    expect(u.time).toBe(5);
    expect(u.climbSpot(x, 0)).toBeNull();
    // Back under the shaft: out onto the rim.
    for (let i = 14; i >= 0; i--) {
      const s = u.step(x, 0, i * 0.2, 0)!;
      u.apply(s, x, 0);
      x = s.x;
    }
    const c = u.climbSpot(x, 0);
    expect(c).not.toBeNull();
    u.apply(c!, x, 0);
    expect(u.under).toBe(false);
    expect(u.entry).toBeNull();
  });

  it('a monster-sized body does not fit: it walks over the opening and finds no opening to go down', () => {
    const u = new CreatureUnder(body(1.4, 1.8, 2.5), () => U);
    const s = u.step(-1.2, 0, 0, 0)!;
    expect(s.under).toBe(false);
    expect(s.y).toBe(0);
    expect(u.openingNear(-2, 0, () => 0.5)).toBeNull();
    const small = new CreatureUnder(body(0.3, 0.4, 0.6), () => U);
    const o = small.openingNear(-2, 0, () => 0.5);
    expect(o).not.toBeNull();
    expect(Math.hypot(o!.x, o!.z)).toBeLessThan(R);
  });

  it('a flyer counts as taller by its hover height', () => {
    const u = new CreatureUnder(body(0.2, 0.15, 0.2), () => U);
    const s = u.step(-0.8, 0, 0, 0, 0.3)!;
    expect(s.under).toBe(true); // down the shaft
    u.apply(s, -0.8, 0);
    expect(u.step(0, 0, 1, 0, 0.3)).not.toBeNull(); // 0.45 m fits the 1 m tall tunnel
    expect(u.step(0, 0, 1, 0, 1.5)).toBeNull(); // 1.6 m does not (the shaft is open to the sky; the tunnel is not)
  });

  it('a wild flyer sometimes visits a cave mouth near home, inside it, for VisitSeconds', () => {
    const u = new CreatureUnder(body(0.2, 0.15, 0.2), () => U);
    u.tickVisit(T.VisitCheckSeconds - 1, new THREE.Vector3(2, 1, 0), 0.5, () => 0);
    expect(u.visit).toBeNull();
    u.tickVisit(1, new THREE.Vector3(2, 1, 0), 0.5, () => 0);
    expect(u.visit).not.toBeNull();
    expect(u.visit!.spot.y).toBeLessThan(-0.5);
    expect(u.air(u.visit!.spot)).toBe(true);
    u.tickVisit(T.VisitSeconds + 1, new THREE.Vector3(2, 1, 0), 0.5, () => 0);
    expect(u.visit).toBeNull();
    // Unlucky roll: no visit.
    const v = new CreatureUnder(body(0.2, 0.15, 0.2), () => U);
    v.tickVisit(T.VisitCheckSeconds, new THREE.Vector3(2, 1, 0), 0.5, () => 0.999);
    expect(v.visit).toBeNull();
    // A boss-sized flyer never visits a mouth narrower than its body.
    const big = new CreatureUnder(body(5, 1.7, 9), () => U);
    big.tickVisit(T.VisitCheckSeconds, new THREE.Vector3(2, 1, 0), 0.5, () => 0);
    expect(big.visit).toBeNull();
  });

  it('without a walk space it moves over the ground as before', () => {
    const u = new CreatureUnder(body(0.3, 0.4, 0.6), () => undefined);
    const s = u.step(0, 0, 1, 1)!;
    expect(s.under).toBe(false);
    expect(Number.isNaN(s.y)).toBe(true);
    expect(u.openingNear(0, 0, () => 0)).toBeNull();
  });
});
