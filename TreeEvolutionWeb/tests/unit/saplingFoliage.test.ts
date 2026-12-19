// The player's tree from the WebAssembly core, given the stylised foliage attributes in JS.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LAYOUT_KEYS, TreeCoreWasm, type LayoutKey } from '../../src/wasm/coreBridge';
import { toGeometry } from '../../src/render/meshAdapter';
import { stylizeBark, stylizeLeaves } from '../../src/world/saplingFoliage';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';

const world = (tuningJson as unknown as Tuning).World;
let core: TreeCoreWasm;
beforeAll(async () => {
  core = await TreeCoreWasm.load(readFileSync(new URL('../../src/wasm/tree_core.wasm', import.meta.url)));
  core.generateLayout(Object.fromEntries(LAYOUT_KEYS.map((k) => [k, world[k]])) as Record<LayoutKey, number>);
});

describe('sapling foliage', () => {
  it('groups the leaf pieces into a few clumps and grades them cool low -> warm high', () => {
    const s = core.buildSapling(world.SaplingHeight, world.SaplingTrunkRadius, world.SaplingBranches, world.SaplingRoots, world.Seed ^ 0x5a9);
    const before = Float32Array.from(s.leaves!.colors);
    const g = toGeometry(s.leaves!, true);
    const clumps = stylizeLeaves(g);
    expect(clumps).toBeGreaterThan(1);
    expect(clumps).toBeLessThan(40);
    expect(g.getAttribute('leaf').count).toBe(g.getAttribute('position').count);
    expect(g.getAttribute('clump').itemSize).toBe(3);
    expect(Array.from(s.leaves!.colors)).toEqual(Array.from(before)); // the core's arrays stay untouched
    // Top leaves warmer (more red relative to blue) than bottom ones.
    const pos = g.getAttribute('position');
    const col = g.getAttribute('color');
    const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute);
    let lo = 0;
    let hi = 0;
    for (let i = 0; i < pos.count; i++) {
      const warm = col.getX(i) / Math.max(col.getZ(i), 1e-3);
      if (pos.getY(i) < box.min.y + 0.1) lo = Math.max(lo, warm);
      if (pos.getY(i) > box.max.y - 0.1) hi = Math.max(hi, warm);
    }
    expect(hi).toBeGreaterThan(lo);
  });

  it('darkens bark at the ground', () => {
    const s = core.buildSapling(world.SaplingHeight, world.SaplingTrunkRadius, world.SaplingBranches, world.SaplingRoots, world.Seed ^ 0x5a9);
    const g = toGeometry(s.bark!, false);
    const before = g.getAttribute('color').clone();
    stylizeBark(g);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i)) < 0.005) expect(g.getAttribute('color').getX(i)).toBeLessThan(before.getX(i) + 1e-6);
    }
  });
});
