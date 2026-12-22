// Falling leaves, petals and spores per area (visual upgrade queue item 8). One GPU point cloud lives in a box
// that wraps around the camera: the fall, sway and tumble run in the vertex shader, so the CPU only blends each
// area's `Fall` numbers (worldTuning.json) by area weight once a frame and moves a few uniforms. Amount picks how
// much of the pool shows; outside every area (the clearing, plain forest) and below the soil nothing falls.
import * as THREE from 'three';
import { AreaFallLook, Render, type QualityLevel } from '../config/webTuning';
import type { Atmosphere } from '../render/atmosphere';
import { areaWeights, type Area } from './terrain/areas';
import { SeededRandom } from './random';
import { DISPLAY_COLOR_GLSL } from '../render/displayColor';

const SEED = 0x1eaf;

/** The blended look for one frame. */
export interface FallMix {
  amount: number; // 0..1 of the pool
  colorA: [number, number, number];
  colorB: [number, number, number];
  speed: number; // m/s down
  sway: number; // m
  size: number; // cm
  glow: number; // 0..1
  round: number; // 0..1
}

export const emptyFallMix = (): FallMix => ({ amount: 0, colorA: [1, 1, 1], colorB: [1, 1, 1], speed: 0, sway: 0, size: 1, glow: 0, round: 0 });

/** Blends the areas' Fall numbers by weight. Amount is weight-scaled (fades in at an area's edge); every other
 *  number is the weighted average of the areas you are in, so a leaf does not shrink as it fades. */
export function mixFall(areas: Area[], weights: number[], underground: number, out: FallMix): FallMix {
  const keep = Math.max(0, 1 - underground);
  let total = 0;
  out.amount = 0;
  out.colorA = [0, 0, 0];
  out.colorB = [0, 0, 0];
  out.speed = out.sway = out.size = out.glow = out.round = 0;
  for (let i = 0; i < areas.length; i++) {
    const w = weights[i];
    if (!(w > 0)) continue;
    const f = areas[i].t.Fall;
    total += w;
    out.amount += f.Amount * w;
    for (let c = 0; c < 3; c++) {
      out.colorA[c] += f.Colors[0][c] * w;
      out.colorB[c] += f.Colors[1][c] * w;
    }
    out.speed += f.Speed * w;
    out.sway += f.Sway * w;
    out.size += f.Size * w;
    out.glow += f.Glow * w;
    out.round += f.Round * w;
  }
  if (total <= 0) {
    Object.assign(out, emptyFallMix());
    return out;
  }
  const inv = 1 / total;
  for (let c = 0; c < 3; c++) {
    out.colorA[c] *= inv;
    out.colorB[c] *= inv;
  }
  out.speed *= inv;
  out.sway *= inv;
  out.size *= inv;
  out.glow *= inv;
  out.round *= inv;
  out.amount = Math.min(1, out.amount) * keep; // already weight-scaled: half way into an area = half as many
  return out;
}

export class AreaFall {
  readonly points: THREE.Points;
  private readonly weights: number[];
  private readonly mix = emptyFallMix();
  private readonly u: {
    uCam: { value: THREE.Vector3 };
    uFall: { value: number };
    uTime: { value: number };
    uShow: { value: number };
    uSway: { value: number };
    uSize: { value: number };
    uPx: { value: number };
    uColA: { value: THREE.Color };
    uColB: { value: THREE.Color };
    uGlow: { value: number };
    uRound: { value: number };
    uLight: { value: number };
  };
  private fall = 0;
  private time = 0;
  /** × the amount that shows (Graphics tab "Falling leaves"; 0 hides them). */
  amountScale = 1;

