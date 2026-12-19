import { describe, expect, it } from 'vitest';
import { TreeShape } from '../../src/config/webTuning';
import { buildLeafCards, buildTree, clusterPlan, leafCardTexture, variantCount, type ShapeKind, type TreePalette } from '../../src/world/terrain/treeShapes';
import { treeVariant } from '../../src/world/terrain/worldDecor';
import { giantGeometry } from '../../src/world/terrain/areaDecorModels';
import type { WorldDecorTuning } from '../../src/data/worldTypes';

const palette: TreePalette = { trunk: [0.12, 0.08, 0.05], low: [0.04, 0.12, 0.06], high: [0.2, 0.32, 0.07] };
const KINDS: ShapeKind[] = ['conifer', 'broadleaf', 'dead'];
const tris = (g: { getAttribute(n: string): { count: number } }) => g.getAttribute('position').count / 3;

describe('tree shapes', () => {
  it('every variant stays inside the triangle budget', () => {
    for (const kind of KINDS) {
      for (let v = 0; v < variantCount(kind); v++) {
        expect(tris(buildTree(kind, 'near', v, palette))).toBeLessThanOrEqual(TreeShape.maxTrianglesNear);
        expect(tris(buildTree(kind, 'far', v, palette))).toBeLessThanOrEqual(TreeShape.maxTrianglesFar);
        expect(tris(buildTree(kind, 'near', v, palette, 17))).toBeLessThanOrEqual(TreeShape.maxTrianglesNearTall);
      }
    }
  });

  it('is the same every time for a variant, and variants differ', () => {
    const a = buildTree('broadleaf', 'near', 1, palette).getAttribute('position').array;
    const b = buildTree('broadleaf', 'near', 1, palette).getAttribute('position').array;
    const c = buildTree('broadleaf', 'near', 2, palette).getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it('has the foliage attributes, leaves on the canopy and a still base', () => {
    const g = buildTree('broadleaf', 'near', 0, palette);
    const pos = g.getAttribute('position');
    const leaf = g.getAttribute('leaf');
    const wind = g.getAttribute('wind');
    expect(g.getAttribute('clump').itemSize).toBe(3);
    let leaves = 0;
    let minLeafY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (leaf.getX(i) > 0.5) {
        leaves++;
        minLeafY = Math.min(minLeafY, pos.getY(i));
      }
      if (pos.getY(i) <= 0.001) expect(wind.getX(i)).toBe(0);
    }
    expect(leaves).toBeGreaterThan(0);
    expect(minLeafY).toBeGreaterThan(0.25); // a clear trunk under the canopy (card corners hang a little lower than puffs did)
  });

  it('flares the trunk into roots at the ground', () => {
    const g = buildTree('conifer', 'near', 0, palette);
    const pos = g.getAttribute('position');
    const leaf = g.getAttribute('leaf');
    let ground = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (leaf.getX(i) > 0.5) continue;
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (pos.getY(i) === 0 && r < 0.09) ground = Math.max(ground, r);
      if (Math.abs(pos.getY(i) - 0.32) < 0.03) {
        lo = Math.min(lo, pos.getX(i));
        hi = Math.max(hi, pos.getX(i));
      }
    }
    const up = (hi - lo) / 2; // the trunk's radius there (it wanders off the axis by design)
    expect(ground).toBeGreaterThan(up * 1.8);
  });

  it('has leaf cards for leafy kinds only, with uvs, and a padded leaf texture', () => {
    expect(buildLeafCards('dead', 0, palette)).toBeNull();
    if (TreeShape.leafPuffs) {
      expect(buildLeafCards('broadleaf', 0, palette)?.getAttribute('uv')).toBeTruthy();
    } else {
      // Canopies are made only of cards, inside buildTree: every tree has uvs, near and far.
      expect(buildLeafCards('broadleaf', 0, palette)).toBeNull();
      for (const kind of KINDS) for (const detail of ['near', 'far'] as const) expect(buildTree(kind, detail, 0, palette).getAttribute('uv')).toBeTruthy();
    }
    const tex = leafCardTexture();
    const data = tex.image.data as Uint8Array;
    const size = tex.image.width;
    for (let x = 0; x < size; x++) expect(data[x * 4 + 3]).toBe(0); // clear top row
    const covered = data.filter((_, i) => i % 4 === 3 && data[i] > 0).length / (size * size);
    expect(covered).toBeGreaterThan(0.1);
    expect(covered).toBeLessThan(0.65); // small scattered leaves with bare gaps between
    // Wood samples the centre (uv 0.5, 0.5) in the shadow pass: it must be opaque.
    const c = Math.floor(size / 2);
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) expect(data[((c + dy) * size + c + dx) * 4 + 3]).toBe(255);
  });

  it('picks a stable variant per spot, spread over all variants', () => {
    expect(treeVariant(12.5, -40.25, 4)).toBe(treeVariant(12.5, -40.25, 4));
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(treeVariant(i * 7.3, i * -3.1, 4));
    expect(seen.size).toBe(4);
  });

  it('gives the Elder Grove giants a leaf-card crown when trees are made only of cards', () => {
    const decor = { Giants: { Size: [38, 58], TrunkColor: [0.2, 0.15, 0.1], CrownColors: [[0.1, 0.2, 0.1], [0.3, 0.4, 0.2]] } } as unknown as WorldDecorTuning;
    const g = giantGeometry(decor);
    const leaf = g.getAttribute('leaf');
    if (TreeShape.leafPuffs) {
      expect(leaf).toBeFalsy();
      return;
    }
    expect(g.getAttribute('uv')).toBeTruthy();
    let leaves = 0;
    for (let i = 0; i < leaf.count; i++) leaves += leaf.getX(i);
    expect(leaves).toBeGreaterThan(0); // cards
    expect(leaves).toBeLessThan(leaf.count); // and wood
    // Crown: 5 blobs, at most leafMaxClusterScale × the base clusters each, 3 squares (6 triangles) per cluster.
    expect(tris(g)).toBeLessThanOrEqual(5 * TreeShape.giantCardsPerBlob * TreeShape.leafMaxClusterScale * 6 + 200);
  });

  it('keeps leaf cards the same size in the world: bigger trees get more clusters, not bigger cards', () => {
    const small = clusterPlan(0.15, 8, 8);
    const big = clusterPlan(0.15, 8, 14);
    expect(big.count).toBeGreaterThan(small.count);
    expect(small.card * 8).toBeCloseTo(TreeShape.leafCardMetres, 1);
    expect(big.card * 14).toBeCloseTo(TreeShape.leafCardMetres, 1);
    // Past the cap the cards grow instead of the clusters running away.
    const huge = clusterPlan(0.2, 8, 200);
    expect(huge.count).toBe(8 * TreeShape.leafMaxClusterScale);
    expect(huge.card * 200).toBeGreaterThan(TreeShape.leafCardMetres);
  });
});
