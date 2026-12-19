// Soft mist / ground fog: flat sheets lying over the land, stacked in a few layers, each a round blob
// broken up by drifting noise. Faded close to the camera (no hard line where a sheet meets the eye),
// fogged with the scene and dimmed with it at night (tinted by the fog colour's brightness).
// Used by the Mire's low fog and Mistveil's valley mist banks. Numbers in worldTuning.json (MistTuning).
import * as THREE from 'three';
import type { MistTuning } from '../../data/worldTypes';
import { sharedUniforms } from '../../render/materials';
import { DISPLAY_COLOR_GLSL } from '../../render/displayColor';

export interface MistSpot {
  x: number;
  /** Ground (or water) height under the spot. */
  y: number;
  z: number;
  /** m across. */
  size: number;
}

const LAYER_SHRINK = 0.18; // each layer up is this much narrower
const NEAR_FADE: [number, number] = [1.5, 10]; // m from the camera: invisible .. full
const NOISE_SCALE = 0.045; // per m

export function createMist(spots: MistSpot[], m: MistTuning, seed: number): THREE.Mesh {
  const pos: number[] = [];
  const corner: number[] = [];
  const seeds: number[] = [];
  spots.forEach((s, i) => {
    for (let l = 0; l < m.Layers; l++) {
      const half = (s.size / 2) * (1 - LAYER_SHRINK * l);
      const y = s.y + m.Lift + l * m.LayerGap;
      const c = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const k of [0, 2, 1, 0, 3, 2]) {
        pos.push(s.x + c[k][0] * half, y, s.z + c[k][1] * half);
        corner.push(c[k][0], c[k][1]);
        seeds.push(((seed + i * 7 + l * 3) % 97) / 97);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  g.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uColor: { value: new THREE.Color(...m.Color) }, uOpacity: { value: m.Opacity }, uDrift: { value: m.Drift } },
    ]),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    vertexShader: /* glsl */ `
      attribute vec2 corner;
      attribute float seed;
      varying vec2 vCorner;
      varying float vSeed;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vCorner = corner;
        vSeed = seed;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uDrift;
      uniform float uTime;
      varying vec2 vCorner;
      varying float vSeed;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float te_hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float te_noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(te_hash(i), te_hash(i + vec2(1.0, 0.0)), f.x), mix(te_hash(i + vec2(0.0, 1.0)), te_hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        float edge = 1.0 - smoothstep(0.3, 1.0, length(vCorner));
        vec2 p = vWorld.xz * ${NOISE_SCALE.toFixed(3)} + vec2(uTime * uDrift * ${NOISE_SCALE.toFixed(3)}, vSeed * 13.0);
        float n = 0.65 * te_noise(p) + 0.35 * te_noise(p * 2.7 + 5.0);
        float a = edge * smoothstep(0.25, 0.8, n) * uOpacity;
        a *= smoothstep(${NEAR_FADE[0].toFixed(1)}, ${NEAR_FADE[1].toFixed(1)}, distance(cameraPosition, vWorld));
        if (a < 0.004) discard;
        float light = clamp(dot(fogColor, vec3(0.333)) * 1.6, 0.08, 1.0);
        gl_FragColor = vec4(teDisplayToScene(uColor * light), a);
        #include <fog_fragment>
      }`,
  });
  material.uniforms.uTime = sharedUniforms.uTime;
  const mesh = new THREE.Mesh(g, material);
  mesh.renderOrder = 2; // after the water
  return mesh;
}
