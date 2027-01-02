// The ground painted as grass (render/groundGrassLook.ts): one shared terrain material whose shader gets the paint.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { groundGrassMaterial } from '../../src/render/groundGrassLook';

describe('ground grass look', () => {
  it('is one shared material that paints green ground in its fragment shader', () => {
    const m = groundGrassMaterial();
    expect(groundGrassMaterial()).toBe(m);
    expect(m.customProgramCacheKey()).toBe('ground-grass');
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('vTeGgNy = ');
    expect(shader.fragmentShader).toContain('te_green');
    expect(shader.fragmentShader).toContain('fwidth(te_sp)');
  });
});
