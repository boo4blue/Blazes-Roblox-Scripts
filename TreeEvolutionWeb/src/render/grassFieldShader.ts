// The grass field's shader (world/terrain/grassField.ts), patched on top of the stylised foliage material the grass
// tufts use (render/foliageShader.ts, ground holes and scars included). Every blade is built in the vertex shader from
// its place in the patch (`aBlade`) and the patch's ground (`aPatch`, `aGround`), so nothing per blade is stored:
// - thinning: a blade's rank against the density at its distance; blades shrink away before they are dropped; far
//   blades grow wider (farWiden) so the thinned field still covers the ground; blades standing in water (aWet) go;
// - ground-lit: every blade takes the normal of the ground under it, so the field shades like one painted surface;
//   colour runs from the ground's own colour at the foot to the area's grass colour at the tip, and far blades turn
//   into the ground colour;
// - wind: the trees' gust field rolls across it downwind, a faster ripple on top, each blade its own sway; tips bend
//   most; characters push blades away (uTeGrassPush), the total lean is capped so grass never lies flat;
// - looking towards the sun, the top part of each blade glints (only where the sun reaches: teSunLit), flickering
//   with its sway; grazing views pick up the pale air colour.
// Numbers: GrassField in webTuning.ts.
import * as THREE from 'three';
import { FoliageWind, GrassField } from '../config/webTuning';
import { foliageUniforms } from './foliageShader';

const f = (n: number) => n.toFixed(4);
const MAX_PUSH = GrassField.push.max;

/** Characters bending the grass: xyz where they stand, w radius (0 = unused). Written by GrassField each frame. */
export const grassFieldUniforms = {
  uTeGrassPush: { value: Array.from({ length: MAX_PUSH }, () => new THREE.Vector4(0, 0, 0, 0)) },
  /** Density rings (m): full until x, half by y, a quarter by z, an eighth by w; none by uTeGrassEnd. */
  uTeGrassRings: { value: new THREE.Vector4(10, 20, 30, 40) },
  uTeGrassEnd: { value: 50 },
  /** Settings "Grass density" (0.25..1): scales the density everywhere. */
  uTeGrassAmount: { value: 1 },
};

function vertexHead(): string {
  return /* glsl */ `
attribute vec4 aBlade;   // u, v in the patch (0..1), rank (0 = kept longest), hash
attribute vec4 aPatch;   // x0, z0, density 0..1, height factor
attribute vec4 aGround;  // ground height at (x0,z0), (x0+P,z0), (x0,z0+P), (x0+P,z0+P)
attribute vec3 aGroundCol;
attribute vec3 aGrassCol;
attribute vec4 aWet;     // water at the four corners (1 = wet), same order as aGround
uniform vec4 uTeGrassPush[${MAX_PUSH}];
uniform vec4 uTeGrassRings;
uniform float uTeGrassEnd;
uniform float uTeGrassAmount;
varying vec3 vTeGrassCol;
varying float vTeGrassTip;
varying float vTeGrassGlint;
float teGrassHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float teGrassNoise(vec2 p) {
  vec2 i = floor(p); vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(teGrassHash(i), teGrassHash(i + vec2(1.0, 0.0)), u.x), mix(teGrassHash(i + vec2(0.0, 1.0)), teGrassHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float teGrassDensity(float d) {
  vec4 r = uTeGrassRings;
  if (d < r.x) return 1.0;
  if (d < r.y) return mix(1.0, 0.5, (d - r.x) / (r.y - r.x));
  if (d < r.z) return mix(0.5, 0.25, (d - r.y) / (r.z - r.y));
  if (d < r.w) return mix(0.25, 0.125, (d - r.z) / (r.w - r.z));
  return mix(0.125, 0.0, clamp((d - r.w) / (uTeGrassEnd - r.w), 0.0, 1.0));
}
`;
}

function vertexNormal(): string {
  return /* glsl */ `
  {
    float te_gdx = ((aGround.y - aGround.x) + (aGround.w - aGround.z)) * 0.5 / ${f(GrassField.patchM)};
    float te_gdz = ((aGround.z - aGround.x) + (aGround.w - aGround.y)) * 0.5 / ${f(GrassField.patchM)};
    objectNormal = normalize(vec3(-te_gdx, 1.0, -te_gdz));
  }`;
}

