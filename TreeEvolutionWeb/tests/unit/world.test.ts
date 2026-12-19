// The open world without a browser: its tuning check, the land (untouched inside the core square,
// smooth, border mountains), which terrain patches are drawn, patch meshes (seams, holes, skirts), the
// tree scatter, the shadow centre and the fog curve.
import { describe, expect, it } from 'vitest';
import { CORE_HALF, WORLD, validateWorldTuning, worldGrid, type WorldTuning } from '../../src/data/worldTypes';
import { createLand, landExtra } from '../../src/world/terrain/worldHeight';
import { buildPatch, rectDistance, selectPatches, skirtDepth, type PatchSpec } from '../../src/world/terrain/terrainPatches';
import { scatterTrees, TREE_STRIDE } from '../../src/world/terrain/worldDecor';
import { shadowCentre } from '../../src/render/atmosphere';
import { fogAmount } from '../../src/render/fogCurve';
import { fbm, valueNoise } from '../../src/world/terrain/noise2';

const clone = (): WorldTuning => JSON.parse(JSON.stringify(WORLD)) as WorldTuning;
const grid = worldGrid(WORLD, CORE_HALF);
const base = (x: number, z: number) => Math.sin(x * 0.3) * 0.2 + Math.cos(z * 0.2) * 0.3;
const land = createLand(base, WORLD);

describe('world tuning', () => {
  it('accepts the shipped file and derives the grid from the core square', () => {
    expect(() => validateWorldTuning(clone(), CORE_HALF)).not.toThrow();
    expect(grid.chunk).toBe(CORE_HALF * 2);
    expect(grid.tile).toBe(grid.chunk * WORLD.Grid.ChunksPerTile);
    expect(grid.half).toBeGreaterThan(WORLD.Shape.BorderEnd - 1e-9);
  });
  it('rejects bad grids and a hollow that would touch the core square', () => {
    const even = clone();
    even.Grid.ChunksPerTile = 2;
    expect(() => validateWorldTuning(even, CORE_HALF)).toThrow(/odd/);
    const cell = clone();
    cell.Grid.MidCell = 7;
    expect(() => validateWorldTuning(cell, CORE_HALF)).toThrow(/divide/);
    const hollow = clone();
    hollow.Shape.HollowStart = CORE_HALF * 1.2;
    expect(() => validateWorldTuning(hollow, CORE_HALF)).toThrow(/corners/);
  });
});

describe('noise', () => {
  it('is repeatable and in range', () => {
    for (let i = 0; i < 200; i++) {
      const x = i * 0.37 - 30;
      const z = i * 0.91 - 50;
      const v = fbm(x, z, 4, 9);
      expect(v).toBe(fbm(x, z, 4, 9));
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(valueNoise(x, z, 3))).toBeLessThanOrEqual(1);
    }
  });
});

describe('land', () => {
  it('leaves the core square exactly as the core built it', () => {
    for (let x = -CORE_HALF; x <= CORE_HALF; x += 5) {
      for (let z = -CORE_HALF; z <= CORE_HALF; z += 5) {
        expect(landExtra(WORLD.Shape, x, z)).toBe(0);
        expect(land.height(x, z)).toBe(base(x, z));
      }
    }
  });
  it('rises out of the hollow, higher on the east / west walls, smoothly', () => {
    const s = WORLD.Shape;
    const avg = (f: (a: number) => number) => {
      let sum = 0;
      for (let k = 0; k < 64; k++) sum += f((k / 64) * Math.PI * 2);
      return sum / 64;
    };
    const r = s.HollowEnd + 20;
    expect(avg((a) => landExtra(s, Math.cos(a) * r, Math.sin(a) * r))).toBeGreaterThan(s.HollowRise * 0.5);
    // east / west (±x) vs north / south (±z), averaged over a band so hills even out
    let ew = 0;
    let ns = 0;
    for (let d = -40; d <= 40; d += 4) {
      ew += landExtra(s, r, d) + landExtra(s, -r, d);
      ns += landExtra(s, d, r) + landExtra(s, d, -r);
    }
    expect(ew).toBeGreaterThan(ns);
    for (let x = 0; x < 1000; x += 0.5) expect(Math.abs(landExtra(s, x + 0.1, 30) - landExtra(s, x, 30))).toBeLessThan(0.5);
  });
  it('closes the world with high border mountains', () => {
    const s = WORLD.Shape;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      expect(landExtra(s, Math.cos(a) * s.BorderEnd, Math.sin(a) * s.BorderEnd)).toBeGreaterThan(s.BorderHeight * 0.8);
    }
  });
  it('colours rock on cliffs and snow on high flat ground, all in 0..1', () => {
    const c = WORLD.Colors;
    const out: [number, number, number] = [0, 0, 0];
    land.color(300, 300, 20, 0.5, out).forEach((v, k) => expect(v).toBeCloseTo(c.Rock[k], 9));
    land.color(300, 300, c.SnowFull + 10, 1, out).forEach((v, k) => expect(v).toBeCloseTo(c.Snow[k], 9));
    for (let i = 0; i < 100; i++) {
      land.color(i * 13 - 600, i * 7 - 300, i * 2, 0.6 + i * 0.004, out);
      for (const v of out) expect(v >= 0 && v <= 1).toBe(true);
    }
  });
});

