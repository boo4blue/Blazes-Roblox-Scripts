import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { WalkSpace } from '../../src/game/underground/walkSpace';
import { GROWTH } from '../../src/data/growthTypes';
import { SPIRIT } from '../../src/data/spiritTypes';
import { BEAST } from '../../src/data/beastTypes';
import { SpiritUnder } from '../../src/game/spiritUnder';
import { PossessionCamera } from '../../src/game/possessionCamera';

const ground = () => 0;
const R = 0.5; // dug radius: a 1 m tall tunnel

/** Flat ground; a shaft at the origin down to a tunnel along +x at y = -1.8; the opening over the shaft. */
function world(): WalkSpace {
  const dirt = new DirtVolume(GROWTH.Dirt, ground, -10);
  const dig = (p: THREE.Vector3) => {
    dirt.ensureSoil(p, R);
    dirt.dig(p, R);
  };
  for (let y = 0; y >= -1.8; y -= 0.15) dig(new THREE.Vector3(0, y, 0));
  for (let x = 0; x <= 6; x += 0.15) dig(new THREE.Vector3(x, -1.8, 0));
  return new WalkSpace(GROWTH.WalkSpace, { ground, dugAir: (p) => dirt.isAir(p), opening: (x, z) => Math.hypot(x, z) < R });
}

/** Walks from (x, z) along +x in 0.2 m steps to toX. */
function walkTo(u: SpiritUnder, x: number, toX: number): number {
  for (let nx = x + 0.2; nx <= toX + 1e-6; nx += 0.2) x = u.move(x, 0, nx, 0, 1).x;
  return x;
}

describe('spirit underground and Shrink (connected underground phase 2)', () => {
  const w = world();

  it('at full size she drops into the 1 m shaft but is too big for the tunnel; she climbs back out', () => {
    const u = new SpiritUnder(SPIRIT.Under);
    u.walk = w;
    const x = walkTo(u, -1, 1);
    expect(u.under).toBe(true);
    expect(x).toBeLessThan(R); // stopped at the tunnel's mouth, still under the shaft
    expect(u.move(x, 0, x + 0.2, 0, 1).x).toBe(x);
    const spot = u.climbSpot(x, 0, 1);
    expect(spot).not.toBeNull();
    expect(spot!.y).toBe(0);
  });

  it('shrunk she drops into the shaft and walks the tunnel; growing back needs room; climbing out works under the opening', () => {
    const u = new SpiritUnder(SPIRIT.Under);
    u.walk = w;
    expect(u.toggleShrink(-1, 0, 1)).toBe('');
    expect(u.scale).toBe(SPIRIT.Under.ShrinkScale);
    let x = u.move(-0.6, 0, -0.1, 0, 1).x;
    expect(u.under).toBe(true);
    expect(u.depth(x, 0)).toBeGreaterThan(1.8);
    x = walkTo(u, x, 3.9);
    expect(x).toBeGreaterThan(3.5);
    expect(u.under).toBe(true);
    expect(u.climbSpot(x, 0, 1)).toBeNull(); // no opening over her here
    expect(u.toggleShrink(x, 0, 1)).toMatch(/No room/);
    expect(u.shrunk).toBe(true);
    // Into the dirt sideways: she stays.
    const s = u.move(x, 0, x, 0.6, 1);
    expect(s).toEqual({ x, z: 0 });
    // Back under the shaft: still too deep to climb (ClimbOut m), the rule of the walk space.
    x = u.move(x, 0, 0, 0, 1).x;
    expect(u.depth(x, 0)).toBeGreaterThan(GROWTH.WalkSpace.ClimbOut - 1);
    u.reset();
    expect(u.under).toBe(false);
    expect(Number.isNaN(u.y)).toBe(true);
  });

  it('full size again on the surface', () => {
    const u = new SpiritUnder(SPIRIT.Under);
    u.walk = w;
    u.toggleShrink(0, 0, 1);
    expect(u.toggleShrink(-2, 0, 1)).toBe('');
    expect(u.shrunk).toBe(false);
    expect(u.speedScale).toBe(1);
  });
});

describe('possession camera underground (connected underground phase 2)', () => {
  it('is pulled in toward the body inside the tunnel instead of being held over the ground', () => {
    const cam = new THREE.PerspectiveCamera();
    const pc = new PossessionCamera(cam, BEAST.Possession.Camera, () => 0);
    // A tunnel along x: open where |z| < 0.5 and -2.3 < y < -1.3.
    pc.space = { air: (_x, y, z) => y >= 0 || (Math.abs(z) < 0.5 && y > -2.3 && y < -1.3), isUnder: (_x, y) => y < -0.3 };
    pc.resetLook(Math.PI / 2); // facing +z: "behind" is out in the dirt
    pc.update(0.016, new THREE.Vector3(0, -2.2, 0), 'behind');
    expect(cam.position.y).toBeLessThan(-1.3);
    expect(Math.abs(cam.position.z)).toBeLessThan(0.5);
    expect(cam.position.z).toBeLessThan(-0.2); // still back behind the body, not collapsed onto it
    // Along the tunnel (facing +x) nothing is in the way: the full follow distance.
    const cam3 = new THREE.PerspectiveCamera();
    const pc3 = new PossessionCamera(cam3, BEAST.Possession.Camera, () => 0);
    pc3.space = pc.space;
    pc3.resetLook(0);
    pc3.update(0.016, new THREE.Vector3(0, -2.2, 0), 'behind');
    expect(cam3.position.x).toBeLessThan(-BEAST.Possession.Camera.BehindDistance * 0.8);
    // Without the walk space the old ground clamp holds.
    const cam2 = new THREE.PerspectiveCamera();
    const pc2 = new PossessionCamera(cam2, BEAST.Possession.Camera, () => 0);
    pc2.resetLook(Math.PI / 2);
    pc2.update(0.016, new THREE.Vector3(0, -2.2, 0), 'behind');
    expect(cam2.position.y).toBeGreaterThanOrEqual(BEAST.Possession.Camera.AboveGround - 1e-6);
  });
});
