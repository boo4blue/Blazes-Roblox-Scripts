import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WORLD } from '../../src/data/worldTypes';
import { createLand } from '../../src/world/terrain/worldHeight';
import { AreaGrade } from '../../src/world/areaGrade';
import type { Atmosphere } from '../../src/render/atmosphere';
import { skyUniforms } from '../../src/render/skyDome';
import { SkyLook } from '../../src/config/webTuning';

const land = createLand(() => 0, WORLD);
const area = (id: string) => land.areas.find((a) => a.t.Id === id)!;
const atm = () => ({ sun: new THREE.DirectionalLight(0xffffff, 1), hemi: new THREE.HemisphereLight(0xffffff, 0xffffff, 1) }) as unknown as Atmosphere;
const gl = () => ({ toneMappingExposure: 1 }) as unknown as THREE.WebGLRenderer;

describe('area colour grade', () => {
  it('tints the ground bounce and scales exposure inside an area', () => {
    const a = atm();
    const r = gl();
    const g = area('glowdeep');
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(g.cx, 10, g.cz);
    new AreaGrade(r, a, land.areas, 1.2).apply(cam, 0);
    expect(a.hemi.groundColor.b).toBeCloseTo(g.t.Grade.Bounce[2], 2);
    expect(r.toneMappingExposure).toBeCloseTo(1.2 * g.t.Grade.Exposure, 3);
  });
  it('does nothing at the clearing or below the soil', () => {
    const cam = new THREE.PerspectiveCamera();
    const a = atm();
    const r = gl();
    new AreaGrade(r, a, land.areas, 1).apply(cam, 0);
    expect([a.hemi.groundColor.r, a.hemi.groundColor.g, a.hemi.groundColor.b, r.toneMappingExposure]).toEqual([1, 1, 1, 1]);
    const m = area('mire');
    cam.position.set(m.cx, 10, m.cz);
    const b = atm();
    const r2 = gl();
    new AreaGrade(r2, b, land.areas, 1).apply(cam, 1);
    expect(r2.toneMappingExposure).toBe(1);
    expect(b.hemi.groundColor.g).toBe(1);
  });
  it('tints the sky dome and adds cloud cover inside an area', () => {
    const a = atm();
    const u = skyUniforms(0xffffff, 0xffffff, new THREE.Color(1, 1, 1));
    (a as unknown as { sky: typeof u }).sky = u;
    const m = area('mistveil');
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(m.cx, 10, m.cz);
    new AreaGrade(gl(), a, land.areas, 1).apply(cam, 0);
    expect(u.top.value.b).toBeCloseTo(m.t.Grade.SkyTop[2], 2);
    expect(u.cloudCover.value).toBeCloseTo(Math.min(1, SkyLook.cloudCover + m.t.Grade.Clouds), 2);
  });
  it('gives every area a grade in range', () => {
    for (const x of land.areas) {
      expect(x.t.Grade.Bounce).toHaveLength(3);
      expect(x.t.Grade.Exposure).toBeGreaterThanOrEqual(0.5);
      expect(x.t.Grade.Exposure).toBeLessThanOrEqual(1.5);
    }
  });
});
