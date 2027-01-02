// Shaders that write a finished screen colour (no three.js colour management: the sky dome, soft mist, motes,
// falling leaves, the spirit river, the x-ray glow) look right on a direct render, where their value goes to the
// screen as is. Inside the post chain (render/bloom.ts) the scene renders into a linear buffer and OutputPass
// then applies ACES tone mapping and sRGB to every pixel, which washed those colours out (pale, milky sky and
// mist). teDisplayToScene() undoes that in advance when there is no TONE_MAPPING define (three.js only defines
// it when drawing straight to the screen), so both paths show the same colour. Blended pixels are close, not exact.
import * as THREE from 'three';
import { Render } from '../config/webTuning';

// three.js ACESFilmicToneMapping (tonemapping_pars_fragment), column-major as in the GLSL.
const ACES_IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777);
const ACES_OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const MAX_DISPLAY = 0.995; // ACES never quite reaches 1; brighter is clamped

const fit = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
function fitInverse(y: number): number {
  const a = 1 - 0.983729 * y;
  const b = 0.0245786 - 0.432951 * y;
  const c = -(0.000090537 + 0.238081 * y);
  return (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
}
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** OutputPass's ACES + sRGB on one linear colour (for tests). */
export function sceneToDisplay(rgb: readonly [number, number, number]): [number, number, number] {
  const v = new THREE.Vector3(...rgb).multiplyScalar(Render.toneMappingExposure / 0.6).applyMatrix3(ACES_IN);
  v.set(fit(v.x), fit(v.y), fit(v.z)).applyMatrix3(ACES_OUT);
  return [toSrgb(clamp01(v.x)), toSrgb(clamp01(v.y)), toSrgb(clamp01(v.z))];
}

/** The linear colour OutputPass turns into this display colour (JS twin of the GLSL, for tests). */
export function displayToScene(rgb: readonly [number, number, number]): [number, number, number] {
  const inv = (m: THREE.Matrix3) => m.clone().invert();
  const v = new THREE.Vector3(...rgb.map((c) => toLinear(Math.min(MAX_DISPLAY, Math.max(0, c)))) as [number, number, number]);
  v.applyMatrix3(inv(ACES_OUT));
  v.set(fitInverse(Math.max(0, v.x)), fitInverse(Math.max(0, v.y)), fitInverse(Math.max(0, v.z))).applyMatrix3(inv(ACES_IN));
  v.multiplyScalar(0.6 / Render.toneMappingExposure);
  return [Math.max(0, v.x), Math.max(0, v.y), Math.max(0, v.z)];
}

const f = (n: number) => n.toFixed(6);
const mat = (m: THREE.Matrix3) => `mat3(${m.clone().invert().elements.map(f).join(', ')})`; // elements are column-major

/** GLSL: `vec3 teDisplayToScene(vec3 c)`. Prepend to a fragment shader and wrap its final colour. */
export const DISPLAY_COLOR_GLSL = /* glsl */ `
#ifndef TE_DISPLAY_COLOR
#define TE_DISPLAY_COLOR
vec3 teDisplayToScene(vec3 c) {
#ifdef TONE_MAPPING
  return c;
#else
  c = clamp(c, 0.0, ${f(MAX_DISPLAY)});
  c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
  c = max(${mat(ACES_OUT)} * c, 0.0);
  vec3 a = 1.0 - 0.983729 * c;
  vec3 b = 0.0245786 - 0.432951 * c;
  vec3 k = -(0.000090537 + 0.238081 * c);
  c = (-b + sqrt(max(b * b - 4.0 * a * k, 0.0))) / (2.0 * a);
  return max(${mat(ACES_IN)} * c * ${f(0.6 / Render.toneMappingExposure)}, 0.0);
#endif
}
#endif
`;

/** The same for the scene fog: three.js mixes the fog colour in after tone mapping and sRGB (fog_fragment comes
 *  last), so on a direct render the fog colour reaches the screen as is, but inside the post chain it was
 *  brightened with everything else (pale, milky distance). Patches the shared fog chunks once, before any
 *  material compiles (GameRenderer's constructor). Shaders that copy the fog mix (landmarks/glowMaterial.ts)
 *  call teDisplayToScene(fogColor) themselves. */
let fogFixed = false;
export function installFogDisplayColor(): void {
  if (fogFixed) return;
  fogFixed = true;
  const pars = THREE.ShaderChunk.fog_pars_fragment;
  THREE.ShaderChunk.fog_pars_fragment = `${pars}\n#ifdef USE_FOG\n${DISPLAY_COLOR_GLSL}\n#endif\n`;
  const frag = THREE.ShaderChunk.fog_fragment;
  const find = 'mix( gl_FragColor.rgb, fogColor, fogFactor )';
  if (!frag.includes(find)) throw new Error('displayColor: three.js fog_fragment changed');
  THREE.ShaderChunk.fog_fragment = frag.replace(find, 'mix( gl_FragColor.rgb, teDisplayToScene( fogColor ), fogFactor )');
}