  constructor(
    scene: THREE.Scene,
    private atmosphere: Atmosphere,
    private areas: Area[],
    private quality: () => QualityLevel,
  ) {
    this.weights = new Array<number>(areas.length).fill(0);
    const L = AreaFallLook;
    const rng = new SeededRandom(SEED);
    const n = L.count;
    const seed = new Float32Array(n * 4); // box x, y, z (0..1), show order (0..1)
    const look = new Float32Array(n * 4); // colour mix, size jitter, sway phase, spin phase
    for (let i = 0; i < n; i++) {
      seed.set([rng.next(), rng.next(), rng.next(), (i + rng.next()) / n], i * 4);
      look.set([rng.next(), 1 + (rng.next() - 0.5) * L.sizeJitter, rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2)], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); // unused: placed in the shader
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    g.setAttribute('look', new THREE.BufferAttribute(look, 4));
    this.u = {
      uCam: { value: new THREE.Vector3() },
      uFall: { value: 0 },
      uTime: { value: 0 },
      uShow: { value: 0 },
      uSway: { value: 0 },
      uSize: { value: 1 },
      uPx: { value: 500 },
      uColA: { value: new THREE.Color() },
      uColB: { value: new THREE.Color() },
      uGlow: { value: 0 },
      uRound: { value: 0 },
      uLight: { value: 1 },
    };
    const f = (v: number) => v.toFixed(3);
    const material = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uStrength: { value: Render.emissiveStrength } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 seed;
        attribute vec4 look;
        uniform vec3 uCam;
        uniform float uFall, uTime, uShow, uSway, uSize, uPx;
        varying float vMix, vAngle, vSquash, vAlpha;
        void main() {
          vec3 box = vec3(${f(L.boxWidth)}, ${f(L.boxHeight)}, ${f(L.boxWidth)});
          vec3 p = seed.xyz * box;
          p.y -= uFall;
          vec3 local = mod(p - uCam, box) - box * 0.5; // wrapped around the camera
          float sw = uTime * ${f(L.swayRate)} * (0.8 + 0.4 * look.x) + look.z;
          local.x += sin(sw) * uSway;
          local.z += cos(sw * 0.7) * uSway * 0.6;
          vec3 edge = abs(local) / (box * 0.5);
          float e = max(max(edge.x, edge.z), edge.y);
          vAlpha = (seed.w < uShow ? 1.0 : 0.0) * (1.0 - smoothstep(1.0 - ${f(L.edgeFade)}, 1.0, e));
          vec4 mv = modelViewMatrix * vec4(uCam + local, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vAlpha > 0.0 ? min(${f(L.maxPointPx)}, uPx * uSize * 0.01 * look.y / max(-mv.z, 0.1)) : 0.0;
          float spin = uTime * ${f(L.spinRate)} * (0.4 + 1.2 * fract(look.w * 7.31)) + look.w;
          vAngle = spin * 0.6;
          vSquash = 0.35 + 0.65 * abs(cos(spin));
          vMix = look.x;
        }`,
      fragmentShader: DISPLAY_COLOR_GLSL + /* glsl */ `
        uniform vec3 uColA, uColB;
        uniform float uGlow, uRound, uLight, uStrength;
        varying float vMix, vAngle, vSquash, vAlpha;
        void main() {
          if (vAlpha <= 0.0) discard;
          vec2 d = (gl_PointCoord - 0.5) * 2.0;
          float c = cos(vAngle), s = sin(vAngle);
          d = vec2(c * d.x - s * d.y, s * d.x + c * d.y);
          float w = mix(${f(L.leafWidth)} * vSquash, 1.0, uRound);
          float r = length(vec2(d.x, d.y / max(w, 0.05)));
          if (r > 1.0) discard;
          float a = mix(smoothstep(1.0, 0.75, r), smoothstep(1.0, 0.0, r), uRound) * vAlpha;
          vec3 col = mix(uColA, uColB, vMix);
          float lit = mix(uLight, uStrength, uGlow);
          gl_FragColor = vec4(teDisplayToScene(col * lit), a * mix(0.9, 0.75, uGlow));
        }`,
    });
    this.points = new THREE.Points(g, material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
  }

  /** The blended look applied last frame, for tests. */
  get last(): Readonly<FallMix> {
    return this.mix;
  }

  /** underground: 0 above the soil .. 1 fully below it. viewHeightPx: the drawing buffer's height. */
  apply(camera: THREE.Camera, underground: number, dt: number, viewHeightPx: number): void {
    areaWeights(this.areas, camera.position.x, camera.position.z, this.weights);
    const m = mixFall(this.areas, this.weights, underground, this.mix);
    const show = Math.min(1, m.amount * AreaFallLook.qualityShare[this.quality()] * this.amountScale);
    this.points.visible = show > 0.001;
    if (!this.points.visible) return;
    this.fall += m.speed * dt;
    this.time += dt;
    const box = AreaFallLook.boxHeight;
    this.fall = ((this.fall % box) + box) % box; // keeps float precision; the wrap makes it seamless
    const u = this.u;
    u.uCam.value.copy(camera.position);
    u.uFall.value = this.fall;
    u.uTime.value = this.time;
    u.uShow.value = show;
    u.uSway.value = m.sway;
    u.uSize.value = m.size * AreaFallLook.sizeScale;
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 60;
    u.uPx.value = viewHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    u.uColA.value.setRGB(m.colorA[0], m.colorA[1], m.colorA[2]);
    u.uColB.value.setRGB(m.colorB[0], m.colorB[1], m.colorB[2]);
    u.uGlow.value = m.glow;
    u.uRound.value = m.round;
    const h = this.atmosphere.hemi;
    const sun = this.atmosphere.sun;
    const light = ((h.color.r + h.color.g + h.color.b) / 3) * h.intensity + ((sun.color.r + sun.color.g + sun.color.b) / 3) * sun.intensity * 0.35;
    u.uLight.value = Math.min(1.3, Math.max(AreaFallLook.litFloor, light));
  }
}
