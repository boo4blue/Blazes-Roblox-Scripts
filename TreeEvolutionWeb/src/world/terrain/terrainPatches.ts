// Which pieces of open-world terrain to draw, and their meshes (pure; three.js-free). The terrain is a
// grid of tiles; the tile under the camera splits into chunks, and chunks near the camera are finer.
// The core terrain square (the clearing, built by the C++ core) is the middle chunk of the centre tile:
// it is never built here, and the centre tile's far mesh leaves a hole for it. Every patch has a skirt
// on its edges that hangs down, hiding cracks where neighbours of different detail meet.
import type { Rgb, WorldGrid, WorldGridTuning } from '../../data/worldTypes';

export interface PatchSpec {
  key: string;
  x0: number;
  z0: number;
  size: number;
  cell: number;
  /** Half side of a centred square left out (the core terrain), 0 for none. */
  hole: number;
  /** m from the camera to the patch's edge (0 inside it). */
  dist: number;
}

export interface TileView {
  tile: PatchSpec;
  /** The tile's chunks when it is split (the core square left out), otherwise null. */
  chunks: PatchSpec[] | null;
}

export interface PatchArrays {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  indices: Uint32Array;
}

export type HeightFn = (x: number, z: number) => number;
export type ColorFn = (x: number, z: number, h: number, ny: number, out: Rgb) => Rgb;

/** m from (px, pz) to the square [x0, x0 + size]², 0 inside. */
export function rectDistance(px: number, pz: number, x0: number, z0: number, size: number): number {
  const dx = Math.max(x0 - px, 0, px - (x0 + size));
  const dz = Math.max(z0 - pz, 0, pz - (z0 + size));
  return Math.hypot(dx, dz);
}

export function skirtDepth(g: WorldGridTuning, cell: number): number {
  return g.SkirtBase + g.SkirtPerCell * cell;
}

/** Tiles within `view` m of the camera, each whole or split into chunks. */
export function selectPatches(grid: WorldGrid, g: WorldGridTuning, camX: number, camZ: number, view: number): TileView[] {
  const out: TileView[] = [];
  const n = g.TileRings;
  for (let a = -n; a <= n; a++) {
    for (let b = -n; b <= n; b++) {
      const x0 = -grid.tile / 2 + a * grid.tile;
      const z0 = -grid.tile / 2 + b * grid.tile;
      const dist = rectDistance(camX, camZ, x0, z0, grid.tile);
      if (dist > view) continue;
      const centre = a === 0 && b === 0;
      const tile: PatchSpec = { key: `t:${a}:${b}`, x0, z0, size: grid.tile, cell: g.FarCell, hole: centre ? grid.coreHalf : 0, dist };
      let chunks: PatchSpec[] | null = null;
      if (dist < g.SplitWithin) {
        chunks = [];
        for (let i = 0; i < g.ChunksPerTile; i++) {
          for (let j = 0; j < g.ChunksPerTile; j++) {
            const cx = x0 + i * grid.chunk;
            const cz = z0 + j * grid.chunk;
            if (centre && cx === -grid.coreHalf && cz === -grid.coreHalf) continue; // the core square
            const d = rectDistance(camX, camZ, cx, cz, grid.chunk);
            const cell = d < g.FineWithin ? g.FineCell : g.MidCell;
            chunks.push({ key: chunkKey(cx, cz, cell), x0: cx, z0: cz, size: grid.chunk, cell, hole: 0, dist: d });
          }
        }
      }
      out.push({ tile, chunks });
    }
  }
  return out;
}

export function chunkKey(x0: number, z0: number, cell: number): string {
  return `c:${x0}:${z0}:${cell}`;
}

/** Adds the quad t0-t1-b1-b0 facing outward (ox, oz). */
function pushSkirtQuad(pos: number[], idx: number[], t0: number, t1: number, b1: number, b0: number, ox: number, oz: number): void {
  const ax = pos[t1 * 3] - pos[t0 * 3];
  const ay = pos[t1 * 3 + 1] - pos[t0 * 3 + 1];
  const az = pos[t1 * 3 + 2] - pos[t0 * 3 + 2];
  const bx = pos[b0 * 3] - pos[t0 * 3];
  const by = pos[b0 * 3 + 1] - pos[t0 * 3 + 1];
  const bz = pos[b0 * 3 + 2] - pos[t0 * 3 + 2];
  // Normal of triangle (t0, t1, b0) = a × b; only its x / z matter.
  const nx = ay * bz - az * by;
  const nz = ax * by - ay * bx;
  if (nx * ox + nz * oz >= 0) idx.push(t0, t1, b0, t1, b1, b0);
  else idx.push(t0, b0, t1, t1, b0, b1);
}

