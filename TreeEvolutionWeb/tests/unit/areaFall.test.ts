import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WORLD } from '../../src/data/worldTypes';
import { createLand } from '../../src/world/terrain/worldHeight';
import { AreaFall, emptyFallMix, mixFall } from '../../src/world/areaFall';
import type { Atmosphere } from '../../src/render/atmosphere';

const land = createLand(() => 0, WORLD);
const idx = (id: string) => land.areas.findIndex((a) => a.t.Id === id);
const atm = () => ({ sun: new THREE.DirectionalLight(0xffffff, 1), hemi: new THREE.HemisphereLight(0xffffff, 0xffffff, 1) }) as unknown as Atmosphere;
const only = (i: number, w = 1) => land.areas.map((_, j) => (j === i ? w : 0));

describe('area falling leaves', () => {
  it('uses the area numbers deep inside one area', () => {
    const i = idx('eldergrove');
    const f = land.areas[i].t.Fall;
    const m = mixFall(land.areas, only(i), 0, emptyFallMix());
    expect(m.amount).toBeCloseTo(f.Amount, 5);
    expect(m.speed).toBeCloseTo(f.Speed, 5);
    expect(m.size).toBeCloseTo(f.Size, 5);
    expect(m.colorB).toEqual(f.Colors[1]);
  });
  it('fades the amount at an edge but keeps the leaf look', () => {
    const i = idx('monkeycrown');
    const f = land.areas[i].t.Fall;
    const m = mixFall(land.areas, only(i, 0.5), 0, emptyFallMix());
    expect(m.amount).toBeCloseTo(f.Amount * 0.5, 5);
    expect(m.size).toBeCloseTo(f.Size, 5);
  });
  it('blends two areas and shows nothing outside areas or underground', () => {
    const a = idx('mire');
    const b = idx('glowdeep');
    const w = land.areas.map((_, j) => (j === a || j === b ? 0.5 : 0));
    const m = mixFall(land.areas, w, 0, emptyFallMix());
    expect(m.speed).toBeCloseTo((land.areas[a].t.Fall.Speed + land.areas[b].t.Fall.Speed) / 2, 5);
    expect(mixFall(land.areas, only(-1), 0, emptyFallMix()).amount).toBe(0);
    expect(mixFall(land.areas, only(a), 1, emptyFallMix()).amount).toBe(0);
  });
  it('hides the cloud at the clearing and shows it inside an area', () => {
    const scene = new THREE.Scene();
    const fall = new AreaFall(scene, atm(), land.areas, () => 'high');
    const cam = new THREE.PerspectiveCamera(60);
    fall.apply(cam, 0, 0.016, 800);
    expect(fall.points.visible).toBe(false);
    const g = land.areas[idx('eldergrove')];
    cam.position.set(g.cx, 10, g.cz);
    fall.apply(cam, 0, 0.016, 800);
    expect(fall.points.visible).toBe(true);
    expect(fall.last.amount).toBeGreaterThan(0.5);
  });
});
