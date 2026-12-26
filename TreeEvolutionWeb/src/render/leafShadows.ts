// Cut-out leaf shadows (Graphics tab "Leaf shadows"): every mesh drawn with the leaf picture (materials.ts
// withLeafPicture marks its material) casts its shadow through a depth material that alpha-tests the same picture
// (with the same leaf blur), so leaf cards throw leaf-shaped shadows instead of squares. Bark (leaf attribute 0)
// stays solid. Off: three's plain depth material (square card shadows, a little faster). sync() is cheap and is
// called every few frames so trees built later (areas, a regrown tree) pick it up too.
import * as THREE from 'three';
import { FoliageLook } from '../config/webTuning';

let depth: THREE.MeshDepthMaterial | null = null;

function cutOutDepth(texture: THREE.Texture, bias: { value: number }): THREE.MeshDepthMaterial {
  if (depth) return depth;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: texture, alphaTest: FoliageLook.cardAlphaTest });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.teLeafBias = bias;
    shader.vertexShader = 'attribute float leaf;\nvarying float vTeLeaf;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vTeLeaf = leaf;');
    const map = '#include <map_fragment>';
    const test = '#include <alphatest_fragment>';
    if (!shader.fragmentShader.includes(map) || !shader.fragmentShader.includes(test)) throw new Error('leaf shadows: depth shader changed');
    const sample = THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, teLeafBias )');
    shader.fragmentShader =
      'uniform float teLeafBias;\nvarying float vTeLeaf;\n' +
      shader.fragmentShader.replace(map, `if (vTeLeaf > 0.5) {\n${sample}\n}`).replace(test, `if (vTeLeaf > 0.5) {\n${test}\n}`);
  };
  m.customProgramCacheKey = () => 'te-leaf-shadow';
  depth = m;
  return m;
}

/** Gives (on) or takes back (off) the cut-out shadow on every leaf-picture mesh under `root`. */
export function syncLeafShadows(root: THREE.Object3D, on: boolean, texture: THREE.Texture, bias: { value: number }): void {
  const m = on ? cutOutDepth(texture, bias) : null;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    if (Array.isArray(mat) || !mat?.userData?.leafPicture || !mesh.geometry.getAttribute('leaf')) return;
    if (on) mesh.customDepthMaterial = m!;
    else if (mesh.customDepthMaterial === depth) mesh.customDepthMaterial = undefined;
  });
}
