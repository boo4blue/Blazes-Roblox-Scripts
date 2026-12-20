// The ground painted as grass (user 2026-12-20: "fill up the entire ground with all grass"): the terrain's own copy
// of the surface material. On green ground no steeper than GrassField.minNy, the vertex colour is pulled towards a
// pattern of grass clumps (lighter tips, darker roots) and fine strokes in world space, so the ground between and
// past the blades (world/terrain/grassField.ts) still reads as grass. Strokes fade where they get smaller than a
// pixel (no shimmer). Rock, sand and mud are not green and stay as they are. Numbers: GroundGrass in webTuning.ts.
import * as THREE from 'three';
import { GrassField, GroundGrass as G } from '../config/webTuning';
import { createMaterial } from './materials';

const f = (n: number) => n.toFixed(4);

const VERTEX_HEAD = /* glsl */ `
varying vec3 vTeGgPos;
varying float vTeGgNy;
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vTeGgPos;
varying float vTeGgNy;
float teGgHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float teGgNoise(vec2 p) {
  vec2 i = floor(p); vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(teGgHash(i), teGgHash(i + vec2(1.0, 0.0)), u.x), mix(teGgHash(i + vec2(0.0, 1.0)), teGgHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

function fragmentPaint(): string {
  const [sx, sz] = G.strokeScale;
  const [tr, tg, tb] = G.tipLift;
  return /* glsl */ `
  {
    vec3 te_c = diffuseColor.rgb;
    float te_green = smoothstep(0.0, ${f(G.greenSoft)}, te_c.g - max(te_c.r, te_c.b));
    float te_flat = smoothstep(${f(GrassField.minNy - 0.05)}, ${f(GrassField.minNy + 0.05)}, vTeGgNy);
    float te_on = te_green * te_flat;
    if (te_on > 0.0) {
      vec2 te_xz = vTeGgPos.xz;
      float te_clump = teGgNoise(te_xz * ${f(G.clumpScale)}) * 0.65 + teGgNoise(te_xz * ${f(G.clumpScale * 2.7)} + 7.3) * 0.35;
      vec2 te_sp = mat2(0.8, -0.6, 0.6, 0.8) * te_xz * vec2(${f(sx)}, ${f(sz)});
      float te_stroke = teGgNoise(te_sp);
      float te_px = length(fwidth(te_sp)); // stroke cells per pixel: past ~1 they shimmer
      float te_aa = 1.0 - smoothstep(0.35, 1.0, te_px);
      float te_t = mix(te_clump, mix(0.5, te_stroke, te_aa), ${f(G.strokeShare)});
      vec3 te_paint = mix(te_c * ${f(G.rootShade)}, te_c * vec3(${f(tr)}, ${f(tg)}, ${f(tb)}), te_t);
      diffuseColor.rgb = mix(te_c, te_paint, te_on * ${f(G.strength)});
    }
  }`;
}

let shared: THREE.Material | null = null;

/** The terrain's material: the surface material (ground holes, scars, depletion tint) plus the painted grass. */
export function groundGrassMaterial(): THREE.Material {
  if (shared) return shared;
  const m = createMaterial('surface', false, false, 1, true).material;
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    const rep = (src: string, find: string, by: string) => {
      if (!src.includes(find)) throw new Error(`ground grass shader: missing ${find}`);
      return src.replace(find, by);
    };
    let v = VERTEX_HEAD + shader.vertexShader;
    v = rep(
      v,
      '#include <project_vertex>',
      `#include <project_vertex>
  vTeGgPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vTeGgNy = normalize(mat3(modelMatrix) * objectNormal).y;`,
    );
    shader.vertexShader = v;
    let fs = FRAGMENT_HEAD + shader.fragmentShader;
    fs = rep(fs, '#include <color_fragment>', `#include <color_fragment>\n${fragmentPaint()}`);
    shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'ground-grass';
  shared = m;
  return m;
}
