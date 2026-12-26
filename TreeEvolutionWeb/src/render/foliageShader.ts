// Stylised foliage for every scenery tree (a patch on the shared Lambert tree material, so it stays cheap
// on phones): normals of leaf vertices blend towards their canopy clump's centre (the canopy reads as soft
// volumes, not facets); light falls through a soft two-tone ramp on half-lambert with a raised floor and
// a brighter sky fill; the shade is tinted cool (teal by day, blue by night) rather than only darker and leaf
// normals lean up a little (fluffy, top-lit canopies); leaves catch a rim light and glow warm when the sun is behind them; each tree's
// leaf colour is nudged in hue / saturation / value from a hash of where it stands; and the wind bends
// whole trees from the base with slow world-space gusts (neighbours move together) plus a leaf flutter.
//
// Geometry attributes (world/terrain/treeShapes.ts): `wind` 0 at the base .. 1 at the top, `leaf` 1 on
// leaves / leaf cards (0 on bark, rocks, grass), `clump` the leaf's clump centre in model space, `crown` (scenery
// trees) the whole crown's centre in xyz with w 0: leaf normals also lean out from it, and other leaves' shadows
// turn into the cool crown shade there (dappled light). Models missing `leaf` / `clump` read 0 there and shade as
// bark; missing `crown` reads w 1 (off). Numbers: FoliageLook / FoliageWind in webTuning.ts.
import * as THREE from 'three';
import { FoliageLook, FoliageWind } from '../config/webTuning';

const f = (n: number) => n.toFixed(4);

/** The sun (or moon) for the leaf glow, unshadowed: leaves in their own canopy's shade still glow. */
export const foliageUniforms = {
  uTeSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uTeSunColor: { value: new THREE.Color(0, 0, 0) },
  uTeShadeTint: { value: new THREE.Color(...FoliageLook.shadeTintDay) },
};

const dayTint = new THREE.Color(...FoliageLook.shadeTintDay);
const nightTint = new THREE.Color(...FoliageLook.shadeTintNight);
/** 0 = day .. 1 = night: blends the shade tint (dayNightLighting.ts calls this each frame). */
export function setFoliageShadeNight(night: number): void {
  const n = Math.min(1, Math.max(0, night));
  foliageUniforms.uTeShadeTint.value.copy(dayTint).lerp(nightTint, n);
}

const sunDir = new THREE.Vector3();
/** Call each frame after the lights are set (atmosphere.ts does, before the sky renders). */
export function followSunForFoliage(light: THREE.DirectionalLight): void {
  foliageUniforms.uTeSunDir.value.copy(sunDir.copy(light.position).sub(light.target.position).normalize());
  foliageUniforms.uTeSunColor.value.copy(light.color).multiplyScalar(light.intensity);
}

function glowChunk(): string {
  const l = FoliageLook;
  const [tr, tg, tb] = l.translucencyTint;
  return /* glsl */ `
  if (vTeLeaf > 0.5) {
    vec3 te_v = normalize(vViewPosition);
    vec3 te_l = normalize((viewMatrix * vec4(uTeSunDir, 0.0)).xyz);
    // Looking towards the sun through a leaf; strongest on the side facing away from it.
    float te_toward = pow(saturate(dot(te_v, te_l)), ${f(l.translucencyPower)});
    float te_thin = 0.5 + 0.5 * saturate(-dot(normal, te_l));
    totalEmissiveRadiance += diffuseColor.rgb * uTeSunColor * vec3(${f(tr)}, ${f(tg)}, ${f(tb)}) * te_toward * te_thin * ${f(l.translucency * l.translucencyGain)};
  }`;
}

const VERTEX_HEAD = /* glsl */ `
attribute float wind;
attribute float leaf;
attribute vec3 clump;
attribute vec4 crown;
uniform float uTime;
varying float vTeLeaf;
varying float vTeCrown;
varying vec3 vTeSphere;
mat4 teTreeMatrix() {
  #ifdef USE_INSTANCING
  return modelMatrix * instanceMatrix;
  #else
  return modelMatrix;
  #endif
}
float teHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float teNoise(vec2 p) {
  vec2 i = floor(p); vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(teHash(i), teHash(i + vec2(1.0, 0.0)), u.x), mix(teHash(i + vec2(0.0, 1.0)), teHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Hue rotation in YIQ (keeps brightness).
vec3 teHue(vec3 c, float a) {
  float y = dot(c, vec3(0.299, 0.587, 0.114));
  float i = dot(c, vec3(0.596, -0.274, -0.322));
  float q = dot(c, vec3(0.211, -0.523, 0.312));
  float ca = cos(a); float sa = sin(a);
  vec2 iq = vec2(i * ca - q * sa, i * sa + q * ca);
  return max(vec3(y + 0.956 * iq.x + 0.621 * iq.y, y - 0.272 * iq.x - 0.647 * iq.y, y - 1.106 * iq.x + 1.703 * iq.y), 0.0);
}
`;

