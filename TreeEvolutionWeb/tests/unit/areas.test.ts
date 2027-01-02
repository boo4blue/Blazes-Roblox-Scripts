// The named areas of the open world without a browser: their tuning check, where they are, how they
// bend the land (ridge, basin, peak, cliffs, ravine), soft borders for the scatter, the trees and
// decor each one gets, the silk strands and cave mouth, and the area fog.
import { describe, expect, it } from 'vitest';
import { CORE_HALF, WORLD, validateWorldTuning, worldGrid, type Rgb, type WorldTuning } from '../../src/data/worldTypes';
import { areaDistance, areaFog, areaLocal, areaWeight, areaWeights, pickArea, ravineCentre, ravineHalfWidth, rockColor, strongestArea, type Area } from '../../src/world/terrain/areas';
import { caveMouthSpot, DECOR_STRIDE, ravineStrands, ravineWebs, scatterDecor } from '../../src/world/terrain/areaDecor';
import { scatterTrees, TREE_STRIDE } from '../../src/world/terrain/worldDecor';
import { createLand } from '../../src/world/terrain/worldHeight';

const clone = (): WorldTuning => JSON.parse(JSON.stringify(WORLD)) as WorldTuning;
const grid = worldGrid(WORLD, CORE_HALF);
const base = (x: number, z: number) => Math.sin(x * 0.3) * 0.2 + Math.cos(z * 0.2) * 0.3;
const land = createLand(base, WORLD);
const area = (id: string): Area => {
  const a = land.areas.find((it) => it.t.Id === id);
  if (!a) throw new Error(id);
  return a;
};
/** World point at local (lx, lz) of an area. */
const at = (a: Area, lx: number, lz: number): [number, number] => [a.cx + lx * a.cos - lz * a.sin, a.cz + lx * a.sin + lz * a.cos];
/** The chunk-aligned square that holds (x, z). */
const chunkAt = (x: number, z: number): [number, number] => {
  const c = grid.chunk;
  const f = (v: number) => Math.floor((v + grid.coreHalf) / c) * c - grid.coreHalf;
  return [f(x), f(z)];
};

describe('area tuning', () => {
  it('ships every area of the story, each outside the hollow', () => {
    expect(() => validateWorldTuning(clone(), CORE_HALF)).not.toThrow();
    expect(land.areas.map((a) => a.t.Id)).toEqual(['mistveil', 'mire', 'glowdeep', 'monkeycrown', 'hawkcliffs', 'silkhollow', 'eldergrove']);
  });
  it('rejects an area on the hollow, an unknown shape and a repeated id', () => {
    const near = clone();
    near.Areas[0].Centre = [0, -200];
    expect(() => validateWorldTuning(near, CORE_HALF)).toThrow(/hollow/);
    const kind = clone();
    (kind.Areas[1].Shape as { Kind: string }).Kind = 'volcano';
    expect(() => validateWorldTuning(kind, CORE_HALF)).toThrow(/Kind/);
    const twin = clone();
    twin.Areas.push(structuredClone(twin.Areas[0])); // a repeat (renaming one would orphan its landmarks first)
    expect(() => validateWorldTuning(twin, CORE_HALF)).toThrow(/unique/);
    const cave = clone();
    cave.Decor.CaveMouth.Area = 'nowhere';
    expect(() => validateWorldTuning(cave, CORE_HALF)).toThrow(/CaveMouth/);
  });
  it('puts each area where the story has it (north is -z, east +x)', () => {
    const dir = (id: string) => Math.atan2(area(id).cx, -area(id).cz) * (180 / Math.PI); // compass bearing
    expect(Math.abs(dir('mistveil'))).toBeLessThan(10);
    expect(dir('mire')).toBeGreaterThan(30);
    expect(dir('mire')).toBeLessThan(60);
    expect(Math.abs(dir('glowdeep') - 90)).toBeLessThan(15);
    expect(Math.abs(Math.abs(dir('monkeycrown')) - 180)).toBeLessThan(15);
    expect(Math.abs(dir('silkhollow') + 90)).toBeLessThan(15);
    expect(dir('eldergrove')).toBeLessThan(-120);
    expect(dir('eldergrove')).toBeGreaterThan(-150);
  });
});