describe('terrain patches', () => {
  const g = WORLD.Grid;
  it('splits the centre tile around a camera in the clearing, leaving out the core square', () => {
    const views = selectPatches(grid, g, 0, 0, Infinity);
    expect(views.length).toBe((2 * g.TileRings + 1) ** 2);
    const split = views.filter((v) => v.chunks);
    expect(split.map((v) => v.tile.key)).toEqual(['t:0:0']);
    const chunks = split[0].chunks!;
    expect(chunks.length).toBe(g.ChunksPerTile ** 2 - 1);
    expect(chunks.some((c) => c.x0 === -grid.coreHalf && c.z0 === -grid.coreHalf)).toBe(false);
    expect(chunks.every((c) => c.cell === g.MidCell)).toBe(true); // the clearing is wider than FineWithin
    expect(views.find((v) => v.tile.key === 't:0:0')!.tile.hole).toBe(grid.coreHalf);
  });
  it('covers the whole terrain once (minus the core square) wherever the camera is', () => {
    for (const [x, z] of [[0, 0], [100, -20], [-700, 500], [1200, 1200]]) {
      let area = 0;
      for (const v of selectPatches(grid, g, x, z, Infinity)) {
        if (v.chunks) for (const c of v.chunks) area += c.size * c.size;
        else area += v.tile.size * v.tile.size - (v.tile.hole ? (2 * v.tile.hole) ** 2 : 0);
      }
      expect(area).toBeCloseTo((2 * grid.half) ** 2 - grid.chunk ** 2, 3);
    }
  });
  it('makes the chunk under a walking creature fine and drops tiles out of view', () => {
    const views = selectPatches(grid, g, 75, 0, 400);
    const fine = views.flatMap((v) => v.chunks ?? []).filter((c) => c.cell === g.FineCell);
    expect(fine.length).toBeGreaterThan(0);
    for (const c of fine) expect(rectDistance(75, 0, c.x0, c.z0, c.size)).toBeLessThan(g.FineWithin);
    for (const v of views) expect(v.tile.dist).toBeLessThanOrEqual(400);
    expect(views.length).toBeLessThan((2 * g.TileRings + 1) ** 2);
  });

  const spec = (x0: number, z0: number, cell: number, hole = 0): PatchSpec => ({ key: 'k', x0, z0, size: grid.chunk, cell, hole, dist: 0 });
  it('builds a height grid plus a skirt on each edge, with unit normals', () => {
    const p = buildPatch(spec(60, -60, g.MidCell), land.height, land.color, skirtDepth(g, g.MidCell));
    const n = grid.chunk / g.MidCell + 1;
    expect(p.positions.length / 3).toBe(n * n + 4 * n);
    for (let i = 0; i < p.normals.length; i += 3) expect(Math.hypot(p.normals[i], p.normals[i + 1], p.normals[i + 2])).toBeCloseTo(1, 5);
    for (let v = 0; v < n * n; v++) expect(p.positions[v * 3 + 1]).toBeCloseTo(land.height(p.positions[v * 3], p.positions[v * 3 + 2]), 4);
  });
  it('matches its neighbour exactly along a shared edge at the same detail', () => {
    const a = buildPatch(spec(60, -60, g.MidCell), land.height, land.color, 0);
    const b = buildPatch(spec(180, -60, g.MidCell), land.height, land.color, 0);
    const n = grid.chunk / g.MidCell + 1;
    for (let j = 0; j < n; j++) {
      const ia = (j * n + (n - 1)) * 3; // a's east column
      const ib = j * n * 3; // b's west column
      for (let k = 0; k < 3; k++) expect(a.positions[ia + k]).toBe(b.positions[ib + k]);
      for (let k = 0; k < 3; k++) expect(a.normals[ia + k]).toBeCloseTo(b.normals[ib + k], 6);
    }
  });
  it('leaves a hole for the core square in the centre tile', () => {
    const whole = buildPatch({ key: 't', x0: -grid.tile / 2, z0: -grid.tile / 2, size: grid.tile, cell: g.FarCell, hole: 0, dist: 0 }, land.height, land.color, 0);
    const holed = buildPatch({ key: 't', x0: -grid.tile / 2, z0: -grid.tile / 2, size: grid.tile, cell: g.FarCell, hole: grid.coreHalf, dist: 0 }, land.height, land.color, 0);
    const quadsInHole = (grid.chunk / g.FarCell) ** 2;
    expect(whole.indices.length - holed.indices.length).toBe(quadsInHole * 6);
  });
  it('turns skirts outward and every top triangle up', () => {
    const p = buildPatch(spec(60, -60, g.MidCell), land.height, land.color, 3);
    const n = grid.chunk / g.MidCell + 1;
    const cx = 120;
    const cz = 0;
    const P = (i: number) => [p.positions[i * 3], p.positions[i * 3 + 1], p.positions[i * 3 + 2]];
    for (let t = 0; t < p.indices.length; t += 3) {
      const [a, b, c] = [P(p.indices[t]), P(p.indices[t + 1]), P(p.indices[t + 2])];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nrm = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const top = p.indices[t] < n * n && p.indices[t + 1] < n * n && p.indices[t + 2] < n * n;
      if (top) expect(nrm[1]).toBeGreaterThan(0);
      else expect(nrm[0] * ((a[0] + b[0] + c[0]) / 3 - cx) + nrm[2] * ((a[2] + b[2] + c[2]) / 3 - cz)).toBeGreaterThan(0);
    }
  });
});