function vertexWind(scale: number): string {
  const a = (FoliageWind.directionDeg * Math.PI) / 180;
  const w = FoliageWind;
  return /* glsl */ `
  {
    mat4 te_m = teTreeMatrix();
    vec3 te_base = te_m[3].xyz;
    float te_s2 = max(dot(te_m[0].xyz, te_m[0].xyz), 1e-6);
    vec2 te_dir = vec2(${f(Math.cos(a))}, ${f(Math.sin(a))});
    float te_g = teNoise(te_base.xz * ${f(w.gustScale)} - te_dir * uTime * ${f(w.gustSpeed)});
    float te_ph = teHash(te_base.xz) * 6.2832;
    float te_bend = ${f(w.bendM)} + ${f(w.gustM)} * te_g + ${f(w.swayM)} * sin(uTime * ${f(w.swayHz * Math.PI * 2)} + te_ph);
    vec3 te_w = vec3(te_dir.x, 0.0, te_dir.y) * te_bend * wind;
    vec3 te_wp = (te_m * vec4(transformed, 1.0)).xyz;
    te_w += vec3(0.6, 1.0, 0.6) * ${f(w.flutterM)} * sin(uTime * ${f(w.flutterHz * Math.PI * 2)} + dot(te_wp, vec3(1.7, 2.3, 1.1))) * leaf * wind;
    // World metres -> model space (uniform scale s: M^T d / s^2).
    transformed += transpose(mat3(te_m)) * te_w * ${f(scale)} / te_s2;
  }`;
}

const VERTEX_COLOUR = /* glsl */ `
  vTeLeaf = leaf;
  vTeCrown = 1.0 - crown.w; // 1 on scenery-tree leaves (crown attribute), 0 elsewhere (missing reads w = 1)
  {
    vec3 te_sn = normalize(position - clump + vec3(0.0, 1e-4, 0.0));
    // Whole-crown shading: lean the clump's sphere normal out from the middle of the whole crown too.
    vec3 te_cn = normalize(position - crown.xyz + vec3(0.0, 1e-4, 0.0));
    te_sn = normalize(mix(te_sn, te_cn, vTeCrown * ${f(FoliageLook.crownNormals)}));
    #ifdef USE_INSTANCING
    te_sn = mat3(instanceMatrix) * te_sn;
    #endif
    vTeSphere = normalize(normalMatrix * te_sn);
  }
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
  if (leaf > 0.5) {
    vec3 te_b = teTreeMatrix()[3].xyz;
    float te_h1 = teHash(te_b.xz * 0.731);
    float te_h2 = teHash(te_b.zx * 1.173 + 4.1);
    float te_h3 = teHash(te_b.xz * 0.417 + 9.7);
    vec3 te_c = teHue(vColor.rgb, (te_h1 - 0.5) * 2.0 * ${f(FoliageLook.hueJitter * Math.PI)});
    float te_l = dot(te_c, vec3(0.299, 0.587, 0.114));
    te_c = mix(vec3(te_l), te_c, 1.0 + (te_h2 - 0.5) * 2.0 * ${f(FoliageLook.saturationJitter)});
    vColor.rgb = max(te_c * (1.0 + (te_h3 - 0.5) * 2.0 * ${f(FoliageLook.valueJitter)}), 0.0);
  }
  #endif
`;

