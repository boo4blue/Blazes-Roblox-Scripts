import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TunnelNetwork } from '../../src/game/underground/tunnelNetwork';
import { tunnelGeometry } from '../../src/world/underground/tunnelView';
import { Limb } from '../../src/game/growth/limb';
import { GROWTH } from '../../src/data/growthTypes';

const T = GROWTH.Tunnels;
const flat = () => 0; // ground at y = 0

/** A root along +x at depth `y`, `n` points 0.12 m apart. */
function root(id: number, n: number, y = -1): Limb {
  const pts = Array.from({ length: n }, (_, i) => new THREE.Vector3(i * 0.12, y, 0));
  return new Limb(id, 'root', `Root ${id}`, GROWTH.Roots, 0.03, pts, 0, 0);
}

const grow = (l: Limb, to: THREE.Vector3) => {
  l.points.push(to);
  l.version++;
};

describe('tunnel network', () => {
  it('a root carves a tunnel along its path, wider than the root', () => {
    const net = new TunnelNetwork(T, flat);
    const r = root(1, 10);
    net.update([r]);
    expect(net.paths.length).toBe(1);
    expect(net.nodeCount).toBe(10);
    expect(net.openAt(new THREE.Vector3(0.5, -1, 0))).toBe(true);
    const rootR = r.radiusAt(0.48 / r.length);
    const wall = Math.max(rootR * T.Widen, T.MinRadius);
    expect(wall).toBeGreaterThan(rootR);
    expect(net.openAt(new THREE.Vector3(0.48, -1, wall * 0.9))).toBe(true); // wider than the root itself
    expect(net.openAt(new THREE.Vector3(0.48, -1, wall * 1.1))).toBe(false);
    expect(net.openAt(new THREE.Vector3(0.5, -1, 0.5))).toBe(false);
  });

  it('the tunnel stays open after the root is pulled back, and after it is gone', () => {
    const net = new TunnelNetwork(T, flat);
    const r = root(1, 20);
    net.update([r]);
    r.points.length = 5;
    r.version++;
    net.update([r]);
    expect(net.nodeCount).toBe(20);
    expect(net.openAt(new THREE.Vector3(2, -1, 0))).toBe(true);
    net.update([]);
    expect(net.openAt(new THREE.Vector3(2, -1, 0))).toBe(true);
  });

  it('regrowing along the old tunnel reuses it; growing another way branches a new one', () => {
    const net = new TunnelNetwork(T, flat);
    const r = root(1, 20);
    net.update([r]);
    r.points.length = 10;
    r.version++;
    net.update([r]);
    // Back along the same line: no new tunnel.
    for (let i = 10; i < 15; i++) grow(r, new THREE.Vector3(i * 0.12 + 0.01, -1, 0));
    net.update([r]);
    expect(net.paths.length).toBe(1);
    // Off sideways: a branch.
    for (let i = 15; i < 20; i++) grow(r, new THREE.Vector3(1.68, -1, (i - 14) * 0.12));
    net.update([r]);
    expect(net.paths.length).toBe(2);
    expect(net.openAt(new THREE.Vector3(1.68, -1, 0.5))).toBe(true);
    expect(net.openAt(new THREE.Vector3(2.2, -1, 0))).toBe(true); // the old straight tunnel is still there
  });

  it('the moving tip drags the tunnel end without making new tunnels', () => {
    const net = new TunnelNetwork(T, flat);
    const r = root(1, 5);
    net.update([r]);
    for (let k = 1; k <= 5; k++) {
      r.tip().x += 0.02;
      r.version++;
      net.update([r]);
    }
    expect(net.paths.length).toBe(1);
    expect(net.nodeCount).toBe(5);
    expect(net.paths[0].nodes[4].x).toBeCloseTo(0.58, 5);
  });

  it('no tunnel right under the surface', () => {
    const net = new TunnelNetwork(T, flat);
    net.update([root(1, 6, -T.MinDepth * 0.5)]);
    expect(net.openLength).toBe(0);
    expect(tunnelGeometry(net.paths[0])).toBeNull();
  });

  it('saves and restores (and keeps following the same root)', () => {
    const net = new TunnelNetwork(T, flat);
    const r = root(1, 12);
    net.update([r]);
    const back = new TunnelNetwork(T, flat);
    back.restore(JSON.parse(JSON.stringify(net.toSave())));
    expect(back.nodeCount).toBe(12);
    expect(back.openAt(new THREE.Vector3(0.7, -1, 0))).toBe(true);
    grow(r, new THREE.Vector3(12 * 0.12, -1, 0));
    back.update([r]);
    expect(back.paths.length).toBe(1);
    expect(back.nodeCount).toBe(13);
  });

  it('past MaxNodes the oldest unused tunnels are filled in', () => {
    const net = new TunnelNetwork({ ...T, MaxNodes: 30 }, flat);
    net.update([root(1, 20)]);
    net.update([]); // root 1 gone: its tunnel is unused
    const r2 = root(2, 20, -2);
    net.update([r2]);
    expect(net.nodeCount).toBe(20);
    expect(net.paths[0].nodes[0].y).toBe(-2);
  });

  it('builds an inside-out tube for open stretches', () => {
    const net = new TunnelNetwork(T, flat);
    net.update([root(1, 8)]);
    const g = tunnelGeometry(net.paths[0])!;
    expect(g.getAttribute('position').count).toBe(8 * 7);
    expect(g.index!.count).toBe(7 * 7 * 6);
  });
});
