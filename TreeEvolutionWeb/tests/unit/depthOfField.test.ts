import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { blurAt, DepthOfFieldPass, SceneDepthRenderPass } from '../../src/render/depthOfField';
import { DepthOfField } from '../../src/config/webTuning';

describe('depth of field', () => {
  it('keeps the near world sharp and blurs the far distance fully', () => {
    expect(blurAt(0)).toBe(0);
    expect(blurAt(DepthOfField.start)).toBe(0);
    expect(blurAt(DepthOfField.end)).toBe(1);
    expect(blurAt(10000)).toBe(1);
  });
  it('grows steadily in between', () => {
    const mid = (DepthOfField.start + DepthOfField.end) / 2;
    expect(blurAt(mid)).toBeCloseTo(0.5, 5);
    expect(blurAt(mid - 10)).toBeLessThan(blurAt(mid + 10));
  });
  it('sharp range and blur size are sane', () => {
    expect(DepthOfField.start).toBeGreaterThan(20); // the player, the tree and the clearing stay sharp
    expect(DepthOfField.end).toBeGreaterThan(DepthOfField.start);
    expect(DepthOfField.maxBlur).toBeLessThan(0.01); // soft, never smeared
    expect(DepthOfField.taps).toBeGreaterThanOrEqual(6);
  });
  it('builds its shader and takes the camera range', () => {
    const scene = new SceneDepthRenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    const pass = new DepthOfFieldPass(scene);
    pass.aim(new THREE.PerspectiveCamera(60, 2, 0.5, 900));
    const u = (pass as unknown as { material: THREE.ShaderMaterial }).material.uniforms;
    expect(u.cameraNear.value).toBe(0.5);
    expect(u.cameraFar.value).toBe(900);
    expect(u.aspect.value).toBe(2);
    pass.dispose();
  });
});
