// Better water (visual upgrade 7): rippling, reflective surfaces with shoreline foam, as a patch on a lit three.js
// material (Phong or Standard). Used by the open world's lake and stream (world/water/waterView.ts) and the core's
// 'water' material (render/materials.ts: the clearing's ponds).
// - Ripples: a few moving sine waves in world space tilt the surface normal; the sun's specular is capped and kept
//   mostly where a drifting noise peaks, so it twinkles as points of light instead of saturating whole patches. Their pattern drifts with the vertex attribute `waterFlow` (m/s in x/z; the stream flows downstream).
// - Reflection: Schlick fresnel mixes in the sky's horizon -> top colour along the reflected ray (followed every frame
//   from the sky dome, so dusk and night reflect too), and makes the water more opaque at a grazing angle.
// - Foam: the vertex attribute `waterEdge` (0 open water .. 1 the shore), or for a pond its `waterDisc` (centre and
//   radius, measured per pixel), becomes a foam band broken into drifting patches by noise.
// QUIRK (on purpose): every water mesh MUST carry all three attributes (ensureWaterAttributes fills the unused ones
// with 0): WebGL does not read a missing attribute as 0 but as whatever constant was last left at that location by
// another material, which drew foam blotches over the clearing's ponds.
// - Far away the ripples flatten (each wave over WaveFadeNear..Far × its length), so distant water does not
//   shimmer into stripes and reads as a calm mirror of the sky.
// Numbers: WaterLook (config/webTuning.ts).
import * as THREE from 'three';
import { WaterLook as L } from '../config/webTuning';

const f = (n: number) => n.toFixed(4);

/** The sky colours the water reflects (copied from the sky dome each frame: followSkyForWater). */
export const waterUniforms = {
  uWaterHorizon: { value: new THREE.Color(0.75, 0.82, 0.88) },
  uWaterTop: { value: new THREE.Color(0.45, 0.62, 0.8) },
};

export function followSkyForWater(horizon: THREE.Color, top: THREE.Color): void {
  waterUniforms.uWaterHorizon.value.copy(horizon);
  waterUniforms.uWaterTop.value.copy(top);
}

/** Sum of the ripple waves' slopes (d height / d x, d height / d z) at a point: the same sum the shader runs
 *  (tests, and anything on the CPU that wants the surface's tilt). */
export function waveGradient(x: number, z: number, time: number, flowX = 0, flowZ = 0): [number, number] {
  const px = x - flowX * time;
  const pz = z - flowZ * time;
  let gx = 0;
  let gz = 0;
  for (const [len, amp, deg, speed] of L.waves) {
    const k = (Math.PI * 2) / len;
    const dx = Math.cos((deg * Math.PI) / 180);
    const dz = Math.sin((deg * Math.PI) / 180);
    const c = amp * k * Math.cos(k * (dx * px + dz * pz) - k * speed * time);
    gx += c * dx;
    gz += c * dz;
  }
  return [gx, gz];
}

function wavesGlsl(): string {
  return L.waves
    .map(([len, amp, deg, speed]) => {
      const k = (Math.PI * 2) / len;
      const dx = Math.cos((deg * Math.PI) / 180);
      const dz = Math.sin((deg * Math.PI) / 180);
      const fade = `(1.0 - smoothstep(${f(len * L.waveFadeNear)}, ${f(len * L.waveFadeFar)}, wDist))`;
      return `{ vec2 d = vec2(${f(dx)}, ${f(dz)}); float ph = ${f(k)} * dot(d, wP) - ${f(k * speed)} * uWaterTime; wGrad += ${f(amp * k)} * cos(ph) * d * ${fade}; }`;
    })
    .join('\n');
}

