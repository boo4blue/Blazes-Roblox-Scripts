// Tapping sub-branches / sub-roots (user 2026-12-06) and the Roots & Branches list order.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { LimbPick } from '../../src/config/webTuning';
import { pickLimb, type PickableLimb } from '../../src/game/growth/limbPick';
import { limbDepth, treeOrder } from '../../src/game/growth/limbTree';

interface L extends PickableLimb {
  name: string;
  parent: L | null;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function limb(name: string, pts: THREE.Vector3[], radius: number, parent: L | null = null, sealed = false): L {
  return { name, points: pts, parent, sealed, radiusAt: () => radius };
}
// A branch along +x from the trunk, split at x = 2 into two sub-branches.
const main = limb('B1', [v(0, 2, 0), v(1, 2, 0), v(2, 2, 0)], 0.08, null, true);
const a = limb('B1a', [v(2, 2, 0), v(3, 2.3, 0.3)], 0.03, main);
const b = limb('B1b', [v(2, 2, 0), v(3, 1.7, -0.3)], 0.03, main);
const root = limb('R1', [v(0, 0, 0), v(0, -1, 1)], 0.08);
const all = [main, root, a, b];
const down = (x: number, y: number, z: number) => new THREE.Ray(v(x, y + 5, z), v(0, -1, 0));
const from = (o: THREE.Vector3, at: THREE.Vector3) => new THREE.Ray(o, at.clone().sub(o).normalize());

describe('limb picking', () => {
  it('a tap on the middle of a limb picks it', () => {
    expect(pickLimb(all, down(1, 2, 0), LimbPick)?.limb.name).toBe('B1');
  });
  it('a tap on a sub-branch picks the sub-branch', () => {
    expect(pickLimb(all, down(2.8, 2.24, 0.24), LimbPick)?.limb.name).toBe('B1a');
    expect(pickLimb(all, down(2.8, 1.76, -0.24), LimbPick)?.limb.name).toBe('B1b');
  });
  it('at the split point a live sub-limb wins over the split parent', () => {
    expect(pickLimb(all, down(2, 2, 0), LimbPick)?.limb.name).toMatch(/B1[ab]/);
  });
  it('far away, a thin sub-branch is still tappable just off its line', () => {
    const cam = v(2.5, 2.15, 25);
    const target = v(2.5, 2.15 + 0.2, 0.15); // 20 cm off a 3 cm limb, 25 m away
    expect(pickLimb(all, from(cam, target), LimbPick)?.limb.name).toBe('B1a');
  });
  it('misses return null', () => {
    expect(pickLimb(all, down(10, 0, 10), LimbPick)).toBeNull();
  });
});

describe('limb tree order', () => {
  it('lists sub-limbs right under their parent, with depth', () => {
    expect(treeOrder([main, root, a, b]).map((l) => l.name)).toEqual(['B1', 'B1a', 'B1b', 'R1']);
    expect(treeOrder([a, root, main, b]).map((l) => l.name)).toEqual(['R1', 'B1', 'B1a', 'B1b']);
    expect(limbDepth(main)).toBe(0);
    expect(limbDepth(a)).toBe(1);
  });
});
