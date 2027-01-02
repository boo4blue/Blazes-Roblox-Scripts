// The controlled root's tip at work ("dirty water" overhaul phase C, user 2026-12-06): a warm pulsing glow around the
// tip and little dirt crumbs breaking off and falling while it grows, taps a source (connected), or for a moment
// after Sense / Absorb / Connect (pulse()). Fades in and out instead of popping. Two Points draws: an additive halo
// and normal-blended crumbs (a small CPU pool). Sizes in metres. Numbers: TipAuraLook (webTuning.ts).
import * as THREE from 'three';
import { TipAuraLook as A } from '../../config/webTuning';
import { SeededRandom } from '../random';

const f = (n: number) => n.toFixed(4);

/** Point sizes in metres: the focal length in pixels from the camera and canvas being drawn. */
function focalOnRender(points: THREE.Points, uniform: { value: number }): void {
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer, _scene, camera) => {
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
    uniform.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan((fov * Math.PI) / 360));
  };
}

export class TipAura {
  readonly group = new THREE.Group();
  /** 0..1 how strongly the aura shows now (tests). */
  strength = 0;
  private readonly halo: THREE.Points;
  private readonly crumbs: THREE.Points;
  private readonly haloU = { uTime: { value: 0 }, uFocal: { value: 1 }, uAlpha: { value: 0 } };
  private readonly crumbU = { uFocal: { value: 1 } };
  private readonly cPos: Float32Array;
  private readonly cVel: Float32Array;
  private readonly cAge: Float32Array;
  private readonly cLife: Float32Array;
  private readonly cAlpha: Float32Array;
  private readonly cSize: Float32Array;
  private readonly cShade: Float32Array;
  private readonly rng = new SeededRandom(0x7a17);
  private actionLeft = 0;
  private spawnDebt = 0;
  private lastTime = -1;

