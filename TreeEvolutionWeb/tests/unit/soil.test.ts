import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { meshChunk } from '../../src/world/underground/dirtMesher';
import { GROWTH } from '../../src/data/growthTypes';

const T = GROWTH.Dirt;
const ground = () => 0;

describe('plain soil (digging overhaul phase B)', () => {
  it('digging under the ground makes soil blocks and hollows them', () => {
    const v = new DirtVolume(T, ground, -10);
    const p = new THREE.Vector3(1.3, -2, 1.7);
    v.ensureSoil(p, T.SoilDigRadius);
    v.dig(p, T.SoilDigRadius);
    expect(v.isAir(p)).toBe(true);
    expect(v.isAir(new THREE.Vector3(1.3, -2 + T.SoilDigRadius + 0.3, 1.7))).toBe(false);
    expect([...v.chambers.values()].every((c) => c.spec.soil)).toBe(true);
  });

  it('a dig across a block edge digs both blocks the same, and the mesh has no seam', () => {
    const v = new DirtVolume(T, ground, -10);
    const S = T.SoilChunk;
    const p = new THREE.Vector3(S, -2, 1); // right on the edge between blocks 0 and 1
    v.ensureSoil(p, 0.5);
    v.dig(p, 0.5);
    const a = v.chambers.get('soil:0:-1:0')!;
    const b = v.chambers.get('soil:1:-1:0')!;
    expect(a && b).toBeTruthy();
    for (const q of [new THREE.Vector3(S - 0.1, -2, 1), new THREE.Vector3(S + 0.1, -2, 1)]) {
      if (a.contains(q) && b.contains(q)) expect(a.sample(q)).toBeCloseTo(b.sample(q), 5);
    }
    expect(a.sample(new THREE.Vector3(S - 0.2, -2, 1))).toBeLessThan(0);
    expect(b.sample(new THREE.Vector3(S + 0.2, -2, 1))).toBeLessThan(0);
    // Both blocks mesh their half of the hole.
    expect(meshChunk(a, 0, 0, 0)).not.toBeNull();
    expect(meshChunk(b, 0, 0, 0)).not.toBeNull();
  });

  it('no soil above the ground or under bedrock', () => {
    const v = new DirtVolume(T, ground, -6);
    expect(v.soilSpec(0, 1, 0)).toBeNull(); // 4..8 m: above the ground
    const top = v.soilSpec(0, -1, 0)!;
    expect(top.min[1] + top.size[1]).toBeGreaterThan(0); // reaches over the ground: open to the sky
    v.ensureSoil(new THREE.Vector3(1, -1, 1), 0.3);
    expect(v.isAir(new THREE.Vector3(2, -T.SoilSkySink / 2, 2))).toBe(true); // just under the ground: air
    expect(v.isAir(new THREE.Vector3(2, -T.SoilSkySink - 0.3, 2))).toBe(false);
    expect(v.soilSpec(0, -3, 0)).toBeNull(); // -12..-8: under bedrock
  });

  it('root tips dig soil; a nest keeps its own air and its bigger dig', () => {
    const v = new DirtVolume(T, ground, -10);
    const nest = v.add({ id: 'nest', min: [-3, -7, -3], size: [6, 4, 6], halls: [[0, -5, 0, 1.2]], seed: 3 });
    // A soil block overlapping the nest copies its air.
    v.ensureSoil(new THREE.Vector3(0.5, -5, 0.5), 0.3);
    const soil = v.chambers.get('soil:0:-2:0')!;
    expect(soil.sample(new THREE.Vector3(0.5, -5, 0.5))).toBeLessThan(0);
    expect(v.chamberAt(new THREE.Vector3(0, -5, 0))).toBe(nest);
    // Saves and restores.
    v.ensureSoil(new THREE.Vector3(2, -1.5, 2), 0.4);
    v.dig(new THREE.Vector3(2, -1.5, 2), 0.4);
    const w = new DirtVolume(T, ground, -10);
    w.restore(v.toSave());
    expect(w.isAir(new THREE.Vector3(2, -1.5, 2))).toBe(true);
    expect(w.chamberAt(new THREE.Vector3(0, -5, 0))?.id).toBe('nest');
  });
});
