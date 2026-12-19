// Where buried things lie (user 2026-12-06: "make sure the underground makes sense").
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GROWTH as G } from '../../src/data/growthTypes';
import { UndergroundField } from '../../src/world/underground/undergroundField';

const t = G.Underground;
const L = t.Layers;
// A gentle slope with a dip (a hollow) to the east.
const ground = (x: number, z: number) => 0.02 * z - 0.8 * Math.exp(-((x - 10) ** 2 + z ** 2) / 30);
const field = new UndergroundField(t, new THREE.Vector3(0, ground(0, 0), 0), ground);
const depth = (p: THREE.Vector3) => ground(p.x, p.z) - t.MinDepth - p.y;
const of = (k: string) => field.objects.filter((o) => o.kind === k);

describe('underground placement', () => {
  it('places every generated object', () => {
    expect(of('rock').length).toBe(t.Rocks);
    expect(of('water').length).toBe(t.WaterPockets);
    expect(of('mineral').length).toBe(t.Minerals);
    expect(of('crystal').length).toBe(t.ManaCrystals);
    expect(of('seed').length).toBe(t.BuriedSeeds);
    expect(of('bone').length).toBe(t.Bones);
    expect(of('deadroot').length).toBe(t.DeadRoots);
  });

  it('bones, seeds and dead roots lie in the topsoil; rocks and crystals lower', () => {
    for (const o of [...of('bone'), ...of('seed')]) expect(depth(o.pos)).toBeLessThanOrEqual(L.TopsoilDepth + 1e-6);
    for (const o of of('deadroot')) for (const q of o.path!) expect(depth(q)).toBeLessThan(L.TopsoilDepth + 1);
    const avg = (k: string) => of(k).reduce((s, o) => s + depth(o.pos), 0) / of(k).length;
    expect(avg('crystal')).toBeGreaterThan(avg('rock'));
    expect(avg('rock')).toBeGreaterThan(avg('bone'));
  });

  it('most veins and crystals sit on a rock, the first vein on the first (cracked) rock', () => {
    const touching = (o: (typeof field.objects)[0]) => of('rock').some((r) => r.pos.distanceTo(o.pos) < r.radius + o.radius);
    const onRock = [...of('mineral'), ...of('crystal')].filter(touching).length;
    expect(onRock).toBeGreaterThanOrEqual(Math.floor((t.Minerals + t.ManaCrystals) * 0.6));
    const firstRock = of('rock')[0];
    expect(firstRock.cracked).toBe(true);
    expect(of('mineral')[0].pos.distanceTo(firstRock.pos)).toBeLessThan(firstRock.radius + t.MineralRadius);
  });

  it('water collects under lower ground than the clearing average', () => {
    const pockets = of('water').slice(1); // the first is the starter by the trunk
    const avgGround = pockets.reduce((s, o) => s + ground(o.pos.x, o.pos.z), 0) / pockets.length;
    let all = 0;
    const n = 400;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const d = 2 + (i % 17);
      all += ground(Math.cos(a) * d, Math.sin(a) * d);
    }
    expect(avgGround).toBeLessThan(all / n);
  });

  it('a save from the older layout is ignored', () => {
    const f = new UndergroundField(t, new THREE.Vector3(0, ground(0, 0), 0), ground);
    f.restore({ amounts: { 0: 0 }, gone: [1], moved: {} });
    expect(f.objects[1].gone).toBe(false);
    f.restore({ layout: L.LayoutVersion, amounts: {}, gone: [1], moved: {} });
    expect(f.objects[1].gone).toBe(true);
  });
});
