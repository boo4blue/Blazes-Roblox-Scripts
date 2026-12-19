// Floating magic motes (port of AMagicMoteField), drawn as GPU points: the drift / bob / twinkle
// runs in the vertex shader, so no per-frame CPU work.
import * as THREE from 'three';
import { Render } from '../config/webTuning';
import { UE_TO_M } from '../wasm/coreBridge';
import { SeededRandom } from './random';
import { DISPLAY_COLOR_GLSL } from '../render/displayColor';

const DRIFT = 0.4; // m
const BOB = 0.3; // m
const MIN_SIZE = 1.6; // Unreal mote radius (cm) range, scales the point size
const MAX_SIZE = 3.2;
const MIN_HEIGHT = 0.6; // m above ground
const MAX_HEIGHT = 2.4;
const SEED_SALT = 0x3c1d;
const PALETTE = [new THREE.Color(0.75, 1.0, 0.55), new THREE.Color(0.55, 0.85, 1.0), new THREE.Color(1.0, 0.9, 0.55)];

export function createMoteField(count: number, radiusCm: number, seed: number, ground: (x: number, z: number) => number): {
  points: THREE.Points;
  uniforms: { uTime: { value: number }; uScale: { value: number } };
} {
  const rng = new SeededRandom((seed ^ SEED_SALT) >>> 0);
  const rest = new Float32Array(count * 3);
  const phase = new Float32Array(count * 3); // phase, speed, size
  const color = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = radiusCm * UE_TO_M * Math.sqrt(rng.next()); // even spread over the disc
    const x = dist * Math.cos(angle);
    const z = dist * Math.sin(angle);
    rest.set([x, ground(x, z) + rng.range(MIN_HEIGHT, MAX_HEIGHT), z], i * 3);
    phase.set([rng.range(0, Math.PI * 2), rng.range(0.25, 0.6), rng.range(MIN_SIZE, MAX_SIZE)], i * 3);
    const c = PALETTE[rng.int(0, 2)];
    color.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(rest, 3));
  g.setAttribute('motion', new THREE.BufferAttribute(phase, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radiusCm * UE_TO_M + 5);
  const uniforms = { uTime: { value: 0 }, uScale: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uStrength: { value: Render.emissiveStrength } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 motion;
      attribute vec3 color;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      void main() {
        float t = uTime * motion.y + motion.x;
        vec3 p = position + vec3(${DRIFT.toFixed(2)} * cos(t), ${BOB.toFixed(2)} * sin(t * 1.7), ${DRIFT.toFixed(2)} * sin(t * 0.8));
        float size = motion.z * (0.75 + 0.25 * sin(t * 3.1));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * size / max(-mv.z, 0.1);
        vColor = color;
      }`,
    fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
      uniform float uStrength;
      varying vec3 vColor;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float a = smoothstep(1.0, 0.0, r);
        gl_FragColor = vec4(teDisplayToScene(vColor * uStrength * a), a);
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  return { points, uniforms: material.uniforms as unknown as typeof uniforms };
}