describe('area weights', () => {
  it('is 1 at the centre, fades over the blend and is 0 outside', () => {
    for (const a of land.areas) {
      expect(areaWeight(a, a.cx, a.cz)).toBe(1);
      expect(areaDistance(a, a.cx, a.cz)).toBe(0);
      const [ex, ez] = at(a, a.rx * 1.01, 0);
      expect(areaWeight(a, ex, ez)).toBe(0);
      const [mx, mz] = at(a, a.rx * (1 - a.t.Blend / 2), 0);
      const w = areaWeight(a, mx, mz);
      expect(w).toBeGreaterThan(0);
      expect(w).toBeLessThan(1);
      expect(strongestArea(land.areas, a.cx, a.cz)).toBe(a);
    }
    expect(strongestArea(land.areas, 0, 0)).toBeNull();
    expect(strongestArea(land.areas, 250, 250)).toBeNull(); // plain Greenwood between areas
  });
  it('turns the local axes with the area', () => {
    const a = area('silkhollow'); // long axis runs north-south
    const [x, z] = at(a, 100, 0);
    expect(x).toBeCloseTo(a.cx, 6);
    expect(Math.abs(z - a.cz)).toBeCloseTo(100, 6);
    const [lx, lz] = areaLocal(a, x, z);
    expect(lx).toBeCloseTo(100, 6);
    expect(lz).toBeCloseTo(0, 6);
  });
  it('picks an area by chance in proportion to its weight', () => {
    expect(pickArea([0.25, 0.5], 0.1)).toBe(0);
    expect(pickArea([0.25, 0.5], 0.3)).toBe(1);
    expect(pickArea([0.25, 0.5], 0.8)).toBe(-1);
    expect(pickArea([1, 1], 0.49)).toBe(0); // overlapping full weights share the spot
    expect(pickArea([1, 1], 0.51)).toBe(1);
    expect(pickArea([0, 0], 0)).toBe(-1);
  });
});

describe('area shapes', () => {
  const rimHeight = (a: Area, d: number) => {
    let sum = 0;
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2;
      const [x, z] = at(a, Math.cos(ang) * a.rx * d, Math.sin(ang) * a.rz * d);
      sum += land.height(x, z);
    }
    return sum / 16;
  };
  it('raises Mistveil Ridge well above the land around it', () => {
    const a = area('mistveil');
    expect(land.height(a.cx, a.cz) - rimHeight(a, 1.05)).toBeGreaterThan(80);
  });
  it('sinks Old Jaw Mire into a flat basin below its rim', () => {
    const a = area('mire');
    const floor = land.height(a.cx, a.cz);
    expect(rimHeight(a, 1.05) - floor).toBeGreaterThan(8);
    for (const [lx, lz] of [[30, 20], [-40, 10], [20, -35]]) {
      const [x, z] = at(a, lx, lz);
      expect(Math.abs(land.height(x, z) - floor)).toBeLessThan(a.t.Shape.Noise * 2 + 0.5);
    }
  });
  it('makes Monkey Crown the highest peak of the inner world', () => {
    const a = area('monkeycrown');
    const top = land.height(a.cx, a.cz);
    for (const b of land.areas) if (b !== a && b.t.Id !== 'hawkcliffs') expect(top).toBeGreaterThan(land.height(b.cx, b.cz));
    expect(top - rimHeight(a, 1.05)).toBeGreaterThan(120);
  });
  it('gives Hawk Cliffs a flat top and near-sheer sides', () => {
    const a = area('hawkcliffs');
    let steepest = 0;
    for (let lx = a.rx * 0.8; lx < a.rx * 1.02; lx += 0.5) {
      const [x0, z0] = at(a, lx, 0);
      const [x1, z1] = at(a, lx + 0.5, 0);
      steepest = Math.max(steepest, Math.abs(land.height(x1, z1) - land.height(x0, z0)) / 0.5);
    }
    expect(Math.atan(steepest) * (180 / Math.PI)).toBeGreaterThan(60);
  });
  it('cuts the Silkhollow ravine deep along its winding length', () => {
    const a = area('silkhollow');
    const mids = new Set<number>();
    for (const lx of [-150, -75, 0, 75, 150]) {
      const mid = ravineCentre(a, lx);
      mids.add(Math.round(mid));
      const [fx, fz] = at(a, lx, mid);
      for (const side of [-1, 1]) {
        const [rx, rz] = at(a, lx, mid + side * ravineHalfWidth(a, lx) * 1.05);
        expect(land.height(rx, rz) - land.height(fx, fz)).toBeGreaterThan(a.t.Shape.Height * 0.7);
      }
    }
    expect(mids.size).toBeGreaterThan(2); // it winds
  });
  it('gives ragged areas an outline that is not a clean ellipse', () => {
    const a = area('hawkcliffs');
    const edge: number[] = [];
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      // Walk out until the cliff top ends.
      let r = 0;
      while (r < 2) {
        const [x, z] = at(a, Math.cos(ang) * a.rx * r, Math.sin(ang) * a.rz * r);
        const [ox, oz] = at(a, Math.cos(ang) * a.rx * 1.5, Math.sin(ang) * a.rz * 1.5);
        if (land.height(x, z) - land.height(ox, oz) < a.t.Shape.Height / 2) break;
        r += 0.01;
      }
      edge.push(r);
    }
    expect(Math.max(...edge) - Math.min(...edge)).toBeGreaterThan(0.08);
  });
  it('bends the land without tears (no jump between neighbouring points)', () => {
    for (const a of land.areas) {
      for (const angle of [0, 1.1, 2.3]) {
        let last: number | null = null;
        for (let s = -1.1; s <= 1.1; s += 0.002) {
          const [x, z] = at(a, Math.cos(angle) * a.rx * s, Math.sin(angle) * a.rz * s);
          const h = land.height(x, z);
          expect(Number.isFinite(h)).toBe(true);
          if (last !== null) expect(Math.abs(h - last)).toBeLessThan(10); // ≤ ~1 m steps: steep cliffs, no tears
          last = h;
        }
      }
    }
  });
});

