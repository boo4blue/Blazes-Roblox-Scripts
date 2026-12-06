import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GodRaysPass } from '../../src/render/godRays';

const cam = () => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  c.position.set(0, 2, 0);
  c.lookAt(0, 2, -10);
  c.updateMatrixWorld();
  return c;
};

describe('god rays', () => {
  it('shine when looking towards a visible sun', () => {
    const p = new GodRaysPass(() => ({ dir: new THREE.Vector3(0, 0.3, -1).normalize(), color: new THREE.Color(1, 0.9, 0.8) }));
    expect(p.aim(cam())).toBeGreaterThan(0);
  });
  it('are off with the sun behind, at night (no colour) or with no sun', () => {
    expect(new GodRaysPass(() => ({ dir: new THREE.Vector3(0, 0.3, 1).normalize(), color: new THREE.Color(1, 1, 1) })).aim(cam())).toBe(0);
    expect(new GodRaysPass(() => ({ dir: new THREE.Vector3(0, 0.3, -1).normalize(), color: new THREE.Color(0, 0, 0) })).aim(cam())).toBe(0);
    expect(new GodRaysPass(() => null).aim(cam())).toBe(0);
  });
});