function vertexBlade(): string {
  const g = GrassField;
  const w = g.wind;
  const a = (FoliageWind.directionDeg * Math.PI) / 180;
  return /* glsl */ `
  {
    vec2 te_uv = aBlade.xy;
    vec2 te_xz = aPatch.xy + te_uv * ${f(g.patchM)};
    float te_gh = mix(mix(aGround.x, aGround.y, te_uv.x), mix(aGround.z, aGround.w, te_uv.x), te_uv.y) - 0.03;
    float te_r1 = teGrassHash(te_xz);
    float te_r2 = teGrassHash(te_xz + 17.31);
    float te_r3 = teGrassHash(te_xz + 41.73);
    float te_r4 = teGrassHash(te_xz + 73.19);
    float te_r5 = teGrassHash(te_xz + 97.07);
    // Thinning with distance: blades ranked past the density shrink away, then are gone.
    float te_d = distance(cameraPosition.xz, te_xz);
    float te_den = teGrassDensity(te_d) * aPatch.z * uTeGrassAmount;
    float te_keep = 1.0 - smoothstep(te_den - ${f(g.fadeRank)}, te_den, aBlade.z);
    float te_wet = mix(mix(aWet.x, aWet.y, te_uv.x), mix(aWet.z, aWet.w, te_uv.x), te_uv.y);
    te_keep *= step(te_wet, 0.5); // the corner nearest is in water: no blade here
    float te_h = mix(${f(g.height[0])}, ${f(g.height[1])}, te_r1) * aPatch.w * te_keep;
    float te_w = mix(${f(g.width[0])}, ${f(g.width[1])}, te_r2) * (0.3 + 0.7 * te_keep) * step(0.001, te_keep)
      * (1.0 + ${f(g.farWiden)} * smoothstep(uTeGrassRings.x, uTeGrassEnd, te_d));
    float te_ang = te_r3 * 6.2832;
    vec2 te_f = vec2(cos(te_ang), sin(te_ang));
    vec2 te_side = vec2(-te_f.y, te_f.x);
    float te_own = mix(${f(g.ownLean[0])}, ${f(g.ownLean[1])}, te_r4);
    // Wind: the trees' gust field rolling downwind, a faster ripple, the blade's own sway.
    vec2 te_dir = vec2(${f(Math.cos(a))}, ${f(Math.sin(a))});
    float te_gust = teGrassNoise(te_xz * ${f(FoliageWind.gustScale)} - te_dir * uTime * ${f(FoliageWind.gustSpeed)});
    float te_rip = teGrassNoise(te_xz * ${f(w.rippleScale)} - te_dir * uTime * ${f(w.rippleSpeed)} + 31.7);
    float te_sway = sin(uTime * ${f(w.swayHz * Math.PI * 2)} + te_r5 * 6.2832);
    vec2 te_lean = te_dir * (${f(w.baseLean)} + ${f(w.waveLean)} * te_gust + ${f(w.rippleLean)} * (te_rip - 0.5) * 2.0) + te_f * ${f(w.swayLean)} * te_sway;
    // Characters push blades away from them.
    for (int te_i = 0; te_i < ${MAX_PUSH}; te_i++) {
      vec4 te_p = uTeGrassPush[te_i];
      if (te_p.w <= 0.0) continue;
      vec2 te_dd = te_xz - te_p.xz;
      float te_dl = length(te_dd);
      if (te_dl < te_p.w) te_lean += te_dd / max(te_dl, 1e-3) * ${f(g.push.lean)} * (1.0 - te_dl / te_p.w);
    }
    float te_ll = length(te_lean);
    if (te_ll > ${f(g.push.maxLean)}) te_lean *= ${f(g.push.maxLean)} / te_ll;
    float te_hf = position.y;
    // Two straight pieces: the top half leans more than the bottom; wind and pushes bend the tip most.
    vec2 te_off = te_f * te_own * (te_hf + ${f(g.topLean)} * max(te_hf - 0.5, 0.0)) + te_lean * te_hf * te_hf;
    float te_up = te_hf * (1.0 - 0.4 * min(dot(te_lean, te_lean), 1.0) * te_hf);
    transformed = vec3(te_xz.x, te_gh, te_xz.y) + vec3(te_side.x, 0.0, te_side.y) * position.x * te_w + vec3(te_off.x, te_up, te_off.y) * te_h;
    // Colour: ground colour at the foot, the area's grass at the tip; far blades turn into the ground.
    vec3 te_foot = aGroundCol * ${f(g.footShade)};
    vec3 te_tip = mix(aGrassCol, aGroundCol, ${f(g.groundTint)}) * ${f(g.tipShade)};
    vec3 te_col = mix(te_foot, te_tip, te_hf);
    vTeGrassCol = mix(te_col, aGroundCol, smoothstep(uTeGrassRings.y, uTeGrassEnd, te_d) * ${f(g.farToGround)});
    vTeGrassTip = te_hf;
    vTeGrassGlint = 0.5 + 0.5 * sin(uTime * ${f(w.swayHz * Math.PI * 2 * 1.7)} + te_r5 * 6.2832 + te_gust * 6.0);
  }`;
}

