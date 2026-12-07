// Draws ground damage (digging overhaul phase D; game/surface/groundDamage.ts) in the materials made with holes
// (materials.ts: the shared terrain / scenery surface and foliage, the ground cover):
//  - a hole drops every pixel lower than the ground + GroundDamageLook.holeTop, so the soil tunnel under it shows;
//  - a scar paints `surface` pixels lower than the ground + scarTop bare dirt (darker at its middle), and drops the
//    ground cover's grass (`grass` materials) lower than grassTop.
// Two textures over the root area: the mask (R scar, G hole, linear so edges are soft) and a coarse ground height
// (heightCell m, so tall things standing on damage, like tree crowns, are kept). GroundDamageMask uploads the mask
// at most every uploadSeconds. Numbers: GroundDamageLook (webTuning.ts).
import * as THREE from 'three';
import { GroundDamageLook as L } from '../config/webTuning';
import type { GroundDamage } from '../game/surface/groundDamage';

const empty = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat);
empty.needsUpdate = true;
const emptyH = new THREE.DataTexture(new Uint16Array(1), 1, 1, THREE.RedFormat, THREE.HalfFloatType);
emptyH.needsUpdate = true;

export const groundDamageUniforms = {
  uDamageMask: { value: empty as THREE.Texture },
  uDamageHeight: { value: emptyH as THREE.Texture },
  /** (x0, z0, size, on). */
  uDamageRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  uDamageDirt: { value: new THREE.Color(L.dirt) },
};

export class GroundDamageMask {
  private readonly mask: THREE.DataTexture;
  private readonly bytes: Uint8Array;
  private seen = -1;
  private wait = 0;

  constructor(
    private readonly damage: GroundDamage,
    ground: (x: number, z: number) => number,
  ) {
    const n = damage.n;
    this.bytes = new Uint8Array(n * n * 2);
    this.mask = new THREE.DataTexture(this.bytes, n, n, THREE.RGFormat);
    this.mask.magFilter = THREE.LinearFilter;
    this.mask.minFilter = THREE.LinearFilter;
    this.mask.needsUpdate = true;
    // Coarse ground height, sampled at the cell centres.
    const hn = Math.max(2, Math.ceil(damage.size / L.heightCell) + 1);
    const h = new Uint16Array(hn * hn);
    for (let k = 0; k < hn; k++)
      for (let i = 0; i < hn; i++) {
        const x = damage.x0 + (i / (hn - 1)) * damage.size;
        const z = damage.z0 + (k / (hn - 1)) * damage.size;
        h[i + hn * k] = THREE.DataUtils.toHalfFloat(ground(x, z));
      }
    const height = new THREE.DataTexture(h, hn, hn, THREE.RedFormat, THREE.HalfFloatType);
    height.magFilter = THREE.LinearFilter;
    height.minFilter = THREE.LinearFilter;
    height.needsUpdate = true;
    groundDamageUniforms.uDamageMask.value = this.mask;
    groundDamageUniforms.uDamageHeight.value = height;
    groundDamageUniforms.uDamageRect.value.set(damage.x0, damage.z0, damage.size, 1);
  }

  /** Uploads the mask when the damage changed (at most every uploadSeconds). */
  update(dt: number): void {
    this.wait -= dt;
    if (this.damage.version === this.seen || this.wait > 0) return;
    this.seen = this.damage.version;
    this.wait = L.uploadSeconds;
    const { scar, hole } = this.damage;
    for (let j = 0; j < scar.length; j++) {
      this.bytes[j * 2] = scar[j];
      this.bytes[j * 2 + 1] = hole[j];
    }
    this.mask.needsUpdate = true;
  }
}

const NOISE = `float teHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float teNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(teHash(i), teHash(i + vec2(1.0, 0.0)), f.x), mix(teHash(i + vec2(0.0, 1.0)), teHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/** Adds the damage to a material's shader (onBeforeCompile; after addGroundHoles, which sets vTeHole). */
export function addGroundDamage(shader: THREE.WebGLProgramParametersWithUniforms, kind: 'surface' | 'grass' | 'other'): void {
  shader.uniforms.uDamageMask = groundDamageUniforms.uDamageMask;
  shader.uniforms.uDamageHeight = groundDamageUniforms.uDamageHeight;
  shader.uniforms.uDamageRect = groundDamageUniforms.uDamageRect;
  shader.uniforms.uDamageDirt = groundDamageUniforms.uDamageDirt;
  const f = (v: number) => v.toFixed(4);
  shader.fragmentShader =
    `uniform sampler2D uDamageMask;\nuniform sampler2D uDamageHeight;\nuniform vec4 uDamageRect;\nuniform vec3 uDamageDirt;\nfloat teDamageScar = 0.0;\n` + NOISE +
    shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      if (uDamageRect.w > 0.5) {
        vec2 te_uv = (vTeHole.xz - uDamageRect.xy) / uDamageRect.z;
        if (te_uv.x > 0.0 && te_uv.y > 0.0 && te_uv.x < 1.0 && te_uv.y < 1.0) {
          vec2 te_m = texture2D(uDamageMask, te_uv).rg;
          // Ragged edges: the mask's threshold wobbles with noise of the position.
          float te_n = (teNoise(vTeHole.xz * ${f(L.edgeNoiseScale)}) - 0.5) * ${f(L.edgeNoise)};
          te_m = clamp(te_m + te_n, 0.0, 1.0);
          float te_g = texture2D(uDamageHeight, te_uv).r;
          float te_up = vTeHole.y - te_g;
          if (te_m.g > 0.5 && te_up < ${f(L.holeTop)}) discard;
          ${kind === 'grass' ? `if (te_m.r > 0.5 && te_up < ${f(L.grassTop)}) discard;` : ''}
          ${kind === 'surface' ? `if (te_up < ${f(L.scarTop)}) teDamageScar = smoothstep(0.15, 0.85, te_m.r);` : ''}
        }
      }`,
    );
  if (kind === 'surface')
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, uDamageDirt * (1.0 - ${f(L.scarDark)} * teDamageScar), teDamageScar * ${f(L.scarStrength)});`,
    );
}
