// Ground cover (terrain/groundCover.ts) and area light (areaSky.ts): seeded spots, area rules and colours.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WORLD } from '../../src/data/worldTypes';
import { COVER_STRIDE, scatterCover } from '../../src/world/terrain/groundCover';
import { createLand } from '../../src/world/terrain/worldHeight';
import { AreaSky } from '../../src/world/areaSky';
import type { Atmosphere } from '../../src/render/atmosphere';

const land = createLand(() => 0, WORLD);
const dry = () => false;
const area = (id: string) => land.areas.find((a) => a.t.Id === id)!;

describe('ground cover', () => {
  it('is the same every time for the same place', () => {
    const a = scatterCover(WORLD, 'Grass', land, dry, 100, 100, 24, 1);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(scatterCover(WORLD, 'Grass', land, dry, 100, 100, 24, 1));
  });
  it('stays out of the clearing and out of water', () => {
    expect(scatterCover(WORLD, 'Grass', land, dry, -12, -12, 24, 1).length).toBe(0);
    expect(scatterCover(WORLD, 'Grass', land, () => true, 100, 100, 24, 1).length).toBe(0);
  });
  it('takes the colours of the area it grows in', () => {
    const m = area('mire');
    const list = scatterCover(WORLD, 'Plants', land, dry, m.cx - 12, m.cz - 12, 24, 1);
    expect(list.length).toBeGreaterThan(0);
    const c = m.t.Cover.PlantColor;
    const found = [];
    for (let k = 0; k < list.length; k += COVER_STRIDE) found.push([list[k + 5], list[k + 6], list[k + 7]].map((v) => +v.toFixed(3)).join());
    expect(found).toContain(c.join());
  });
  it('flower heads use one of the area flower colours', () => {
    const g = area('monkeycrown');
    const list = scatterCover(WORLD, 'Flowers', land, dry, g.cx - 30, g.cz - 30, 60, 1);
    expect(list.length).toBeGreaterThan(0);
    const allowed = [...g.t.Cover.FlowerColors, ...WORLD.Greenwood.Cover.FlowerColors, ...land.areas.flatMap((a) => a.t.Cover.FlowerColors)].map((c) => c.join());
    for (let k = 0; k < list.length; k += COVER_STRIDE) expect(allowed).toContain([list[k + 5], list[k + 6], list[k + 7]].map((v) => +v.toFixed(3)).join());
  });
  it('lower density gives fewer spots', () => {
    const full = scatterCover(WORLD, 'Grass', land, dry, 200, 200, 48, 1).length;
    const half = scatterCover(WORLD, 'Grass', land, dry, 200, 200, 48, 0.5).length;
    expect(half).toBeLessThan(full);
  });
});

describe('area light', () => {
  const atm = () => ({ sun: new THREE.DirectionalLight(0xffffff, 1), hemi: new THREE.HemisphereLight(0xffffff, 0x000000, 1) }) as unknown as Atmosphere;
  it('tints the sun by the area the camera is in, and not below the soil', () => {
    const a = atm();
    const sky = new AreaSky(a, land.areas);
    const g = area('glowdeep');
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(g.cx, 10, g.cz);
    sky.apply(cam, 0);
    expect(a.sun.color.r).toBeCloseTo(g.t.Light.Sun[0], 2);
    expect(a.hemi.color.b).toBeCloseTo(g.t.Light.Sky[2], 2);
    const b = atm();
    new AreaSky(b, land.areas).apply(cam, 1);
    expect(b.sun.color.r).toBe(1);
  });
  it('leaves the light alone at the clearing', () => {
    const a = atm();
    const cam = new THREE.PerspectiveCamera();
    new AreaSky(a, land.areas).apply(cam, 0);
    expect([a.sun.color.r, a.sun.color.g, a.sun.color.b]).toEqual([1, 1, 1]);
  });
});