function lightingChunk(): string {
  const l = FoliageLook;
  return /* glsl */ `
varying vec3 vViewPosition;
// Tint towards the cool shade colour by how deep in shade (0..1); leaves fully, bark less. Keeps brightness.
vec3 teShadeTint(float te_shade) {
  float te_k = ${f(l.shadeTintStrength)} * mix(${f(l.barkShadeTint)}, 1.0, clamp(vTeLeaf, 0.0, 1.0)) * te_shade;
  vec3 te_t = uTeShadeTint / max(dot(uTeShadeTint, vec3(0.299, 0.587, 0.114)), 1e-3);
  return mix(vec3(1.0), te_t, te_k);
}
struct LambertMaterial {
  vec3 diffuseColor;
  float specularStrength;
};
#ifdef TE_SUN_LIT
// How much of the sun reaches this fragment (1 lit .. 0 in shadow), for effects after the lights (grass glint).
float teSunLit = 1.0;
#endif
void RE_Direct_Lambert(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  #ifdef TE_SUN_LIT
  {
    vec3 te_sd0 = normalize((viewMatrix * vec4(uTeSunDir, 0.0)).xyz);
    float te_sl0 = dot(uTeSunColor, vec3(0.299, 0.587, 0.114));
    if (dot(directLight.direction, te_sd0) > 0.999 && te_sl0 > 1e-4) teSunLit = saturate(dot(directLight.color, vec3(0.299, 0.587, 0.114)) / te_sl0);
  }
  #endif
  float te_hl = dot(geometryNormal, directLight.direction) * 0.5 + 0.5;
  float te_r = smoothstep(${f(l.rampEdge - l.rampSoftness)}, ${f(l.rampEdge + l.rampSoftness)}, te_hl);
  float te_leaf = clamp(vTeLeaf, 0.0, 1.0);
  float te_floor = mix(${f(l.barkShadeLevel)}, ${f(l.shadeLevel)}, te_leaf);
  vec3 te_col = directLight.color;
  // Dappled light on scenery-tree leaves: the sun's shadow (other leaves' shadows) becomes the same cool, raised
  // shade as the crown's dark side instead of plain black, so sun spots read through the crown.
  if (vTeCrown > 0.5 && te_leaf > 0.5) {
    vec3 te_sd = normalize((viewMatrix * vec4(uTeSunDir, 0.0)).xyz);
    float te_sunLum = dot(uTeSunColor, vec3(0.299, 0.587, 0.114));
    if (dot(directLight.direction, te_sd) > 0.999 && te_sunLum > 1e-4) {
      float te_lit = saturate(dot(directLight.color, vec3(0.299, 0.587, 0.114)) / te_sunLum);
      te_r *= mix(${f(1 - l.dappleStrength)}, 1.0, te_lit);
      te_col = uTeSunColor;
    }
  }
  vec3 te_light = mix(te_floor, 1.0, te_r) * te_col * teShadeTint(1.0 - te_r);
  float te_rim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), ${f(l.rimPower)}) * ${f(l.rimStrength)} * te_r;
  te_light += te_col * te_rim;
  reflectedLight.directDiffuse += te_light * BRDF_Lambert(material.diffuseColor);
}
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  reflectedLight.indirectDiffuse += irradiance * ${f(l.ambientBoost)} * teShadeTint(1.0) * BRDF_Lambert(material.diffuseColor);
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
}

function replaceOnce(src: string, find: string, by: string): string {
  if (!src.includes(find)) throw new Error(`foliage shader: missing ${find}`);
  return src.replace(find, by);
}

/** Patches a MeshLambertMaterial's shader (call inside onBeforeCompile). `uTime` must be bound by the caller.
 *  `windScale` shrinks the wind for small trees (FoliageWind.*Scale). */
export function applyFoliageLook(shader: THREE.WebGLProgramParametersWithUniforms, windScale = 1): void {
  let v = VERTEX_HEAD + shader.vertexShader;
  v = replaceOnce(v, '#include <color_vertex>', `#include <color_vertex>\n${VERTEX_COLOUR}`);
  v = replaceOnce(v, '#include <begin_vertex>', `#include <begin_vertex>\n${vertexWind(windScale)}`);
  shader.vertexShader = v;
  shader.uniforms.uTeSunDir = foliageUniforms.uTeSunDir;
  shader.uniforms.uTeSunColor = foliageUniforms.uTeSunColor;
  shader.uniforms.uTeShadeTint = foliageUniforms.uTeShadeTint;
  let fs = 'varying float vTeLeaf;\nvarying float vTeCrown;\nvarying vec3 vTeSphere;\nuniform vec3 uTeSunDir;\nuniform vec3 uTeSunColor;\nuniform vec3 uTeShadeTint;\n' + shader.fragmentShader;
  fs = replaceOnce(fs, '#include <lights_lambert_pars_fragment>', lightingChunk());
  fs = replaceOnce(
    fs,
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
    if (vTeLeaf > 0.5) {
      normal = normalize(mix(normal, normalize(vTeSphere), ${f(FoliageLook.sphereNormals)}));
      normal = normalize(normal + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * ${f(FoliageLook.upNormal)});
    }`,
  );
  fs = replaceOnce(fs, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glowChunk()}`);
  shader.fragmentShader = fs;
}