function fragmentAfterLights(): string {
  const gl = GrassField.glint;
  return /* glsl */ `
  {
    vec3 te_sd = normalize((viewMatrix * vec4(uTeSunDir, 0.0)).xyz);
    vec3 te_toCam = normalize(vViewPosition);
    float te_look = pow(saturate(dot(-te_toCam, te_sd)), ${f(gl.power)});
    float te_tipm = smoothstep(${f(gl.tipFrom)}, 1.0, vTeGrassTip);
    float te_fl = mix(1.0, vTeGrassGlint, ${f(gl.flicker)});
    reflectedLight.directSpecular += uTeSunColor * teSunLit * te_look * te_tipm * te_fl * ${f(gl.strength * 0.3)};
  }`;
}

/** Adds the grass field to a stylised foliage material (createMaterial('foliage', false, true, …, true)). */
export function asGrassField(material: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  material.vertexColors = false; // the colour comes from the patch (vTeGrassCol)
  material.side = THREE.DoubleSide;
  material.defines = { ...(material.defines ?? {}), TE_SUN_LIT: '' };
  const base = material.onBeforeCompile.bind(material);
  const sky = GrassField.sky;
  material.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uTeGrassPush = grassFieldUniforms.uTeGrassPush;
    shader.uniforms.uTeGrassRings = grassFieldUniforms.uTeGrassRings;
    shader.uniforms.uTeGrassEnd = grassFieldUniforms.uTeGrassEnd;
    shader.uniforms.uTeGrassAmount = grassFieldUniforms.uTeGrassAmount;
    shader.uniforms.uTeSunDir = foliageUniforms.uTeSunDir;
    shader.uniforms.uTeSunColor = foliageUniforms.uTeSunColor;
    const rep = (src: string, find: string, by: string) => {
      if (!src.includes(find)) throw new Error(`grass field shader: missing ${find}`);
      return src.replace(find, by);
    };
    let v = vertexHead() + shader.vertexShader;
    v = rep(v, '#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vertexNormal()}`);
    v = rep(v, '#include <begin_vertex>', `#include <begin_vertex>\n${vertexBlade()}`);
    shader.vertexShader = v;
    let fs = 'varying vec3 vTeGrassCol;\nvarying float vTeGrassTip;\nvarying float vTeGrassGlint;\n' + shader.fragmentShader;
    fs = rep(fs, '#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vTeGrassCol;');
    // Ground-lit: both faces keep the ground's normal (no back-face flip).
    fs = rep(fs, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    fs = rep(fs, '#include <lights_fragment_end>', `#include <lights_fragment_end>\n${fragmentAfterLights()}`);
    fs = rep(
      fs,
      '#include <opaque_fragment>',
      `#ifdef USE_FOG
  {
    float te_graze = pow(1.0 - saturate(abs(dot(normalize(vViewPosition), normal))), ${f(sky.power)}) * ${f(sky.strength)};
    outgoingLight = mix(outgoingLight, fogColor, te_graze);
  }
  #endif
  #include <opaque_fragment>`,
    );
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => 'grass-field';
  return material;
}
