// Water pockets and aquifers underground ("dirty water" overhaul phase B, user 2026-12-06): instead of a flat
// see-through blue blob, a translucent aqua body that is deeper in the middle and bright at the rim (Fresnel: the
// surface seen edge-on), with slow ripples moving the surface and soft caustic light pulsing through it. Self-lit
// (WaterPocketLook.glow sets how bright) so it reads in the dark soil. Fogged like
// everything else. One material per colour, shared by every pocket (`waterTime` drives them all). Numbers: WaterPocketLook (webTuning.ts).
import * as THREE from 'three';
import { WaterPocketLook as W } from '../../config/webTuning';

const f = (n: number) => n.toFixed(4);

/** Shared clock for every water material (UndergroundObjects.update sets it). */
export const waterTime = { value: 0 };

export function waterPocketMaterial(gold = false): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: new THREE.Color(gold ? W.goldColor : W.color) },
        uDeep: { value: new THREE.Color(gold ? W.goldColor : W.deepColor).multiplyScalar(gold ? 0.45 : 1) },
        uRim: { value: new THREE.Color(gold ? W.goldRim : W.rimColor) },
      },
    ]),
    transparent: true,
    depthWrite: false,
    fog: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocal;
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position;
        // Pockets are lumps around their centre: the direction from it is a smooth normal shared by the
        // per-face vertices (the face normals would tear the surface apart when it ripples).
        vec3 n = normalize(position);
        float w = sin(dot(p, vec3(${f(W.rippleScale)}, ${f(W.rippleScale * 0.7)}, ${f(W.rippleScale * 1.3)})) + uTime * ${f(W.rippleHz * Math.PI * 2)});
        p += n * w * ${f(W.rippleM)};
        vLocal = p;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        vNormalV = normalize(normalMatrix * n);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform vec3 uDeep; uniform vec3 uRim; uniform float uTime;
      varying vec3 vNormalV;
      varying vec3 vViewDir;
      varying vec3 vLocal;
      #include <fog_pars_fragment>
      void main() {
        float facing = abs(dot(normalize(vNormalV), normalize(vViewDir)));
        float rim = pow(1.0 - facing, ${f(W.rimPower)});
        vec3 col = mix(uColor, uDeep, facing * 0.6);
        // Caustics: two drifting wave grids multiplied give moving bright threads.
        vec3 q = vLocal * ${f(W.causticScale)};
        float t = uTime * ${f(W.causticSpeed)};
        float c = abs(sin(q.x + t) * sin(q.z * 1.2 - t * 0.8) + sin(q.y * 1.4 + q.x * 0.5 + t * 1.3) * 0.5);
        c = pow(1.0 - min(c, 1.0), 6.0);
        float pulse = 0.75 + 0.25 * sin(uTime * 1.3);
        col += uRim * c * ${f(W.causticStrength)} * pulse;
        col = col * ${f(W.glow)} + uRim * rim * ${f(W.rimStrength)};
        gl_FragColor = vec4(col, clamp(${f(W.opacity)} + rim * 0.35, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.uniforms.uTime = waterTime; // after the merge (which clones uniforms), so every pocket shares the clock
  return m;
}