/** A copy of vertex v `depth` m lower (same normal and colour); returns its index. */
function dropVertex(pos: number[], nor: number[], col: number[], v: number, depth: number): number {
  const i = pos.length / 3;
  pos.push(pos[v * 3], pos[v * 3 + 1] - depth, pos[v * 3 + 2]);
  nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
  col.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2]);
  return i;
}

/** A row of skirt quads under the top vertices `top` (in order), facing (ox, oz). */
function addSkirt(pos: number[], nor: number[], col: number[], idx: number[], top: number[], depth: number, ox: number, oz: number): void {
  const bottom = top.map((v) => dropVertex(pos, nor, col, v, depth));
  for (let k = 0; k + 1 < top.length; k++) pushSkirtQuad(pos, idx, top[k], top[k + 1], bottom[k + 1], bottom[k], ox, oz);
}

/** Terrain mesh of one patch: a height grid with normals from the surrounding samples (so they match
 *  across patches), colours from `color`, quads inside the hole left out and a skirt on all four edges. */
export function buildPatch(spec: PatchSpec, height: HeightFn, color: ColorFn, skirt: number): PatchArrays {
  const n = Math.round(spec.size / spec.cell);
  const c = spec.cell;
  const w = n + 3; // samples with a one-cell border for normals
  const hs = new Float64Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) hs[j * w + i] = height(spec.x0 + (i - 1) * c, spec.z0 + (j - 1) * c);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const rgb: Rgb = [0, 0, 0];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = spec.x0 + i * c;
      const z = spec.z0 + j * c;
      const s = (j + 1) * w + (i + 1);
      const h = hs[s];
      const gx = (hs[s + 1] - hs[s - 1]) / (2 * c);
      const gz = (hs[s + w] - hs[s - w]) / (2 * c);
      const len = Math.hypot(gx, 1, gz);
      pos.push(x, h, z);
      nor.push(-gx / len, 1 / len, -gz / len);
      color(x, z, h, 1 / len, rgb);
      col.push(rgb[0], rgb[1], rgb[2]);
    }
  }
  const idx: number[] = [];
  const at = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      if (spec.hole > 0) {
        const cx = spec.x0 + (i + 0.5) * c;
        const cz = spec.z0 + (j + 0.5) * c;
        if (Math.abs(cx) < spec.hole && Math.abs(cz) < spec.hole) continue;
      }
      const a = at(i, j);
      const b = at(i + 1, j);
      const cc = at(i + 1, j + 1);
      const d = at(i, j + 1);
      idx.push(a, d, cc, a, cc, b); // counter-clockwise seen from above
    }
  }
  if (skirt > 0) {
    const row = (j: number) => Array.from({ length: n + 1 }, (_, i) => at(i, j));
    const column = (i: number) => Array.from({ length: n + 1 }, (_, j) => at(i, j));
    addSkirt(pos, nor, col, idx, row(0), skirt, 0, -1);
    addSkirt(pos, nor, col, idx, row(n), skirt, 0, 1);
    addSkirt(pos, nor, col, idx, column(0), skirt, -1, 0);
    addSkirt(pos, nor, col, idx, column(n), skirt, 1, 0);
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}

/** A skirt around the outside of the centred square of half side `half` (the core terrain, which has
 *  none), `cell` m between its vertices, facing outward. */
export function buildSquareSkirt(half: number, cell: number, height: HeightFn, color: ColorFn, depth: number): PatchArrays {
  const n = Math.round((2 * half) / cell);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const rgb: Rgb = [0, 0, 0];
  const e = cell;
  const vertex = (x: number, z: number): number => {
    const h = height(x, z);
    const gx = (height(x + e, z) - height(x - e, z)) / (2 * e);
    const gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    const len = Math.hypot(gx, 1, gz);
    pos.push(x, h, z);
    nor.push(-gx / len, 1 / len, -gz / len);
    color(x, z, h, 1 / len, rgb);
    col.push(rgb[0], rgb[1], rgb[2]);
    return pos.length / 3 - 1;
  };
  const side = (x0: number, z0: number, dx: number, dz: number) => Array.from({ length: n + 1 }, (_, k) => vertex(x0 + dx * k * cell, z0 + dz * k * cell));
  addSkirt(pos, nor, col, idx, side(-half, -half, 1, 0), depth, 0, -1);
  addSkirt(pos, nor, col, idx, side(-half, half, 1, 0), depth, 0, 1);
  addSkirt(pos, nor, col, idx, side(-half, -half, 0, 1), depth, -1, 0);
  addSkirt(pos, nor, col, idx, side(half, -half, 0, 1), depth, 1, 0);
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}