describe('area trees and decor', () => {
  const trees = (id: string) => {
    const a = area(id);
    const [x0, z0] = chunkAt(a.cx, a.cz);
    return scatterTrees(WORLD.Trees, WORLD.Greenwood.Trees, land, x0, z0, grid.chunk, 1);
  };
  const kinds = (list: Float32Array) => {
    const n = [0, 0, 0];
    for (let k = 0; k < list.length; k += TREE_STRIDE) n[list[k + 5]]++;
    return n;
  };
  it('fills the mire with dead trees and Mistveil with conifers', () => {
    const mire = kinds(trees('mire'));
    expect(mire[2]).toBeGreaterThan(mire[0] + mire[1]);
    const ridge = kinds(trees('mistveil'));
    expect(ridge[1]).toBe(0);
    expect(ridge[0]).toBeGreaterThan(0);
  });
  it('grows reeds only in the mire, crystals in Glowdeep and giants in the Elder Grove', () => {
    const count = (kind: 'Reeds' | 'Crystals' | 'Giants', id: string) => {
      const a = area(id);
      const [x0, z0] = chunkAt(a.cx, a.cz);
      const list = scatterDecor(WORLD, kind, land, x0, z0, grid.chunk, 1);
      expect(list).toEqual(scatterDecor(WORLD, kind, land, x0, z0, grid.chunk, 1));
      return list.length / DECOR_STRIDE;
    };
    expect(count('Reeds', 'mire')).toBeGreaterThan(100);
    expect(count('Reeds', 'glowdeep')).toBe(0);
    expect(count('Crystals', 'glowdeep')).toBeGreaterThan(20);
    expect(count('Crystals', 'mire')).toBe(0);
    expect(count('Giants', 'eldergrove')).toBeGreaterThan(0);
    expect(count('Giants', 'mistveil')).toBe(0);
  });
  it('puts every decor item on the ground and colours boulders like the local rock', () => {
    const a = area('hawkcliffs');
    const [x0, z0] = chunkAt(a.cx, a.cz);
    const list = scatterDecor(WORLD, 'Boulders', land, x0, z0, grid.chunk, 1);
    expect(list.length).toBeGreaterThan(0);
    for (let k = 0; k < list.length; k += DECOR_STRIDE) {
      expect(list[k + 1]).toBeCloseTo(land.height(list[k], list[k + 2]), 3); // stored as float32
      const rock = rockColor(WORLD.Colors.Rock, land.areas, areaWeights(land.areas, list[k], list[k + 2], []), [0, 0, 0]);
      for (let c = 0; c < 3; c++) expect(list[k + 5 + c]).toBeCloseTo(rock[c], 5);
    }
  });
  it('strings silk strands from rim to rim across the ravine, below the rims', () => {
    const a = area('silkhollow');
    const strands = ravineStrands(WORLD, land);
    expect(strands.length).toBeGreaterThan(40);
    for (const s of strands) {
      const [xa, za] = areaLocal(a, s[0], s[2]);
      const [xb, zb] = areaLocal(a, s[3], s[5]);
      const offA = za - ravineCentre(a, xa);
      const offB = zb - ravineCentre(a, xb);
      expect(Math.sign(offA)).toBe(-Math.sign(offB)); // opposite sides
      expect(Math.abs(offA)).toBeGreaterThan(ravineHalfWidth(a, xa));
      expect(Math.abs(offB)).toBeGreaterThan(ravineHalfWidth(a, xb));
      expect(s[1]).toBeLessThan(land.height(s[0], s[2]));
      expect(s[4]).toBeLessThan(land.height(s[3], s[5]));
    }
  });
  it('hangs webs across the ravine, inside it, between its floor and rims', () => {
    const a = area('silkhollow');
    const webs = ravineWebs(WORLD, land);
    expect(webs.length).toBeGreaterThan(3);
    for (const w of webs) {
      const [lx, lz] = areaLocal(a, w.x, w.z);
      expect(Math.abs(lz - ravineCentre(a, lx))).toBeLessThan(1e-6);
      expect(w.y).toBeGreaterThan(land.height(w.x, w.z));
      expect(w.across).toBeLessThanOrEqual(ravineHalfWidth(a, lx));
      expect(w.y + w.up).toBeLessThan(land.height(w.x, w.z) + a.t.Shape.Height * 1.2);
      // Faces roughly along the ravine (its long axis), so it spans across.
      expect(Math.abs(w.nx * a.cos + w.nz * a.sin)).toBeGreaterThan(Math.cos((WORLD.Decor.Webs.Turn * Math.PI) / 180) - 1e-9);
    }
  });
  it('opens the cave mouth on the side of Glowdeep that faces the clearing', () => {
    const spot = caveMouthSpot(WORLD, land.areas);
    expect(spot).not.toBeNull();
    if (!spot) return;
    const a = area('glowdeep');
    expect(areaDistance(a, spot.x, spot.z)).toBeCloseTo(WORLD.Decor.CaveMouth.At, 6);
    expect(Math.hypot(spot.x, spot.z)).toBeLessThan(Math.hypot(a.cx, a.cz)); // nearer the tree than the centre
    expect(spot.ux * a.cx + spot.uz * a.cz).toBeLessThan(0); // faces back toward the clearing
    // Trees keep clear of it.
    const r = WORLD.Decor.CaveMouth.KeepClear;
    const [x0, z0] = chunkAt(spot.x, spot.z);
    const free = scatterTrees(WORLD.Trees, WORLD.Greenwood.Trees, land, x0, z0, grid.chunk, 1, [[spot.x, spot.z, r]]);
    const all = scatterTrees(WORLD.Trees, WORLD.Greenwood.Trees, land, x0, z0, grid.chunk, 1);
    const near = (l: Float32Array) => {
      let n = 0;
      for (let k = 0; k < l.length; k += TREE_STRIDE) if (Math.hypot(l[k] - spot.x, l[k + 2] - spot.z) < r) n++;
      return n;
    };
    expect(near(all)).toBeGreaterThan(0);
    expect(near(free)).toBe(0);
  });
});

describe('area fog', () => {
  const fog: Rgb = [0.6, 0.7, 0.8];
  it('changes nothing outside the areas', () => {
    const w = areaWeights(land.areas, 0, 0, []);
    const out: Rgb = [0, 0, 0];
    expect(areaFog(land.areas, w, fog, 1, out)).toBe(1);
    expect(out).toEqual(fog);
  });
  it('closes in and takes the area colour in the heart of Mistveil, dimmer at night', () => {
    const a = area('mistveil');
    const w = areaWeights(land.areas, a.cx, a.cz, []);
    const day: Rgb = [0, 0, 0];
    expect(areaFog(land.areas, w, fog, 1, day)).toBeCloseTo(a.t.FogFar, 6);
    for (let c = 0; c < 3; c++) expect(day[c]).toBeCloseTo(fog[c] + (a.t.FogColor[c] - fog[c]) * a.t.FogMix, 6);
    const night: Rgb = [0, 0, 0];
    areaFog(land.areas, w, [0.05, 0.05, 0.08], 0.1, night);
    expect(night[0]).toBeLessThan(day[0] * 0.2);
  });
});
