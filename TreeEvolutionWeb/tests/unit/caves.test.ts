import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH } from '../../src/data/growthTypes';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { SoilCreatures } from '../../src/world/underground/soilCreatures';
import { LimbNetwork } from '../../src/game/growth/limbNetwork';
import { TunnelNetwork } from '../../src/game/underground/tunnelNetwork';
import { DirtVolume } from '../../src/game/underground/dirtVolume';
import { NestSystem } from '../../src/game/underground/nests';
import { CaveSystem } from '../../src/game/underground/caves';

const G = GROWTH;
const C = G.Caves;
// Gentle hills, so mouths and halls follow the ground.
const hills = (x: number, z: number) => 0.4 * Math.sin(x * 0.11) + 0.3 * Math.cos(z * 0.07);

function setup(blocks: { x: number; z: number; r: number }[] = []) {
  const origin = new THREE.Vector3(0, hills(0, 0), 0);
  const field = new UndergroundField(G.Underground, origin, hills);
  const dirt = new DirtVolume(G.Dirt, hills);
  const caves = new CaveSystem(C, field, dirt, hills, () => blocks);
  caves.update();
  return { field, dirt, caves, origin };
}

describe('caves', () => {
  it('places Count caves with round mouths on the ground, in range of the trunk', () => {
    const s = setup();
    expect(s.caves.caves.length).toBe(C.Count);
    for (const c of s.caves.caves) {
      const d = Math.hypot(c.mouth.x, c.mouth.z);
      expect(d).toBeGreaterThanOrEqual(C.DistanceMin - 1e-6);
      expect(d).toBeLessThanOrEqual(C.DistanceMax + 1e-6);
      expect(c.mouth.y).toBeCloseTo(hills(c.mouth.x, c.mouth.z), 6);
      expect(c.chamber.spec.openToSky).toBe(true);
      expect(c.chamber.spec.surface).toBe(true);
    }
    const [a, b] = s.caves.caves;
    expect(a.mouth.distanceTo(b.mouth)).toBeGreaterThan(C.Spacing);
  });

  it('is open from the mouth down the shaft and ramp into both halls, all above bedrock', () => {
    const s = setup();
    for (const c of s.caves.caves) {
      const spec = c.chamber.spec;
      const [entry, ramp, side] = spec.tubes!;
      const along = (t: number[], k: number) => new THREE.Vector3(t[0] + (t[3] - t[0]) * k, t[1] + (t[4] - t[1]) * k, t[2] + (t[5] - t[2]) * k);
      for (const t of [entry, ramp, side]) for (let k = 0; k <= 1.001; k += 0.1) expect(s.dirt.isAir(along(t, k))).toBe(true);
      // Straight down through the middle of the mouth: air from above the ground to the bottom of the shaft.
      for (let y = c.mouth.y + 0.3; y > c.mouth.y - C.EntryDepth; y -= 0.2) expect(s.dirt.isAir(new THREE.Vector3(c.mouth.x, y, c.mouth.z))).toBe(true);
      // Solid dirt just outside the mouth, under the ground.
      const out = new THREE.Vector3(c.mouth.x + C.MouthRadius + 0.6, 0, c.mouth.z);
      out.y = hills(out.x, out.z) - 0.4;
      expect(s.dirt.isAir(out)).toBe(false);
      for (const h of spec.halls) {
        expect(s.dirt.isAir(new THREE.Vector3(h[0], h[1], h[2]))).toBe(true);
        expect(h[1] - h[3]).toBeGreaterThan(s.field.areaFloorY);
        expect(hills(h[0], h[2]) - (h[1] + h[3])).toBeGreaterThan(0.5); // a roof of soil over each hall
      }
      // The main hall is about HallDepth under the mouth.
      expect(c.mouth.y - spec.halls[0][1]).toBeGreaterThan(C.HallDepth - 1.5);
    }
  });

  it('keeps mouths clear of props / ponds; with the nests placed first, every nest and every cave fits', () => {
    const blocks = Array.from({ length: 24 }, (_, i) => ({ x: Math.cos(i) * 22, z: Math.sin(i) * 22, r: 0.6 }));
    const origin = new THREE.Vector3(0, hills(0, 0), 0);
    const field = new UndergroundField(G.Underground, origin, hills);
    const dirt = new DirtVolume(G.Dirt, hills);
    const soil = new SoilCreatures(G.SoilCreatures, field, 99, hills);
    const nests = new NestSystem(G.Nests, G.SoilCreatures, field, soil, dirt, new TunnelNetwork(G.Tunnels, hills), hills, () => 1200);
    nests.update(0.01, new LimbNetwork(G, origin, 0.042, hills));
    const caves = new CaveSystem(C, field, dirt, hills, () => blocks);
    caves.update();
    expect(nests.nests.length).toBe(3);
    expect(caves.caves.length).toBe(C.Count);
    for (const c of caves.caves) for (const b of blocks) expect(Math.hypot(b.x - c.mouth.x, b.z - c.mouth.z)).toBeGreaterThanOrEqual(b.r + C.MouthRadius + C.PropClearance);
    for (const n of nests.nests) for (const c of caves.caves) expect(c.chamber.contains(nests.mainHall(n))).toBe(false);
    // The ramp leads away from the trunk: the main hall is farther out than the mouth.
    for (const c of caves.caves) expect(Math.hypot(c.chamber.spec.halls[0][0], c.chamber.spec.halls[0][2])).toBeGreaterThan(Math.hypot(c.mouth.x, c.mouth.z));
  });

  it('describes where a root is in a cave, and saves / restores', () => {
    const s = setup();
    const c = s.caves.caves[0];
    const h = c.chamber.spec.halls[0];
    const p = new THREE.Vector3(h[0], h[1], h[2]);
    expect(s.caves.caveAt(p)).toBe(c);
    expect(s.caves.describe(c, p)).toMatch(/^Cave \d+ · \d+\.\d m under its mouth · mouth \d+\.\d m away$/);
    const save = JSON.parse(JSON.stringify({ dirt: s.dirt.toSave(), caves: s.caves.toSave() }));
    const field = new UndergroundField(G.Underground, s.origin, hills);
    const dirt = new DirtVolume(G.Dirt, hills);
    const back = new CaveSystem(C, field, dirt, hills);
    dirt.restore(save.dirt);
    back.restore(save.caves);
    back.update(); // restored: places nothing new
    expect(back.caves.map((x) => x.chamber.id)).toEqual(s.caves.caves.map((x) => x.chamber.id));
    expect(back.caves[0].mouth.distanceTo(c.mouth)).toBeLessThan(0.01);
    expect(back.mouths().length).toBe(C.Count);
  });
});
