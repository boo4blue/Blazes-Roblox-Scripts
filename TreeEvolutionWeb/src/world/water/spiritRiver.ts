// The spirit river (the novel's underground spirit river, original name): a glowing ribbon laid on the
// Glowdeep Stream. It starts Back m inside the cave mouth, so the light seems to pour out of the cave,
// and bands of light flow down it. Additive, faded by the scene fog, brighter when the fog colour is
// dark (dusk and night), fading out over its last FadeEnd m. Numbers in worldTuning.json
// (Landmarks.Glowdeep.River); the path comes from water/waterBodies.ts (planStream).
import * as THREE from 'three';
import type { LandmarksTuning } from '../../data/worldTypes';
import { sharedUniforms } from '../../render/materials';
import type { Stream } from './waterBodies';
import { DISPLAY_COLOR_GLSL } from '../../render/displayColor';

type RiverTuning = LandmarksTuning['Glowdeep']['River'];

export interface SpiritRiver {
  mesh: THREE.Mesh;
  /** Path [x, ground y, z] from inside the cave down, and its length (m). */
  path: [number, number, number][];
  length: number;
}

/** The river's path: the stream's points with Back m added before the first one (back into the cave), a point every Step m. */
export function spiritRiverPath(stream: Stream, r: RiverTuning, ground: (x: number, z: number) => number): [number, number, number][] {
  const p = stream.points;
  if (p.length < 2) return p.slice();
  let dx = p[0][0] - p[1][0];
  let dz = p[0][2] - p[1][2];
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const back: [number, number, number][] = [];
  for (let d = r.Back; d > 1e-6; d -= r.Step) {
    const x = p[0][0] + dx * d;
    const z = p[0][2] + dz * d;
    back.push([x, ground(x, z), z]);
  }
  return resample([...back, ...p], r.Step, ground);
}

/** Points every `step` m along the path (y from the ground), so the strip follows bumps between the stream's steps. */
function resample(p: [number, number, number][], step: number, ground: (x: number, z: number) => number): [number, number, number][] {
  const out: [number, number, number][] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    const [ax, , az] = p[i - 1];
    const [bx, by, bz] = p[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step - 1e-9));
    for (let k = 1; k < n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = az + ((bz - az) * k) / n;
      out.push([x, ground(x, z), z]);
    }
    out.push([bx, by, bz]);
  }
  return out;
}

export function createSpiritRiver(stream: Stream, r: RiverTuning, ground: (x: number, z: number) => number): SpiritRiver {
  const path = spiritRiverPath(stream, r, ground);
  const pos: number[] = [];
  const along: number[] = [];
  const across: number[] = [];
  const idx: number[] = [];
  const half = r.Width / 2;
  let dist = 0;
  for (let i = 0; i < path.length; i++) {
    if (i > 0) dist += Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]);
    const a = path[Math.max(i - 1, 0)];
    const b = path[Math.min(i + 1, path.length - 1)];
    let dx = b[0] - a[0];
    let dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const sx = -dz * half;
    const sz = dx * half;
    const y = path[i][1] + r.Lift;
    pos.push(path[i][0] + sx, y, path[i][2] + sz, path[i][0] - sx, y, path[i][2] - sz);
    along.push(dist, dist);
    across.push(1, -1);
    if (i > 0) {
      const k = (i - 1) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); // wound to face up
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  geo.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uColor: { value: new THREE.Color(...r.Color) },
        uGlow: { value: r.Glow },
        uFlow: { value: r.Flow },
        uBand: { value: r.BandLength },
        uLength: { value: dist },
        uFadeEnd: { value: r.FadeEnd },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float along;
      attribute float across;
      varying float vAlong;
      varying float vAcross;
      #include <fog_pars_vertex>
      void main() {
        vAlong = along;
        vAcross = across;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uGlow;
      uniform float uFlow;
      uniform float uBand;
      uniform float uLength;
      uniform float uFadeEnd;
      varying float vAlong;
      varying float vAcross;
      #include <fog_pars_fragment>
      void main() {
        float t = vAlong - uTime * uFlow;
        float wobble = sin(vAcross * 2.3 + vAlong * 0.21) * 1.3;
        float band = 0.5 + 0.5 * sin(t * 6.2832 / uBand + wobble);
        float ripple = 0.5 + 0.5 * sin(t * 6.2832 / (uBand * 0.37) + 1.7 - wobble);
        float core = 1.0 - vAcross * vAcross;
        float lvl = uGlow * core * (0.35 + 0.45 * band * band + 0.2 * ripple);
        lvl *= 1.0 - smoothstep(uLength - uFadeEnd, uLength, vAlong);
        float night = mix(1.6, 0.8, clamp(dot(fogColor, vec3(0.333)) * 2.0, 0.0, 1.0));
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogF = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          lvl *= 1.0 - fogF;
        #endif
        gl_FragColor = vec4(teDisplayToScene(uColor * lvl * night), 1.0);
      }`,
  });
  material.uniforms.uTime = sharedUniforms.uTime;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'spirit-river';
  mesh.renderOrder = 2;
  return { mesh, path, length: dist };
}
