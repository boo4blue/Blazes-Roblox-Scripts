// Runs the WebAssembly build of TreeCore in Node and checks the bridge: layout determinism and
// completeness, mesh sanity after the Unreal -> three.js conversion (winding, normals, bounds).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { LAYOUT_KEYS, PROP_KINDS, TreeCoreWasm, type LayoutKey, type MeshArrays } from '../../src/wasm/coreBridge';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';

let core: TreeCoreWasm;
const world = (tuningJson as unknown as Tuning).World;
const layoutValues = Object.fromEntries(LAYOUT_KEYS.map((k) => [k, world[k]])) as Record<LayoutKey, number>;

beforeAll(async () => {
  core = await TreeCoreWasm.load(readFileSync(new URL('../../src/wasm/tree_core.wasm', import.meta.url)));
});

function checkMesh(m: MeshArrays) {
  const v = m.positions.length / 3;
  expect(m.normals.length).toBe(v * 3);
  expect(m.indices.length % 3).toBe(0);
  let agree = 0;
  let total = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
    expect(Math.max(a, b, c)).toBeLessThan(v);
    const p = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]];
    const [pa, pb, pc] = [p(a), p(b), p(c)];
    const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    // three.js front face = counter-clockwise: normal = e1 x e2
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const vn = [0, 1, 2].map((k) => m.normals[a * 3 + k] + m.normals[b * 3 + k] + m.normals[c * 3 + k]);
    total++;
    if (n[0] * vn[0] + n[1] * vn[1] + n[2] * vn[2] >= 0) agree++;
  }
  return agree / Math.max(total, 1);
}

describe('wasm core', () => {
  it('layout is deterministic and has every prop kind', () => {
    const a = core.generateLayout(layoutValues);
    const b = core.generateLayout(layoutValues);
    expect(a).toEqual(b);
    for (const kind of PROP_KINDS) expect(a.some((p) => p.kind === kind)).toBe(true);
    expect(core.decorCount()).toBeGreaterThan(1000);
  });

  it('prop positions do not depend on decor density (save keys stay valid)', () => {
    const full = core.generateLayout(layoutValues);
    const sparse = core.generateLayout({ ...layoutValues, GrassClumps: 400, SmallFerns: 10 });
    expect(sparse).toEqual(full);
  });

  it('terrain is up-facing and props sit on the ground', () => {
    const props = core.generateLayout(layoutValues);
    const terrain = core.buildTerrain()!;
    expect(checkMesh(terrain)).toBeGreaterThan(0.99);
    let upSum = 0;
    for (let i = 1; i < terrain.normals.length; i += 3) upSum += terrain.normals[i];
    expect(upSum / (terrain.normals.length / 3)).toBeGreaterThan(0.9);
    const rock = props.find((p) => p.kind === 'MossyBoulder')!;
    expect(Math.abs(rock.position[1] - core.groundHeight(rock.position[0], rock.position[2]))).toBeLessThan(0.05);
  });

  it('every prop builds with front faces matching normals', () => {
    const props = core.generateLayout(layoutValues);
    for (const p of props) {
      const built = core.buildProp(p.index, 45);
      const meshes = built.slots.filter((s): s is MeshArrays => s !== null);
      expect(meshes.length).toBeGreaterThan(0);
      expect(built.selectRadius).toBeGreaterThan(0.4);
      // Foliage is two-sided and thin shells can be open, so require a strong majority overall.
      for (const m of meshes) expect(checkMesh(m)).toBeGreaterThan(0.8);
    }
  });

  it('sapling and chunks build', () => {
    core.generateLayout(layoutValues);
    const s = core.buildSapling(world.SaplingHeight, world.SaplingTrunkRadius, world.SaplingBranches, world.SaplingRoots, world.Seed ^ 0x5a9);
    expect(s.bark && s.leaves).toBeTruthy();
    expect(s.crownTop[1]).toBeGreaterThan(1.0);
    expect(checkMesh(s.bark!)).toBeGreaterThan(0.95);
    const n = core.buildChunks(world.SmallChunkSize, world.SmallCullDistance, world.TreeSectors, world.TreeLowDetailDistance);
    expect(n).toBeGreaterThan(10);
    let tris = 0;
    for (let i = 0; i < n; i++) {
      const c = core.readChunk(i);
      tris += ((c.surface?.indices.length ?? 0) + (c.foliage?.indices.length ?? 0)) / 3;
    }
    core.freeChunks();
    expect(tris).toBeGreaterThan(100000);
    expect(tris).toBeLessThan(400000);
  });

  it('icons have strokes inside the unit box', () => {
    for (let id = 1; id < 26; id++) {
      const strokes = core.iconStrokes(id);
      expect(strokes.length).toBeGreaterThan(0);
      for (const s of strokes) for (const v of s.points) expect(v).toBeGreaterThanOrEqual(-0.01), expect(v).toBeLessThanOrEqual(1.01);
    }
  });
});
