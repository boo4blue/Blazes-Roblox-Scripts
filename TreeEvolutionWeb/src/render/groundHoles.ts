// Holes in the ground (underground system phase 4: cave mouths). Materials made with holes (materials.ts: the
// shared terrain / scenery surface and foliage, the ground cover, the underground soil ceiling) drop every pixel
// inside a hole's circle (x / z) that is lower than its top (the ground there + CaveLook.holeTopAbove), so the cave shaft drawn
// under it (world/underground/dirtView.ts) shows through. Things standing higher (tree crowns) are kept.
// world/underground/caveView.ts sets the holes. Up to MAX_GROUND_HOLES at once.
import * as THREE from 'three';
import { CaveLook } from '../config/webTuning';

export const MAX_GROUND_HOLES = 4;

export const groundHoleUniforms = {
  /** (x, z, radius, top y) per hole. */
  uHoles: { value: Array.from({ length: MAX_GROUND_HOLES }, () => new THREE.Vector4(0, 0, 0, -1e9)) },
  uHoleCount: { value: 0 },
};

export function setGroundHoles(holes: { x: number; z: number; r: number; y: number }[]): void {
  const n = Math.min(holes.length, MAX_GROUND_HOLES);
  for (let i = 0; i < MAX_GROUND_HOLES; i++) {
    const h = holes[i];
    groundHoleUniforms.uHoles.value[i].set(h?.x ?? 0, h?.z ?? 0, h?.r ?? 0, h ? h.y + CaveLook.holeTopAbove : -1e9);
  }
  groundHoleUniforms.uHoleCount.value = n;
}

/** Adds the hole test to a material's shader (onBeforeCompile). */
export function addGroundHoles(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.uniforms.uHoles = groundHoleUniforms.uHoles;
  shader.uniforms.uHoleCount = groundHoleUniforms.uHoleCount;
  shader.vertexShader = 'varying vec3 vTeHole;\n' + shader.vertexShader.replace(
    '#include <project_vertex>',
    `#include <project_vertex>
    {
      vec4 te_h = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
      te_h = instanceMatrix * te_h;
      #endif
      vTeHole = (modelMatrix * te_h).xyz;
    }`,
  );
  shader.fragmentShader = `varying vec3 vTeHole;\nuniform vec4 uHoles[${MAX_GROUND_HOLES}];\nuniform int uHoleCount;\n` + shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>
    for (int te_i = 0; te_i < ${MAX_GROUND_HOLES}; te_i++) {
      if (te_i >= uHoleCount) break;
      vec4 te_hole = uHoles[te_i];
      vec2 te_dh = vTeHole.xz - te_hole.xy;
      if (vTeHole.y < te_hole.w && dot(te_dh, te_dh) < te_hole.z * te_hole.z) discard;
    }`,
  );
}
