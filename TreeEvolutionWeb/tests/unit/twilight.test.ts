import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { TwilightLook } from '../../src/render/twilight';
import { skyUniforms } from '../../src/render/skyDome';
import type { Atmosphere } from '../../src/render/atmosphere';

function setup() {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 1, 100);
  const sky = skyUniforms(0x0000ff, 0x0000ff, new THREE.Color(1, 1, 1));
  const atm = { sun: new THREE.DirectionalLight(0xffffff, 1), hemi: new THREE.HemisphereLight(0xffffff, 0x000000, 1), sky } as unknown as Atmosphere;
  return { scene, sky, atm, look: new TwilightLook(scene, atm) };
}

describe('twilight look', () => {
  it('leaves full day alone apart from day cloud colours', () => {
    const { sky, atm, look } = setup();
    look.apply({ isDay: true, arc: 0.5, strength: 1, colorMix: 1 });
    expect(look.glow).toBe(0);
    expect(look.night).toBe(0);
    expect(sky.stars.value).toBe(0);
    expect(atm.sun.color.g).toBe(1);
  });
  it('warms the horizon and the low sun at dusk', () => {
    const { sky, atm, look } = setup();
    look.apply({ isDay: true, arc: 0.99, strength: 0.1, colorMix: 0.55 });
    expect(look.glow).toBeGreaterThan(0.7);
    expect(sky.horizon.value.r).toBeGreaterThan(sky.horizon.value.b * 0.5);
    expect(atm.sun.color.b).toBeLessThan(0.6);
  });
  it('shows stars, darkens clouds and lifts the moonlight at night', () => {
    const { sky, atm, look } = setup();
    look.apply({ isDay: false, arc: 0.5, strength: 1, colorMix: 0 });
    expect(look.night).toBe(1);
    expect(sky.stars.value).toBe(1);
    expect(sky.cloudColor.value.r).toBeLessThan(0.1);
    expect(atm.sun.intensity).toBeGreaterThan(1);
    expect(atm.hemi.intensity).toBeGreaterThan(1);
  });
});
