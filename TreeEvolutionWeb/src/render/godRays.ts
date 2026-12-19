// God rays (High quality only, inside the bloom chain): light shafts streaming from the sun through gaps
// in the canopy. A screen-space radial blur of the bright sky pixels towards the sun's position on screen,
// added on top of the scene before bloom and tone mapping. Fades out when the sun is behind the camera,
// far off screen, low (dawn / dusk dim it through the disc colour), at night or underground.
// Numbers: `GodRays` in webTuning.ts.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GodRays } from '../config/webTuning';

/** Where the sun is: direction towards it and its colour × visibility (the sky dome's uniforms). */
export interface SunSource {
  dir: THREE.Vector3;
  color: THREE.Color;
}

const shader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    sunUv: { value: new THREE.Vector2(0.5, 0.5) },
    sunColor: { value: new THREE.Color(0, 0, 0) },
    strength: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 sunUv; uniform vec3 sunColor; uniform float strength;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (strength <= 0.0) { gl_FragColor = base; return; }
      vec2 dtap = (vUv - sunUv) * (${GodRays.density.toFixed(3)} / float(${GodRays.samples}));
      vec2 uv = vUv;
      float decay = 1.0;
      float sum = 0.0;
      for (int i = 0; i < ${GodRays.samples}; i++) {
        uv -= dtap;
        vec3 c = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        sum += max(lum - ${GodRays.threshold.toFixed(3)}, 0.0) * decay;
        decay *= ${GodRays.decay.toFixed(3)};
      }
      sum *= ${GodRays.weight.toFixed(3)} / float(${GodRays.samples});
      vec2 off = vUv - sunUv;
      off.x *= ${GodRays.aspectGuess.toFixed(3)};
      float near = exp(-dot(off, off) / (${GodRays.reach.toFixed(3)} * ${GodRays.reach.toFixed(3)}));
      gl_FragColor = vec4(base.rgb + sunColor * sum * strength * near, base.a);
    }`,
};

export class GodRaysPass extends Pass {
  private material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private readonly clip = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  /** The strength used last frame (0 = off), for tests. */
  lastStrength = 0;

  constructor(private source: () => SunSource | null) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(shader.uniforms),
      vertexShader: shader.vertexShader,
      fragmentShader: shader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** Points the rays at the sun as seen from `camera`; returns the strength (0 = off). */
  aim(camera: THREE.Camera): number {
    const sun = this.source();
    let strength = 0;
    if (sun) {
      camera.getWorldDirection(this.forward);
      const facing = this.forward.dot(sun.dir); // 1 looking straight at the sun
      const vis = Math.max(sun.color.r, sun.color.g, sun.color.b);
      if (facing > 0 && vis > 0) {
        this.clip.copy(sun.dir).multiplyScalar(1000).add(camera.position).project(camera);
        const u = this.clip.x * 0.5 + 0.5;
        const v = this.clip.y * 0.5 + 0.5;
        this.material.uniforms.sunUv.value.set(u, v);
        // Off-screen distance beyond the edge (0 inside the screen).
        const out = Math.max(Math.abs(this.clip.x), Math.abs(this.clip.y)) - 1;
        const edge = 1 - Math.min(1, Math.max(0, out / GodRays.offScreenFade));
        const face = Math.min(1, facing / GodRays.facingFull);
        strength = GodRays.strength * edge * face * Math.min(1, vis);
        this.material.uniforms.sunColor.value.copy(sun.color);
      }
    }
    this.material.uniforms.strength.value = strength;
    this.lastStrength = strength;
    return strength;
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose(): void {
    this.material.dispose();
    this.quad.dispose();
  }
}
