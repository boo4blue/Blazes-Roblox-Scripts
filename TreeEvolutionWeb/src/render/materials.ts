// The four material families (same split as the Unreal M_TE_* materials): Surface, Foliage (two-
// sided, wind sway weighted by vertex alpha), Emissive (unlit glow) and Water (translucent).
// Every material supports the shared parameters HighlightAmount / HighlightColor / Depletion.
import * as THREE from 'three';
import { Render } from '../config/webTuning';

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

function patch(material: THREE.Material, kind: MaterialKind, params: HighlightParams): void {
  const [tr, tg, tb] = Render.depletedTint;
  const [ax, ay, az] = Render.windAmplitudeM;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHighlight = params.highlight;
    shader.uniforms.uHighlightColor = params.highlightColor;
    shader.uniforms.uDepletion = params.depletion;
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.fragmentShader = HEADER + shader.fragmentShader;
    if (kind === 'foliage') {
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
  material.customProgramCacheKey = () => `tree-${kind}`;
}

export function createMaterial(kind: MaterialKind): TreeMaterial {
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
        shininess: 90,
        specular: new THREE.Color(0.5, 0.55, 0.6),
        depthWrite: false,
      });
      break;
  }
  patch(material, kind, params);
  return { material, params };
}

/** One shared instance per kind for static scenery (terrain, decor). */
const sharedCache = new Map<MaterialKind, TreeMaterial>();
export function sharedMaterial(kind: MaterialKind): THREE.Material {
  let m = sharedCache.get(kind);
  if (!m) {
    m = createMaterial(kind);
    sharedCache.set(kind, m);
  }
  return m.material;
}
