// Depth of field (High quality only, inside the bloom chain, straight after the scene, while its depth is intact; visual upgrade queue #12): the far
// distance goes soft, near things stay sharp. The scene's own depth is used (the composer's targets carry a depth
// texture; SceneDepthRenderPass remembers which one the scene was drawn into this frame), so grass blades and swaying
// leaves blur where they really are. Each pixel's blur grows from DepthOfField.start to .end metres; the blur is a
// small disc of taps, each weighted by its own blur so sharp near things do not smear over the far ones.
// Numbers: `DepthOfField` in webTuning.ts.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { DepthOfField as D } from '../config/webTuning';

/** The scene pass of the bloom chain that also remembers the depth texture it drew into. */
export class SceneDepthRenderPass extends RenderPass {
  depth: THREE.DepthTexture | null = null;

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    this.depth = readBuffer.depthTexture;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

/** The blur amount (0..1) at a distance: the same curve as the shader. */
export function blurAt(dist: number): number {
  const t = Math.min(1, Math.max(0, (dist - D.start) / (D.end - D.start)));
  return t * t * (3 - 2 * t);
}

const f = (n: number) => n.toFixed(5);

function fragment(): string {
  return /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform float aspect;
    uniform float blurScale; // Graphics tab "Depth of field strength" (1 = DepthOfField.maxBlur)
    varying vec2 vUv;
    float teBlur(vec2 uv) {
      float z = texture2D(tDepth, uv).x;
      float dist = -perspectiveDepthToViewZ(z, cameraNear, cameraFar);
      return smoothstep(${f(D.start)}, ${f(D.end)}, dist);
    }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float own = teBlur(vUv);
      if (own <= 0.001) { gl_FragColor = base; return; }
      vec2 radius = vec2(${f(D.maxBlur)} / aspect, ${f(D.maxBlur)}) * own * blurScale;
      vec3 sum = base.rgb;
      float wsum = 1.0;
      for (int i = 0; i < ${D.taps}; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / ${f(D.taps)});
        float a = fi * 2.39996;
        vec2 uv = clamp(vUv + vec2(cos(a), sin(a)) * r * radius, 0.0, 1.0);
        float w = teBlur(uv); // a sharp (near) tap does not bleed into the blur
        sum += texture2D(tDiffuse, uv).rgb * w;
        wsum += w;
      }
      gl_FragColor = vec4(sum / wsum, base.a);
    }`;
}

export class DepthOfFieldPass extends Pass {
  private material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;

  constructor(private scenePass: SceneDepthRenderPass) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        cameraNear: { value: 0.1 },
        cameraFar: { value: 1000 },
        aspect: { value: 1 },
        blurScale: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: fragment(),
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** Blur strength × DepthOfField.maxBlur (Graphics tab; 1 = the tuned look). */
  set strength(v: number) {
    this.material.uniforms.blurScale.value = Math.max(0, v);
  }

  /** This frame's camera (near / far for the depth, aspect for a round blur). */
  aim(camera: THREE.Camera): void {
    const c = camera as THREE.PerspectiveCamera;
    if (!c.isPerspectiveCamera) return;
    this.material.uniforms.cameraNear.value = c.near;
    this.material.uniforms.cameraFar.value = c.far;
    this.material.uniforms.aspect.value = c.aspect;
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    const depth = this.scenePass.depth;
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.tDepth.value = depth;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (depth) {
      this.quad.render(renderer);
    } else {
      // No depth this frame: pass the picture through unchanged.
      this.material.uniforms.tDepth.value = null;
      this.quad.material = this.copy ??= new THREE.MeshBasicMaterial({ map: readBuffer.texture, depthTest: false, depthWrite: false });
      (this.copy as THREE.MeshBasicMaterial).map = readBuffer.texture;
      this.quad.render(renderer);
      this.quad.material = this.material;
    }
  }

  private copy: THREE.Material | null = null;

  dispose(): void {
    this.material.dispose();
    this.copy?.dispose();
    this.quad.dispose();
  }
}
