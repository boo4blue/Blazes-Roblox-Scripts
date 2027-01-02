// The four material families (same split as the Unreal M_TE_* materials): Surface, Foliage (two-
// sided, wind sway weighted by vertex alpha), Emissive (unlit glow) and Water (translucent).
// Every material supports the shared parameters HighlightAmount / HighlightColor / Depletion.
import * as THREE from 'three';
import { FoliageLook, Render, WaterLook } from '../config/webTuning';
import { applyFoliageLook } from './foliageShader';
import { occluderUniforms } from './occluder';
import { addGroundHoles } from './groundHoles';
import { addGroundDamage } from './groundDamageMask';
import { applyWaterLook } from './waterLook';
import { applyRockCap } from './rockLook';

export type MaterialKind = 'surface' | 'foliage' | 'emissive' | 'water';

export interface HighlightParams {
  highlight: { value: number };
  highlightColor: { value: THREE.Color };
  depletion: { value: number };
}

/** Shared by every material: world time for wind (seconds, already dilated). */
export const sharedUniforms = { uTime: { value: 0 } };

export interface TreeMaterial {
  material: THREE.Material;
  params: HighlightParams;
}

function makeParams(): HighlightParams {
  return { highlight: { value: 0 }, highlightColor: { value: new THREE.Color(0.55, 1, 0.6) }, depletion: { value: 0 } };
}

const HEADER = /* glsl */ `
uniform float uHighlight;
uniform vec3 uHighlightColor;
uniform float uDepletion;
`;

function patch(material: THREE.Material, kind: MaterialKind, params: HighlightParams, occlude = false, stylised = false, windScale = 1, holes = false): void {
  const [tr, tg, tb] = Render.depletedTint;
  const [ax, ay, az] = Render.windAmplitudeM;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHighlight = params.highlight;
    shader.uniforms.uHighlightColor = params.highlightColor;
    shader.uniforms.uDepletion = params.depletion;
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.fragmentShader = HEADER + shader.fragmentShader;
    if (occlude) addOccluder(shader);
    if (holes) {
      addGroundHoles(shader);
      addGroundDamage(shader, kind === 'surface' ? 'surface' : kind === 'foliage' ? 'grass' : 'other'); // phase D: low foliage (grass, tufts) is torn away too
    }
    if (kind === 'water') applyWaterLook(shader, sharedUniforms.uTime); // ripples, sky reflection, pond-edge foam
    if (stylised) {
      applyFoliageLook(shader, windScale);
    } else if (kind === 'foliage') {
      shader.vertexShader = `attribute float wind;\nuniform float uTime;\n` + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec4 te_wp = modelMatrix * vec4(transformed, 1.0);
          float te_s = sin(uTime * ${Render.windSpeed.toFixed(3)} + te_wp.x * ${Render.windPhaseScale.toFixed(3)} + te_wp.z * 0.7 * ${Render.windPhaseScale.toFixed(3)});
          transformed += vec3(${ax.toFixed(4)}, ${ay.toFixed(4)}, ${az.toFixed(4)}) * te_s * wind;
        }`,
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(${tr}, ${tg}, ${tb}), uDepletion);`,
    );
    if (kind === 'emissive') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = diffuseColor.rgb * ${Render.emissiveStrength.toFixed(3)} + uHighlightColor * uHighlight * ${Render.highlightGlow.toFixed(3)};`,
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uHighlightColor * uHighlight * ${Render.highlightGlow.toFixed(3)} * 0.5;`,
      );
    }
  };
  // All instances of a kind share one compiled program.
  material.customProgramCacheKey = () => `tree-${kind}${occlude ? '-occ' : ''}${holes ? '-holes' : ''}${stylised ? `-sty${windScale}` : ''}${(material as THREE.MeshLambertMaterial).map ? '-map' : ''}`;
}