describe('Greenwood trees', () => {
  const t = WORLD.Trees;
  it('scatters the same trees every time, inside the chunk and the forest ring', () => {
    const a = scatterTrees(t, WORLD.Greenwood.Trees, land, 180, -60, grid.chunk, 1);
    expect(a).toEqual(scatterTrees(t, WORLD.Greenwood.Trees, land, 180, -60, grid.chunk, 1));
    expect(a.length / TREE_STRIDE).toBeGreaterThan(20);
    for (let k = 0; k < a.length; k += TREE_STRIDE) {
      const x = a[k];
      const z = a[k + 2];
      expect(x >= 180 && x < 180 + grid.chunk + t.Spacing).toBe(true);
      const r = Math.hypot(x, z);
      expect(r >= t.Inner && r <= t.Outer).toBe(true);
      expect(land.glade(x, z)).toBeGreaterThanOrEqual(t.GladeBelow);
      const [lo, hi] = [t.ConiferHeight, t.BroadleafHeight, t.DeadHeight][a[k + 5]];
      expect(a[k + 3] >= lo && a[k + 3] <= hi).toBe(true);
    }
  });
  it('keeps out of the clearing, thins with lower density and stops at the tree line', () => {
    const centre = scatterTrees(t, WORLD.Greenwood.Trees, land, -grid.coreHalf, -grid.coreHalf, grid.chunk, 1);
    for (let k = 0; k < centre.length; k += TREE_STRIDE) expect(Math.hypot(centre[k], centre[k + 2])).toBeGreaterThanOrEqual(t.Inner);
    expect(scatterTrees(t, WORLD.Greenwood.Trees, land, 180, -60, grid.chunk, 0.5).length).toBeLessThan(scatterTrees(t, WORLD.Greenwood.Trees, land, 180, -60, grid.chunk, 1).length);
    const high = createLand(() => t.TreeLine + 1, WORLD);
    expect(scatterTrees(t, WORLD.Greenwood.Trees, high, 180, -60, grid.chunk, 1).length).toBe(0);
  });
});

describe('shadows and fog', () => {
  it('keeps the shadow box on the clearing, then follows the camera in steps', () => {
    const s = WORLD.Shadows;
    expect(shadowCentre(3, -5, s.FollowBeyond, s.Snap)).toEqual([0, 0]);
    const [x, z] = shadowCentre(101.3, -47.9, s.FollowBeyond, s.Snap);
    expect(x % s.Snap).toBe(0);
    expect(Math.abs(x - 101.3)).toBeLessThanOrEqual(s.Snap / 2);
    expect(Math.abs(z + 47.9)).toBeLessThanOrEqual(s.Snap / 2);
  });
  it('hazes close by, then fades to solid at the far end', () => {
    const [near, far, haze, frac] = [6, 560, 0.45, 0.12];
    const mid = near + (far - near) * frac;
    expect(fogAmount(near, near, far, haze, frac)).toBe(0);
    expect(fogAmount(mid, near, far, haze, frac)).toBeCloseTo(haze, 6);
    expect(fogAmount(far, near, far, haze, frac)).toBe(1);
    let last = 0;
    for (let d = 0; d <= far; d += 5) {
      const f = fogAmount(d, near, far, haze, frac);
      expect(f).toBeGreaterThanOrEqual(last - 1e-12);
      last = f;
    }
  });
});
