// The tunnel a root has pushed through the soil ("dirty water" overhaul phase C, user 2026-12-06): a dark dirt rim
// around every root, drawn as the far wall of a slightly bigger copy of the root's own tube (the geometry is shared with
// LimbMesh, so it follows growth and the searching wiggle for free). The width follows the root's radius (the
// `aRadius` attribute LimbMesh writes), so thin tips get a thin rim. Fogged like the rest of the soil. GrowthScene
// shows the trails only while the camera is underground. Numbers: TunnelTrailLook (webTuning.ts).
import * as THREE from 'three';
import { TunnelTrailLook as T } from '../../config/webTuning';

const f = (n: number) => n.toFixed(4);

/** One material shared by every root's trail. */
export function tunnelTrailMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(T.color) } }]),
    // LimbMesh's triangles wind with their front faces pointing INTO the tube (its normals point out), so the far
    // wall of this bigger copy is its front side: FrontSide here draws only the rim behind / around the root.
    side: THREE.FrontSide,
    fog: true,
    vertexShader: /* glsl */ `
      attribute float aRadius;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position + normal * (aRadius * ${f(T.radiusScale)} + ${f(T.minWidth)});
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/** The trail mesh for one root's tube geometry. */
export function tunnelTrailMesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.frustumCulled = false; // the tube's bounds change every frame while growing
  m.renderOrder = -0.5; // before the roots, so the root covers the inner part
  return m;
}