/** World position to the fragment shader; drop dithered pixels near the camera -> focus line. */
function addOccluder(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uOccOn = occluderUniforms.uOccOn;
  shader.uniforms.uOccCam = occluderUniforms.uOccCam;
  shader.uniforms.uOccFocus = occluderUniforms.uOccFocus;
  shader.vertexShader = 'varying vec3 vTeWorld;\n' + shader.vertexShader.replace(
    '#include <project_vertex>',
    `#include <project_vertex>
    {
      vec4 te_o = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      te_o = instanceMatrix * te_o;
      #endif
      vTeWorld = (modelMatrix * te_o).xyz;
    }`,
  );
  const f = (n: number) => n.toFixed(3);
  shader.fragmentShader = 'varying vec3 vTeWorld;\nuniform float uOccOn;\nuniform vec3 uOccCam;\nuniform vec3 uOccFocus;\n' + shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
    if (uOccOn > 0.5) {
      vec3 te_seg = uOccFocus - uOccCam;
      float te_len = length(te_seg);
      vec3 te_d = te_seg / max(te_len, 0.0001);
      vec3 te_rel = vTeWorld - uOccCam;
      float te_t = dot(te_rel, te_d);
      float te_k = 1.0 - smoothstep(${f(Render.occludeNearM - Render.occludeEdgeM)}, ${f(Render.occludeNearM)}, length(te_rel));
      if (te_t > 0.0 && te_t < te_len - ${f(Render.occludeFocusGapM)}) {
        float te_r = length(te_rel - te_d * te_t);
        te_k = max(te_k, 1.0 - smoothstep(${f(Render.occludeRadiusM - Render.occludeEdgeM)}, ${f(Render.occludeRadiusM)}, te_r));
      }
      float te_n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (te_n < te_k * ${f(Render.occludeMaxHidden)}) discard;
    }`,
  );
}

/** `stylised`: the foliage look (render/foliageShader.ts) with its wind × `windScale`. `holes`: cut by the cave
 *  mouths (render/groundHoles.ts) and ground damage (render/groundDamageMask.ts; low foliage is torn away by scars). */
export function createMaterial(kind: MaterialKind, occlude = false, stylised = false, windScale = 1, holes = false): TreeMaterial {
  const params = makeParams();
  let material: THREE.Material;
  switch (kind) {
    case 'surface':
      material = new THREE.MeshLambertMaterial({ vertexColors: true });
      break;
    case 'foliage':
      material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      break;
    case 'emissive':
      material = new THREE.MeshBasicMaterial({ vertexColors: true });
      break;
    case 'water':
      material = new THREE.MeshPhongMaterial({
        vertexColors: true,
        transparent: true,
        opacity: Render.waterOpacity,
        shininess: WaterLook.pondShininess,
        specular: new THREE.Color(0.5, 0.55, 0.6).multiplyScalar(WaterLook.pondSpecular / 0.5),
        depthWrite: false,
      });
      break;
  }
  patch(material, kind, params, occlude, stylised, windScale, holes);
  return { material, params };
}

/** One shared instance per kind for static scenery (terrain, decor). Surface and foliage are cut by the cave
 *  mouths (render/groundHoles.ts). */
const sharedCache = new Map<MaterialKind, TreeMaterial>();
export function sharedMaterial(kind: MaterialKind): THREE.Material {
  let m = sharedCache.get(kind);
  if (!m) {
    m = createMaterial(kind, false, false, 1, kind === 'surface' || kind === 'foliage');
    sharedCache.set(kind, m);
  }
  return m.material;
}

/** Shared foliage for scenery trees: stylised (render/foliageShader.ts) and see-through where it blocks
 *  the follow camera (render/occluder.ts). */
let occluding: TreeMaterial | null = null;
export function sceneryTreeMaterial(): THREE.Material {
  occluding ??= createMaterial('foliage', true, true);
  return occluding.material;
}

/** Adds the leaf picture to a stylised foliage material, on leaves only (`leaf` attribute, render/foliageShader.ts):
 *  the picture multiplies the leaf colour and its alpha cuts the card's outline. Bark and other wood skip both in
 *  the main pass; in the shadow pass three.js alpha-tests everything, so wood points its uvs at an opaque texel
 *  (treeShapes.ts buildTree). */
/** Mip bias every leaf picture is sampled with (Graphics tab "Leaf blur", config/graphicsSettings.ts leafBlurBias). */
export const leafPictureBias = { value: 0 };

export function withLeafPicture(tm: TreeMaterial, texture: THREE.Texture): THREE.Material {
  const m = tm.material as THREE.MeshLambertMaterial;
  m.map = texture;
  m.alphaTest = FoliageLook.cardAlphaTest;
  m.alphaToCoverage = FoliageLook.cardSoftEdges; // soft leaf outlines with antialiasing (High); a plain cut elsewhere
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    const gate = (chunk: string, after = '') => {
      const inc = `#include <${chunk}>`;
      if (!shader.fragmentShader.includes(inc)) throw new Error(`leaf picture: missing ${inc}`);
      shader.fragmentShader = shader.fragmentShader.replace(inc, `if (vTeLeaf > 0.5) {\n${inc}\n${after}}`);
    };
    // Edge-on fade: the card's true face normal from screen derivatives (the shading normal is the clump's
    // sphere normal), so a card turning side-on thins away instead of drawing a line.
    const [lo, hi] = FoliageLook.cardEdgeFade;
    gate(
      'map_fragment',
      `vec3 teCardN = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));\n` +
        `diffuseColor.a *= smoothstep(${lo.toFixed(3)}, ${hi.toFixed(3)}, abs(dot(teCardN, normalize(vViewPosition))));\n`,
    );
    gate('alphatest_fragment');
    // Leaf blur (Graphics tab): the picture is sampled from a softer mip level, by a shared live bias.
    const mapChunk = THREE.ShaderChunk.map_fragment;
    const sample = 'texture2D( map, vMapUv )';
    if (!mapChunk.includes(sample)) throw new Error('leaf picture: map_fragment changed (no plain map sample)');
    shader.uniforms.teLeafBias = leafPictureBias;
    shader.fragmentShader = 'uniform float teLeafBias;\n' + shader.fragmentShader.replace('#include <map_fragment>', mapChunk.replace(sample, 'texture2D( map, vMapUv, teLeafBias )'));
  };
  m.userData.leafPicture = true; // render/leafShadows.ts gives these meshes cut-out shadows
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}-leafpic`;
  m.needsUpdate = true;
  return m;
}

/** Scenery trees made only of leaf cards (TreeShape.leafPuffs off): the occluding stylised tree material plus the
 *  leaf picture. One shared instance. */
let cardTrees: TreeMaterial | null = null;
export function cardTreeMaterial(texture: THREE.Texture): THREE.Material {
  if (!cardTrees) {
    cardTrees = createMaterial('foliage', true, true);
    withLeafPicture(cardTrees, texture);
  }
  return cardTrees.material;
}

/** Alpha-cut leaf cards fringing near tree canopies (TreeShape.cardQualities): the same look, plus the leaf texture. */
let cards: TreeMaterial | null = null;
export function leafCardMaterial(texture: THREE.Texture): THREE.Material {
  if (!cards) {
    cards = createMaterial('foliage', true, true);
    const m = cards.material as THREE.MeshLambertMaterial;
    m.map = texture;
    m.alphaTest = FoliageLook.cardAlphaTest;
    m.needsUpdate = true;
  }
  return cards.material;
}

/** Stylised rocks (world/terrain/rockStyle.ts): plain lit facets (the flat-faced look; the toon foliage shading
 *  washed them out) plus grass caps, cut by the cave mouths like other ground scenery. One shared instance. */
let rocks: TreeMaterial | null = null;
export function rockMaterial(): THREE.Material {
  if (!rocks) {
    rocks = createMaterial('surface', false, false, 1, true);
    const m = rocks.material;
    const base = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      base(shader, renderer);
      applyRockCap(shader);
    };
    const key = m.customProgramCacheKey.bind(m);
    m.customProgramCacheKey = () => `${key()}-rock`;
  }
  return rocks.material;
}