  constructor() {
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    this.halo = new THREE.Points(
      hg,
      new THREE.ShaderMaterial({
        uniforms: { ...this.haloU, uColor: { value: new THREE.Color(A.color) } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          uniform float uTime; uniform float uFocal; uniform float uAlpha;
          varying float vAlpha;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float pulse = 0.75 + 0.25 * sin(uTime * ${f(A.pulseHz * Math.PI * 2)});
            vAlpha = uAlpha * pulse * ${f(A.haloAlpha)};
            gl_PointSize = ${f(A.haloSize)} * (0.9 + 0.1 * pulse) * uFocal / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(1.0 - r, 0.0), 2.2) * vAlpha;
            if (a < 0.004) discard;
            gl_FragColor = vec4(uColor, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.halo.frustumCulled = false;
    focalOnRender(this.halo, this.haloU.uFocal);

    const n = A.crumbs;
    this.cPos = new Float32Array(n * 3);
    this.cVel = new Float32Array(n * 3);
    this.cAge = new Float32Array(n).fill(1);
    this.cLife = new Float32Array(n).fill(1);
    this.cAlpha = new Float32Array(n);
    this.cSize = new Float32Array(n);
    this.cShade = new Float32Array(n);
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(this.cPos, 3).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aAlpha', new THREE.BufferAttribute(this.cAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aSize', new THREE.BufferAttribute(this.cSize, 1).setUsage(THREE.DynamicDrawUsage));
    cg.setAttribute('aShade', new THREE.BufferAttribute(this.cShade, 1).setUsage(THREE.DynamicDrawUsage));
    this.crumbs = new THREE.Points(
      cg,
      new THREE.ShaderMaterial({
        uniforms: { ...this.crumbU, uDark: { value: new THREE.Color(A.crumbColor) }, uLight: { value: new THREE.Color(A.crumbLight) } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
          attribute float aAlpha; attribute float aSize; attribute float aShade;
          uniform float uFocal;
          varying float vAlpha; varying float vShade;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vAlpha = aAlpha; vShade = aShade;
            gl_PointSize = aSize * uFocal / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uDark; uniform vec3 uLight;
          varying float vAlpha; varying float vShade;
          void main() {
            vec2 c = gl_PointCoord - 0.5;
            float ang = atan(c.y, c.x);
            float edge = 0.4 + 0.05 * sin(ang * 3.0 + vShade * 9.0) + 0.03 * sin(ang * 5.0);
            if (length(c) > edge || vAlpha < 0.01) discard;
            vec3 col = mix(uDark, uLight, vShade) * (1.2 - (c.y + 0.5) * 0.5);
            gl_FragColor = vec4(col, vAlpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.crumbs.frustumCulled = false;
    focalOnRender(this.crumbs, this.crumbU.uFocal);
    this.group.add(this.crumbs, this.halo);
  }

  /** Sense / Absorb / Connect just happened at the controlled tip: show the aura for a moment. */
  pulse(): void {
    this.actionLeft = A.actionSeconds;
  }

  /** tip: the controlled root's tip (null: none); working: it is growing or tapping a source. Real time. */
  update(tip: THREE.Vector3 | null, working: boolean, realTime: number): void {
    const dt = this.lastTime < 0 ? 0 : Math.min(Math.max(realTime - this.lastTime, 0), 0.1);
    this.lastTime = realTime;
    this.actionLeft = Math.max(0, this.actionLeft - dt);
    const active = tip !== null && (working || this.actionLeft > 0);
    this.strength = active ? Math.min(1, this.strength + dt * A.fadeIn) : Math.max(0, this.strength - dt * A.fadeOut);
    if (tip) (this.halo.geometry.getAttribute('position') as THREE.BufferAttribute).setXYZ(0, tip.x, tip.y, tip.z).needsUpdate = true;
    this.haloU.uTime.value = realTime;
    this.haloU.uAlpha.value = tip ? this.strength : 0;
    this.halo.visible = tip !== null && this.strength > 0;

    // Crumbs: spawn while active, then fall and fade.
    if (active && tip) {
      this.spawnDebt += dt * A.crumbRate;
      while (this.spawnDebt >= 1) {
        this.spawnDebt -= 1;
        this.spawn(tip);
      }
    } else this.spawnDebt = 0;
    let live = 0;
    for (let i = 0; i < A.crumbs; i++) {
      if (this.cAge[i] >= this.cLife[i]) {
        this.cAlpha[i] = 0;
        continue;
      }
      live++;
      this.cAge[i] += dt;
      const k = i * 3;
      this.cVel[k + 1] -= A.crumbGravity * dt;
      const drag = Math.max(0, 1 - 2 * dt);
      this.cVel[k] *= drag;
      this.cVel[k + 2] *= drag;
      this.cPos[k] += this.cVel[k] * dt;
      this.cPos[k + 1] += this.cVel[k + 1] * dt;
      this.cPos[k + 2] += this.cVel[k + 2] * dt;
      const u = this.cAge[i] / this.cLife[i];
      this.cAlpha[i] = Math.min(1, u * 8) * (1 - Math.max(0, (u - 0.6) / 0.4));
    }
    this.crumbs.visible = live > 0;
    const g = this.crumbs.geometry;
    for (const name of ['position', 'aAlpha', 'aSize', 'aShade']) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Crumbs in the air (tests). */
  get liveCrumbs(): number {
    let n = 0;
    for (let i = 0; i < A.crumbs; i++) if (this.cAge[i] < this.cLife[i]) n++;
    return n;
  }

  private spawn(tip: THREE.Vector3): void {
    // A free slot, or (pool full) the crumb furthest through its life.
    let i = -1;
    let oldest = 0;
    for (let j = 0; j < A.crumbs; j++) {
      if (this.cAge[j] >= this.cLife[j]) {
        i = j;
        break;
      }
      if (this.cAge[j] / this.cLife[j] > this.cAge[oldest] / this.cLife[oldest]) oldest = j;
    }
    if (i < 0) i = oldest;
    const r = this.rng;
    const ang = r.next() * Math.PI * 2;
    const k = i * 3;
    const off = 0.03;
    this.cPos[k] = tip.x + Math.cos(ang) * off * r.next();
    this.cPos[k + 1] = tip.y + (r.next() - 0.5) * off;
    this.cPos[k + 2] = tip.z + Math.sin(ang) * off * r.next();
    const sp = A.crumbSpeed * r.range(0.4, 1);
    this.cVel[k] = Math.cos(ang) * sp;
    this.cVel[k + 1] = r.range(0, 0.6) * sp;
    this.cVel[k + 2] = Math.sin(ang) * sp;
    this.cAge[i] = 0;
    this.cLife[i] = r.range(A.crumbLife[0], A.crumbLife[1]);
    this.cSize[i] = r.range(A.crumbSize[0], A.crumbSize[1]);
    this.cShade[i] = r.next();
  }
}
