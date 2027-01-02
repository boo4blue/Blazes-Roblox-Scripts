// The clearing's shade trees (world/terrain/clearingShadeTrees.ts): 3–4 trees 6–14 m from the sapling, none over it.
import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/data/worldTypes';
import { ClearingShadeTrees } from '../../src/config/webTuning';
import { planShadeTrees, type AvoidSpot } from '../../src/world/terrain/clearingShadeTrees';
import { TREE_STRIDE } from '../../src/world/terrain/worldDecor';
import { createLand } from '../../src/world/terrain/worldHeight';

const land = createLand(() => 0, WORLD);
const rows = (a: Float32Array) => Array.from({ length: a.length / TREE_STRIDE }, (_, i) => Array.from(a.slice(i * TREE_STRIDE, (i + 1) * TREE_STRIDE)));

describe('clearing shade trees', () => {
  it('plants the set number, mostly broadleaf, in the ring around the sapling and apart', () => {
    const trees = rows(planShadeTrees(WORLD.Trees, land, []));
    expect(trees.length).toBe(ClearingShadeTrees.count);
    expect(trees.filter((t) => t[5] === 0).length).toBe(ClearingShadeTrees.conifers);
    expect(trees.every((t) => t[5] === 0 || t[5] === 1)).toBe(true);
    for (const [x, , z, h] of trees) {
      const r = Math.hypot(x, z);
      expect(r).toBeGreaterThanOrEqual(ClearingShadeTrees.radius[0]);
      expect(r).toBeLessThanOrEqual(ClearingShadeTrees.radius[1]);
      expect(h).toBeGreaterThan(0);
    }
    for (let i = 0; i < trees.length; i++)
      for (let j = i + 1; j < trees.length; j++) {
        expect(Math.hypot(trees[i][0] - trees[j][0], trees[i][2] - trees[j][2])).toBeGreaterThanOrEqual(ClearingShadeTrees.spacing);
        const d = Math.abs(Math.atan2(trees[i][2], trees[i][0]) - Math.atan2(trees[j][2], trees[j][0])) % (Math.PI * 2);
        expect(Math.min(d, Math.PI * 2 - d)).toBeGreaterThanOrEqual((ClearingShadeTrees.minAngle * Math.PI) / 180 - 1e-6);
      }
  });

  it('keeps off ponds and props, and is the same every time', () => {
    const avoid: AvoidSpot[] = [[8, 0, 3], [-6, 6, 2], [0, -10, 4]];
    const a = planShadeTrees(WORLD.Trees, land, avoid);
    expect(Array.from(a)).toEqual(Array.from(planShadeTrees(WORLD.Trees, land, avoid)));
    for (const [x, , z] of rows(a)) for (const [ax, az, ar] of avoid) expect(Math.hypot(x - ax, z - az)).toBeGreaterThanOrEqual(ar + ClearingShadeTrees.keepAway);
  });

  it('plants fewer rather than crowding when there is no room', () => {
    expect(planShadeTrees(WORLD.Trees, land, [[0, 0, 20]]).length).toBe(0);
  });
});
