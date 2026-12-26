import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { leafClumps, saplingLeafCards } from '../../src/world/saplingLeafCards';
import { SaplingLeafCards } from '../../src/config/webTuning';

/** Two stylised clumps of leaf triangles (positions, colours and clump centres as stylizeLeaves writes them). */
function fakeLeaves(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const clump: number[] = [];
  const add = (cx: number, cy: number, cz: number, rgb: [number, number, number]) => {
    for (const [dx, dy, dz] of [[0.1, 0, 0], [-0.1, 0.05, 0], [0, 0.1, 0.1], [0, -0.05, -0.1], [0.05, 0, 0.05], [-0.05, 0.05, -0.05]]) {
      pos.push(cx + dx, cy + dy, cz + dz);
      col.push(...rgb);
      clump.push(cx, cy, cz);
    }
  };
  add(0.2, 1.0, 0, [0.3, 0.6, 0.2]);
  add(-0.2, 1.3, 0.1, [0.4, 0.7, 0.25]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('clump', new THREE.Float32BufferAttribute(clump, 3));
  return g;
}

describe('sapling leaf cards', () => {
  it('finds each clump with its centre, radius and colour', () => {
    const c = leafClumps(fakeLeaves());
    expect(c.length).toBe(2);
    expect(c[0].colour[1]).toBeCloseTo(0.6, 5);
    expect(c[0].r).toBeGreaterThanOrEqual(SaplingLeafCards.minRadius);
  });
  it('draws every clump as leaf-picture clusters with the forest attributes', () => {
    const g = saplingLeafCards(fakeLeaves(), 42)!;
    for (const a of ['position', 'normal', 'uv', 'color', 'leaf', 'clump', 'crown', 'wind']) expect(g.getAttribute(a), a).toBeTruthy();
    const wind = g.getAttribute('wind');
    for (let i = 0; i < wind.count; i++) {
      expect(wind.getX(i)).toBeGreaterThanOrEqual(0);
      expect(wind.getX(i)).toBeLessThanOrEqual(1);
    }
    // At least TreeShape.leafMinClusters clusters of 3 squares (2 triangles each) per clump.
    expect(g.getAttribute('position').count).toBeGreaterThanOrEqual(2 * 3 * 3 * 6);
    // Same seed, same tree.
    expect(Array.from(saplingLeafCards(fakeLeaves(), 42)!.getAttribute('position').array)).toEqual(Array.from(g.getAttribute('position').array));
  });
  it('has nothing to draw without leaves, and refuses unstylised leaves', () => {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('clump', new THREE.Float32BufferAttribute([], 3));
    expect(saplingLeafCards(empty, 1)).toBeNull();
    const raw = fakeLeaves();
    raw.deleteAttribute('clump');
    expect(() => saplingLeafCards(raw, 1)).toThrow();
  });
});
