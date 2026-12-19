// The grass cap on stylised rocks (world/terrain/rockStyle.ts bakes a `cap` weight per vertex): those pixels
// take the grass colour instead of the rock's tinted colour, so a grey rock still gets a green top. A patch
// on top of the surface material (render/materials.ts rockMaterial); models without `cap` read 0 and are unchanged.
// Numbers: StoneStyle in webTuning.ts.
import type * as THREE from 'three';
import { StoneStyle } from '../config/webTuning';

const f = (n: number) => n.toFixed(4);

function replaceOnce(src: string, find: string, by: string): string {
  if (!src.includes(find)) throw new Error(`rock look: missing ${find}`);
  return src.replace(find, by);
}

/** Patches a surface shader (call inside onBeforeCompile, after the other patches). */
export function applyRockCap(shader: THREE.WebGLProgramParametersWithUniforms): void {
  const [r, g, b] = StoneStyle.capColor;
  shader.vertexShader = replaceOnce(
    'attribute float cap;\nvarying float vTeCap;\n' + shader.vertexShader,
    '#include <begin_vertex>',
    '#include <begin_vertex>\n  vTeCap = cap;',
  );
  shader.fragmentShader = replaceOnce(
    'varying float vTeCap;\n' + shader.fragmentShader,
    '#include <color_fragment>',
    `#include <color_fragment>
    {
      float te_c = smoothstep(0.0, 1.0, vTeCap);
      // The grass is a little lighter where the cap weight is strongest (the middle of a top face).
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${f(r)}, ${f(g)}, ${f(b)}) * (0.85 + 0.3 * vTeCap), te_c);
    }`,
  );
}
