// Evolution glow (visual queue item 11): energy rising through the tree when it transforms or evolves. A ring of
// light climbs from the roots to the crown with a spiral of sparks trailing below it, then bursts outward at the
// top and fades. One additive Points draw, parented to the sapling's group (trunk base = local origin); positions
// are worked out on the CPU each frame while it plays (under 70 points). Numbers: EvolutionGlowLook. Real time.
import * as THREE from 'three';
import { EvolutionGlowLook } from '../../config/webTuning';

export type GlowLook = typeof EvolutionGlowLook;

export interface GlowState {
  /** 0..1 height of the climbing front, as a fraction of the tree. */
  front: number;
  /** 0..1 how far the crown burst has gone (0 while climbing). */
  burst: number;
  /** 0..1 overall brightness. */
  alpha: number;
  done: boolean;
}

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** The glow `elapsed` real seconds after it started. */
export function glowState(elapsed: number, t: GlowLook = EvolutionGlowLook): GlowState {
  const total = t.riseSeconds + t.burstSeconds;
  if (elapsed >= total || elapsed < 0) return { front: 1, burst: 1, alpha: 0, done: true };
  const rise = elapsed / t.riseSeconds;
  const front = smooth(rise);
  const burst = elapsed > t.riseSeconds ? (elapsed - t.riseSeconds) / t.burstSeconds : 0;
  const fadeIn = Math.min(1, elapsed / (t.riseSeconds * 0.1));
  return { front, burst, alpha: fadeIn * (1 - smooth(burst)), done: false };
}

/** Ring radius (m) at height fraction `y` of a tree `heightM` tall. */
export function glowRadius(y: number, heightM: number, t: GlowLook = EvolutionGlowLook): number {
  return heightM * (t.ringRadius[0] + t.ringRadius[1] * Math.sin(Math.PI * Math.min(1, Math.max(0, y))));
}

/** Point size (m) for a tree `heightM` tall from a [per metre of height, max] pair. */
export function glowSize(pair: readonly number[], heightM: number, t: GlowLook = EvolutionGlowLook): number {
  return Math.max(t.minSize, Math.min(pair[1], pair[0] * heightM));
}

export class EvolutionGlow {
  readonly points: THREE.Points;
  private readonly t: GlowLook;
  private readonly n: number;
  private readonly pos: THREE.BufferAttribute;
  private readonly alpha: THREE.BufferAttribute;
  private readonly size: THREE.BufferAttribute;
  private readonly uniforms = { uFocal: { value: 1 }, uColor: { value: new THREE.Color() } };
  private readonly color: THREE.Color;
  private readonly burstColor: THREE.Color;
  private elapsed = -1;
  private heightM = 1;

  constructor(t: GlowLook = EvolutionGlowLook) {
    this.t = t;
    this.color = new THREE.Color(t.color);
    this.burstColor = new THREE.Color(t.burstColor);
    this.n = t.ringPoints + t.motes;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(this.n * 3), 3);
    this.alpha = new THREE.BufferAttribute(new Float32Array(this.n), 1);
    this.size = new THREE.BufferAttribute(new Float32Array(this.n), 1);
    g.setAttribute('position', this.pos);
    g.setAttribute('aAlpha', this.alpha);
    g.setAttribute('aSize', this.size);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aAlpha; attribute float aSize;
          uniform float uFocal;
          varying float vAlpha;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vAlpha = aAlpha;
            gl_PointSize = aSize * uFocal / max(-mv.z, 0.05);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = pow(max(1.0 - r, 0.0), 1.6) * vAlpha;
            if (a < 0.005) discard;
            gl_FragColor = vec4(uColor * (1.0 + step(r, 0.3) * 0.6), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.renderOrder = 10;
    const buf = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, _scene, camera) => {
      const fov = (camera as THREE.PerspectiveCamera).fov ?? 50;
      this.uniforms.uFocal.value = renderer.getDrawingBufferSize(buf).y / (2 * Math.tan((fov * Math.PI) / 360));
    };
  }

  get playing(): boolean {
    return this.elapsed >= 0;
  }

  /** Starts (or restarts) the glow on a tree `heightM` tall. */
  play(heightM: number): void {
    this.heightM = Math.max(0.1, heightM);
    this.elapsed = 0;
    this.points.visible = true;
    this.write(glowState(0, this.t));
  }

  /** Real time. */
  update(realDt: number): void {
    if (this.elapsed < 0) return;
    this.elapsed += realDt;
    const s = glowState(this.elapsed, this.t);
    if (s.done) {
      this.elapsed = -1;
      this.points.visible = false;
      return;
    }
    this.write(s);
  }

  private write(s: GlowState): void {
    const t = this.t;
    const h = this.heightM;
    const spin = this.elapsed * t.spinHz * Math.PI * 2;
    const ringSize = glowSize(t.ringSize, h, t);
    const moteSize = glowSize(t.moteSize, h, t);
    const ringR = s.burst > 0 ? glowRadius(1, h, t) + (t.burstRadius * h - glowRadius(1, h, t)) * smooth(s.burst) : glowRadius(s.front, h, t);
    const ringY = s.front * h;
    for (let i = 0; i < t.ringPoints; i++) {
      const a = (i / t.ringPoints) * Math.PI * 2 + spin;
      this.pos.setXYZ(i, Math.cos(a) * ringR, ringY, Math.sin(a) * ringR);
      this.alpha.setX(i, t.ringAlpha * s.alpha);
      this.size.setX(i, ringSize);
    }
    const rise = this.elapsed / t.riseSeconds;
    for (let k = 0; k < t.motes; k++) {
      const i = t.ringPoints + k;
      const lag = ((k + 0.5) / t.motes) * t.trail;
      const y = smooth(rise - lag);
      const a = y * t.spiralTurns * Math.PI * 2 + (k * 2.399963) /* golden angle spreads them */;
      const r = glowRadius(y, h, t) * (t.moteRadius[0] + t.moteRadius[1] * ((k * 7) % 5) / 4);
      this.pos.setXYZ(i, Math.cos(a) * r, y * h, Math.sin(a) * r);
      const started = rise - lag > 0 ? 1 : 0;
      this.alpha.setX(i, t.moteAlpha * s.alpha * started * (1 - lag / (t.trail * t.trailFade)));
      this.size.setX(i, moteSize);
    }
    this.pos.needsUpdate = true;
    this.alpha.needsUpdate = true;
    this.size.needsUpdate = true;
    this.uniforms.uColor.value.copy(this.color).lerp(this.burstColor, Math.max(s.front * 0.5, s.burst > 0 ? 0.5 + 0.5 * s.burst : 0));
  }
}