const FRAG_HEAD = /* glsl */ `
uniform float uWaterTime;
uniform vec3 uWaterHorizon;
uniform vec3 uWaterTop;
varying vec3 vWaterWorld;
varying float vWaterEdge;
varying vec2 vWaterFlow;
varying vec3 vWaterDisc;
float waterHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float waterNoise(vec2 p) {
  vec2 i = floor(p); vec2 u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(waterHash(i), waterHash(i + vec2(1.0, 0.0)), u.x), mix(waterHash(i + vec2(0.0, 1.0)), waterHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Adds any of `waterEdge`, `waterFlow`, `waterDisc` a water geometry lacks, as zeros (still water, no foam). */
export function ensureWaterAttributes(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position')?.count ?? 0;
  if (!g.getAttribute('waterEdge')) g.setAttribute('waterEdge', new THREE.BufferAttribute(new Float32Array(n), 1));
  if (!g.getAttribute('waterFlow')) g.setAttribute('waterFlow', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.getAttribute('waterDisc')) g.setAttribute('waterDisc', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

/** Patch a lit material's shader (call from onBeforeCompile). `time`: the world-time uniform (seconds). */
export function applyWaterLook(shader: THREE.WebGLProgramParametersWithUniforms, time: { value: number }): void {
  shader.uniforms.uWaterTime = time;
  shader.uniforms.uWaterHorizon = waterUniforms.uWaterHorizon;
  shader.uniforms.uWaterTop = waterUniforms.uWaterTop;
  shader.vertexShader =
    `attribute float waterEdge;\nattribute vec2 waterFlow;\nattribute vec3 waterDisc;\nvarying vec3 vWaterWorld;\nvarying float vWaterEdge;\nvarying vec2 vWaterFlow;\nvarying vec3 vWaterDisc;\n` +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vWaterEdge = waterEdge;
      vWaterFlow = waterFlow;
      vWaterDisc = vec3(position.x - waterDisc.x, position.z - waterDisc.y, waterDisc.z);`,
    );
  const foam = new THREE.Color(L.foamColor);
  shader.fragmentShader = FRAG_HEAD + shader.fragmentShader
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      vec2 wP = vWaterWorld.xz - vWaterFlow * uWaterTime;
      float wDist = length(cameraPosition - vWaterWorld);
      vec2 wGrad = vec2(0.0);
      ${wavesGlsl()}
      vec3 wN = normalize(vec3(-wGrad.x * ${f(L.normalStrength)}, 1.0, -wGrad.y * ${f(L.normalStrength)}));
      normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`,
    )
    .replace(
      '#include <aomap_fragment>',
      `{
        vec2 gP = vWaterWorld.xz * ${f(L.glintScale)} + vec2(0.7, 1.0) * ${f(L.glintSpeed * L.glintScale)} * uWaterTime;
        float gS = smoothstep(${f(L.glintThreshold[0])}, ${f(L.glintThreshold[1])}, waterNoise(gP) * 0.65 + waterNoise(gP * 2.7 + 3.3) * 0.35);
        reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${f(L.glintMax)})) * (${f(L.glintBase)} + ${f(1 - L.glintBase)} * gS);
      }
      #include <aomap_fragment>`,
    )
    .replace(
      '#include <opaque_fragment>',
      `{
        vec3 wV = normalize(cameraPosition - vWaterWorld);
        float wCos = clamp(dot(wN, wV), 0.0, 1.0);
        float wF = ${f(L.fresnelF0)} + ${f(1 - L.fresnelF0)} * pow(1.0 - wCos, 5.0);
        vec3 wR = reflect(-wV, wN);
        vec3 wSky = mix(uWaterHorizon, uWaterTop, clamp(wR.y, 0.0, 1.0)) * ${f(L.skyBrightness)};
        outgoingLight = mix(outgoingLight, wSky, wF * ${f(L.reflect)});
        diffuseColor.a = min(1.0, diffuseColor.a + wF * ${f(L.edgeAlpha)});
        vec2 fP = (vWaterWorld.xz + vec2(1.0, 0.6) * ${f(L.foamSpeed)} * uWaterTime - vWaterFlow * uWaterTime) * ${f(L.foamScale)};
        float fN = waterNoise(fP) * 0.6 + waterNoise(fP * 2.3 + 7.1) * 0.4;
        float wE = vWaterEdge;
        if (vWaterDisc.z > 0.0) wE = max(wE, clamp((length(vWaterDisc.xy) / vWaterDisc.z - ${f(L.pondFoamInner)}) / ${f(1 - L.pondFoamInner)}, 0.0, 1.0));
        float wFoam = smoothstep(${f(L.foamStart)}, ${f(L.foamFull)}, wE + (fN - 0.5) * ${f(L.foamBreakup)}) * step(0.001, wE);
        float wLit = clamp(dot(wSky, vec3(0.3333)) * 1.3, ${f(L.foamLightFloor)}, 1.0);
        outgoingLight = mix(outgoingLight, vec3(${f(foam.r)}, ${f(foam.g)}, ${f(foam.b)}) * wLit, wFoam);
        diffuseColor.a = mix(diffuseColor.a, max(diffuseColor.a, ${f(L.foamAlpha)}), wFoam);
      }
      #include <opaque_fragment>`,
    );
}

/** The core's water meshes (flat ponds: a centre point fanned out to an uneven rim) carry no shore. Their triangles
 *  are too big for a foam band read from the vertices, so each vertex gets `waterDisc` = (centre x, centre z, radius)
 *  in the mesh's own space: the centre of its x/z bounds; a rim vertex (farther than half the farthest one) its own
 *  distance, any other vertex the rim's mean. The shader divides every pixel's distance from the centre by the
 *  interpolated radius, so the rim reads 1 all the way round and the middle 0 (then WaterLook.pondFoamInner). */
export function markPondEdges(g: THREE.BufferGeometry): void {
  markDisc(g);
  ensureWaterAttributes(g);
}

function markDisc(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position');
  if (!pos || pos.count === 0) return;
  // The middle of its x/z bounds (a vertex average leans toward a duplicated seam or a dense side).
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minX = Math.min(minX, pos.getX(i));
    maxX = Math.max(maxX, pos.getX(i));
    minZ = Math.min(minZ, pos.getZ(i));
    maxZ = Math.max(maxZ, pos.getZ(i));
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const d = new Float32Array(pos.count);
  let max = 0;
  for (let i = 0; i < pos.count; i++) {
    d[i] = Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz);
    max = Math.max(max, d[i]);
  }
  if (max <= 0) return;
  let rimSum = 0;
  let rimN = 0;
  for (let i = 0; i < pos.count; i++)
    if (d[i] > max / 2) {
      rimSum += d[i];
      rimN++;
    }
  const mean = rimSum / rimN;
  const disc = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) disc.set([cx, cz, d[i] > max / 2 ? d[i] : mean], i * 3);
  g.setAttribute('waterDisc', new THREE.BufferAttribute(disc, 3));
}
