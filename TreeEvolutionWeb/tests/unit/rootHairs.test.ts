import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hairRoots, hairSpots } from '../../src/world/growth/rootHairs';
import { TipAura } from '../../src/world/growth/tipAura';
import { RootHairLook as H, TipAuraLook as A } from '../../src/config/webTuning';
import type { Limb } from '../../src/game/growth/limb';

const line = (length: number, step = 0.12) => {
  const pts: THREE.Vector3[] = [];
  for (let s = 0; s <= length + 1e-9; s += step) pts.push(new THREE.Vector3(s, -1, 0));
  return pts;
};
const radius = () => 0.02;

describe('root hairs', () => {
  it('sit only in the zone behind the tip, never on the cap', () => {
    const spots = hairSpots(line(2.4), radius, 3);
    expect(spots.length).toBeGreaterThan(10);
    for (const s of spots) {
      expect(s.base.x).toBeGreaterThan(2.4 - H.zone - 0.05);
      expect(s.base.x).toBeLessThan(2.4 - H.tipGap + 1e-6);
      expect(Math.abs(s.dir.length() - 1)).toBeLessThan(1e-6);
    }
  });

  it('stay where they are as the tip grows on (fixed along the root)', () => {
    const a = hairSpots(line(2.4), radius, 3);
    const b = hairSpots(line(2.52), radius, 3);
    const shared = a.filter((h) => b.some((k) => k.base.distanceTo(h.base) < 1e-5));
    expect(shared.length).toBeGreaterThan(a.length / 2);
  });

  it('are longer further from the tip', () => {
    const spots = hairSpots(line(2.4), radius, 5);
    const near = spots.filter((s) => s.base.x > 2.4 - 0.15);
    const far = spots.filter((s) => s.base.x < 2.4 - 0.4);
    const avg = (l: typeof spots) => l.reduce((t, s) => t + s.len, 0) / l.length;
    expect(avg(far)).toBeGreaterThan(avg(near));
  });

  it('grow on growing roots only', () => {
    const limb = (id: number, kind: string, sealed = false, withered = false) => ({ id, kind, sealed, withered }) as unknown as Limb;
    const list = [limb(1, 'root'), limb(2, 'branch'), limb(3, 'root', true), limb(4, 'root', false, true), limb(5, 'root')];
    expect(hairRoots(list).map((l) => l.id)).toEqual([1, 5]);
  });

  it('none on a root shorter than the cap', () => {
    expect(hairSpots([new THREE.Vector3(), new THREE.Vector3(0.03, 0, 0)], radius, 1)).toEqual([]);
  });
});

describe('tip aura', () => {
  const tip = new THREE.Vector3(0, -1, 0);
  it('fades in while working and sheds crumbs, then fades out', () => {
    const a = new TipAura();
    for (let t = 0; t <= 1; t += 0.05) a.update(tip, true, t);
    expect(a.strength).toBe(1);
    expect(a.liveCrumbs).toBeGreaterThan(5);
    for (let t = 1.05; t <= 5; t += 0.05) a.update(tip, false, t);
    expect(a.strength).toBe(0);
    expect(a.liveCrumbs).toBe(0);
  });

  it('a Sense / Absorb pulse keeps it on for a moment', () => {
    const a = new TipAura();
    a.update(tip, false, 0);
    a.pulse();
    for (let t = 0.05; t <= 1; t += 0.05) a.update(tip, false, t);
    expect(a.strength).toBe(1);
    for (let t = 1.05; t <= A.actionSeconds + 1 / A.fadeOut + 0.5; t += 0.05) a.update(tip, false, t);
    expect(a.strength).toBe(0);
  });

  it('nothing without a controlled root', () => {
    const a = new TipAura();
    a.pulse();
    for (let t = 0; t <= 1; t += 0.05) a.update(null, true, t);
    expect(a.strength).toBe(0);
    expect(a.liveCrumbs).toBe(0);
  });
});
