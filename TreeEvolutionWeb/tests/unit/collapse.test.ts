import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { GROWTH } from '../../src/data/growthTypes';

const T = GROWTH.Dirt;
const ground = () => 0;

/** Digs a shell round `c` (inner radius ≈ r - 0.3) with small balls, in a fixed order; returns how many digs. */
function carveShell(v: DirtVolume, c: THREE.Vector3, r: number, onDig?: (k: number) => void): number {
  let k = 0;
  for (let a = 0; a <= 180; a += 9) {
    const ring = Math.max(1, Math.round(40 * Math.sin((a * Math.PI) / 180)));
    for (let b = 0; b < ring; b++) {
      const t = (a * Math.PI) / 180;
      const f = (b / ring) * Math.PI * 2;
      const p = c.clone().add(new THREE.Vector3(Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)).multiplyScalar(r));
      v.ensureSoil(p, 0.3);
      v.dig(p, 0.3);
      onDig?.(k++);
    }
  }
  return k;
}

describe('collapse (digging overhaul phase C)', () => {
  it('a lump cut off on every side falls: it turns to air and a collapse is reported', () => {
    const v = new DirtVolume(T, ground, -12);
    const c = new THREE.Vector3(2, -6, 2); // in the middle of soil block (0, -2, 0)
    let fellAt = -1;
    const n = carveShell(v, c, 1.2, (k) => {
      if (fellAt < 0 && v.takeCollapses().length) fellAt = k;
    });
    expect(fellAt).toBeGreaterThan(n * 0.5); // only once the shell is (nearly) closed
    expect(v.isAir(c)).toBe(true);
    // Dirt outside the shell stays.
    expect(v.isAir(c.clone().add(new THREE.Vector3(1.9, 0, 0)))).toBe(false);
  });

  it('a lump across the edge of two soil blocks falls from both', () => {
    const v = new DirtVolume(T, ground, -12);
    const c = new THREE.Vector3(T.SoilChunk, -6, 2.1); // on the x edge between blocks 0 and 1
    carveShell(v, c, 1.2);
    expect(v.takeCollapses().length).toBeGreaterThan(0);
    for (const id of ['soil:0:-2:0', 'soil:1:-2:0']) {
      const ch = v.chambers.get(id)!;
      expect(ch.sample(new THREE.Vector3(T.SoilChunk + 0.1, -6, 2.1))).toBeLessThan(0);
    }
    expect(v.isAir(c.clone().add(new THREE.Vector3(0.4, 0.2, 0)))).toBe(true);
    expect(v.isAir(c.clone().add(new THREE.Vector3(-0.4, -0.2, 0)))).toBe(true);
  });

  it('dirt still joined to the rest does not fall', () => {
    const v = new DirtVolume(T, ground, -12);
    const p = new THREE.Vector3(2, -6, 2);
    v.ensureSoil(p, 0.5);
    v.dig(p, 0.5);
    for (let k = 0; k < 10; k++) {
      const q = p.clone().add(new THREE.Vector3(k * 0.3, 0, 0));
      v.ensureSoil(q, 0.4);
      v.dig(q, 0.4);
    }
    expect(v.takeCollapses()).toEqual([]);
  });

  it('a lump in a nest falls, counts as dug there, and the soil copy loses it too', () => {
    const v = new DirtVolume({ ...T, NoiseAmp: 0 }, ground, -12);
    const nest = v.add({ id: 'nest', min: [-0.3, -8.3, -0.3], size: [4.5, 4.5, 4.5], halls: [], seed: 1 });
    const c = new THREE.Vector3(1.95, -6.05, 1.95);
    const before = nest.dug;
    carveShell(v, c, 1.0);
    const fell = v.takeCollapses();
    expect(fell.length).toBeGreaterThan(0);
    expect(nest.sample(c)).toBeLessThan(0);
    expect(nest.dug).toBeGreaterThan(before);
    const soil = v.chambers.get('soil:0:-2:0');
    if (soil) expect(soil.sample(c)).toBeLessThan(0);
  });
});
