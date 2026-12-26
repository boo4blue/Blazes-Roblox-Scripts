// Limb path upkeep (user 2026-12-12: "some of the roots kind of get stuck ... whenever I try and pull back, it just gets
// stuck in that one spot" + "whenever I pull back, I never want it to take me out of the branch"): loops are cut out,
// older saves are untangled, long limbs thin their old points, and the steered limb keeps a stub.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import tuningJson from '../../src/data/tuning.json';
import type { Tuning } from '../../src/data/types';
import { GROWTH as G } from '../../src/data/growthTypes';
import { TreeResources } from '../../src/game/treeResources';
import { LimbNetwork, type GrowthContext } from '../../src/game/growth/limbNetwork';
import { createSurfaceSpace } from '../../src/game/growth/growthSteering';
import { UndergroundField } from '../../src/world/underground/undergroundField';
import { LimbGroup } from '../../src/game/growth/limbGroup';

const flat = () => 0;

function setup() {
  const resources = new TreeResources();
  resources.configure((tuningJson as unknown as Tuning).Resources);
  const field = new UndergroundField(G.Underground, new THREE.Vector3(), flat);
  const network = new LimbNetwork(G, new THREE.Vector3(), 0.042, flat);
  const rs = field.rootSpace();
  const bs = createSurfaceSpace(flat, G.Branches.MinGroundClearance, G.Branches.MaxHeight, () => []);
  const space = (k: 'root' | 'branch' | 'vine') => (k === 'root' ? rs : bs);
  network.createStarting(space);
  const ctx: GrowthContext = { resources, rootReachBonus: 5, boostFactor: 1, space };
  return { resources, field, network, ctx };
}

describe('limb paths', () => {
  it('a root grinding on a rock does not pile up length in one spot', () => {
    const s = setup();
    const rock = s.field.objects.filter((o) => o.kind === 'rock').sort((a, b) => a.pos.length() - b.pos.length())[0];
    const r = s.network.ofKind('root')[1];
    for (let i = 0; i < 3000; i++) {
      s.resources.add('NatureEnergy', 100);
      const d = rock.pos.clone().sub(r.tip());
      const aim = { yaw: (Math.atan2(d.z, d.x) * 180) / Math.PI + Math.sin(i * 0.05) * 40, pitch: (Math.asin(d.y / d.length()) * 180) / Math.PI };
      s.network.step(r, { forward: 1, turn: 0, vertical: 0, aim }, 0.05, s.ctx);
    }
    // Before the fix: 36.8 m of path, 45 points within 0.3 m of the tip.
    let close = 0;
    for (let i = 0; i < r.points.length - 5; i++) if (r.points[i].distanceTo(r.tip()) < 0.3) close++;
    expect(close).toBeLessThan(6);
    expect(r.length).toBeLessThan(r.tip().distanceTo(r.base()) * 3 + 2);
    // Pulling back now leaves that spot quickly.
    const at = r.tip().clone();
    for (let i = 0; i < 40; i++) s.network.step(r, { forward: -1, turn: 0, vertical: 0 }, 0.05, s.ctx);
    expect(r.tip().distanceTo(at)).toBeGreaterThan(0.3);
  });

  it('untangles a looped path from an older save, keeping the tip', () => {
    const s = setup();
    const r = s.network.ofKind('root')[0];
    const tip0 = r.tip().clone();
    // A small circle of 40 points round the tip, then the tip again (what grinding used to leave).
    const tip = r.points.pop()!;
    for (let k = 0; k < 40; k++) r.points.push(tip0.clone().add(new THREE.Vector3(Math.cos(k) * 0.05, 0, Math.sin(k) * 0.05)));
    r.points.push(tip);
    r.changed();
    const before = r.length;
    const cut = r.untangle();
    expect(cut).toBeGreaterThan(before * 0.5);
    expect(r.tip().distanceTo(tip0)).toBeLessThan(1e-9);
  });

  it('a long limb thins its old points instead of stretching one segment', () => {
    const s = setup();
    const r = s.network.ofKind('root')[0];
    s.ctx.rootReachBonus = 50;
    for (let i = 0; i < 6000; i++) {
      s.resources.add('NatureEnergy', 100);
      s.network.step(r, { forward: 1, turn: 0.15 * Math.sin(i * 0.01), vertical: 0 }, 0.05, s.ctx);
    }
    expect(r.points.length).toBeLessThanOrEqual(r.t.MaxPoints);
    let longest = 0;
    for (let i = 1; i < r.points.length; i++) longest = Math.max(longest, r.points[i].distanceTo(r.points[i - 1]));
    // Even segments: none much longer than the path shared out over the points (before: one 80 m chord).
    expect(longest).toBeLessThan(Math.max(r.t.SegmentLength * 4, (4 * r.length) / r.t.MaxPoints));
  });

  it('the steered split tip keeps a stub; the pile pulls back together down to where each joined', () => {
    const s = setup();
    s.resources.add('NatureEnergy', 1e3);
    const b = s.network.ofKind('branch')[0];
    for (let i = 0; i < 60; i++) s.network.step(b, { forward: 1, turn: 0, vertical: 0 }, 0.05, s.ctx);
    const r = s.network.split(b, s.ctx);
    expect(r.ok).toBe(true);
    const kid = r.ok ? r.children[0] : b;
    for (let i = 0; i < 400; i++) s.network.step(kid, { forward: -1, turn: 0, vertical: 0, floor: G.Path.SteeredStubLength }, 0.05, s.ctx);
    expect(s.network.limbs.includes(kid)).toBe(true);
    expect(kid.length).toBeCloseTo(G.Path.SteeredStubLength, 3);
    // Pile: members come back with the steered limb, never past their join point.
    const [x, y] = s.network.ofKind('branch').filter((l) => !l.sealed && !l.parent);
    const grp = new LimbGroup(G.Combine);
    grp.toggle(x, y);
    const joined = grp.joinedLength(y);
    y.extend(new THREE.Vector3(0, 1, 0), 0.8); // its bridge
    for (let i = 0; i < 400; i++) s.network.step(y, { forward: -1, turn: 0, vertical: 0, floor: grp.joinedLength(y) }, 0.05, s.ctx);
    expect(y.length).toBeCloseTo(joined, 3);
  });
});
