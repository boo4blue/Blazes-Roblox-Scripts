// Small glowing points that drift and blink: the Mire's fireflies and the shimmer in Mistveil's mist.
// Additive, faded by the scene fog, brighter when the fog colour is dark (dusk and night).
// setScale (focal length in px) keeps their size in metres. Numbers in worldTuning.json (GlowMoteTuning).
import * as THREE from 'three';
import type { GlowMoteTuning } from '../../data/worldTypes';
import { sharedUniforms } from '../../render/materials';
import { SeededRandom } from '../random';
import { DISPLAY_COLOR_GLSL } from '../../render/displayColor';

const DRIFT = 0.6; // m around the resting spot
const BOB = 0.35; // m up and down
const KEEP_SALT = 0x6a7e; // separate roll so the motes' own look is unchanged

/** Share (0..1) of every glow mote that shows (Graphics tab "Fireflies & glow"); shared by all fields. Each mote
 *  has a fixed keep roll, so lowering it only hides motes and raising it brings the same ones back. */
export const glowMoteAmount = { value: 1 };

export interface GlowMotes {
  points: THREE.Points;
  /** Focal length (px) of the camera, for the size in metres. */
  setScale(focalPx: number): void;
}

/** spots: [x, ground y, z] resting places; each mote floats Lift above its spot. */
export function createGlowMotes(spots: [number, number, number][], g: GlowMoteTuning, seed: number): GlowMotes {
  const rng = new SeededRandom(seed >>> 0);
  const pos = new Float32Array(spots.length * 3);
  const motion = new Float32Array(spots.length * 3); // phase, drift speed, blink speed
  const keepRng = new SeededRandom((seed ^ KEEP_SALT) >>> 0);
  const keep = new Float32Array(spots.length);
  for (let i = 0; i < keep.length; i++) keep[i] = keepRng.next();
  spots.forEach(([x, y, z], i) => {
    pos.set([x, y + rng.range(g.Lift[0], g.Lift[1]), z], i * 3);
    motion.set([rng.range(0, Math.PI * 2), rng.range(0.15, 0.4), g.Blink * rng.range(0.6, 1.4)], i * 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('motion', new THREE.BufferAttribute(motion, 3));
  geo.setAttribute('keep', new THREE.BufferAttribute(keep, 1));
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += DRIFT + BOB;
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 }, uSize: { value: g.Size }, uColor: { value: new THREE.Color(...g.Color) } }]),
    fog: true, // so three.js keeps fogNear / fogFar / fogColor up to date
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 motion;
      attribute float keep;
      uniform float uTime;
      uniform float uAmount;
      uniform float uScale;
      uniform float uSize;
      uniform float fogNear;
      uniform float fogFar;
      varying float vGlow;
      void main() {
        float t = uTime * motion.y + motion.x;
        vec3 p = position + vec3(${DRIFT.toFixed(2)} * cos(t), ${BOB.toFixed(2)} * sin(t * 1.9), ${DRIFT.toFixed(2)} * sin(t * 0.7));
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float blink = pow(0.5 + 0.5 * sin(uTime * motion.z * 6.2832 + motion.x * 3.0), 3.0);
        vGlow = blink * (1.0 - smoothstep(fogNear, fogFar, -mv.z));
        gl_PointSize = keep < uAmount ? uScale * uSize / max(-mv.z, 0.1) : 0.0;
      }`,
    fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
      uniform vec3 uColor;
      uniform vec3 fogColor;
      varying float vGlow;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float night = mix(1.8, 0.7, clamp(dot(fogColor, vec3(0.333)) * 2.0, 0.0, 1.0));
        float a = smoothstep(1.0, 0.0, r) * vGlow * night;
        gl_FragColor = vec4(teDisplayToScene(uColor * a), a);
      }`,
  });
  material.uniforms.uTime = sharedUniforms.uTime;
  material.uniforms.uAmount = glowMoteAmount;
  const points = new THREE.Points(geo, material);
  return { points, setScale: (focalPx) => (material.uniforms.uScale.value = focalPx) };
}
