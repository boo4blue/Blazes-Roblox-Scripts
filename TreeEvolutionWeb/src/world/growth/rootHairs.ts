// Root hairs ("dirty water" overhaul phase C, user 2026-12-06: "every growing tip"): fine, faintly glowing hairs on
// the stretch just behind each growing root tip, like the absorbing zone of a real root. Hairs sit at fixed places
// along the root (every `spacing` m from its base, each with its own seeded angle and length), so as the tip moves
// on new hairs appear behind it and the oldest disappear past `zone` - they do not slide along with the tip. They
// are short near the tip and longer further back, sway a little, and fade out at the far end of the zone. One
// LineSegments draw for all roots, rebuilt only when a growing root changes. Numbers: RootHairLook (webTuning.ts).
import * as THREE from 'three';
import { RootHairLook as H } from '../../config/webTuning';
import type { Limb } from '../../game/growth/limb';
import { SeededRandom } from '../random';

const f = (n: number) => n.toFixed(4);

export interface HairSpot {
  base: THREE.Vector3; // on the root's surface
  dir: THREE.Vector3; // unit, outwards
  len: number; // m
  fade: number; // 0..1, fades out at the far end of the zone
  phase: number;
}

/** Roots that get hairs: still growing (not split / sealed, not withered). */
export function hairRoots(limbs: readonly Limb[]): Limb[] {
  return limbs.filter((l) => l.kind === 'root' && !l.sealed && !l.withered).slice(0, H.maxTips);
}

/**
 * Hairs along a path (points base → tip). radiusAt(frac 0..1) gives the root's radius there; id seeds the
 * hairs so the same root always gets the same ones.
 */
export function hairSpots(points: readonly THREE.Vector3[], radiusAt: (frac: number) => number, id: number): HairSpot[] {
  const out: HairSpot[] = [];
  const n = points.length;
  if (n < 2) return out;
  const arc = new Float32Array(n);
  for (let i = 1; i < n; i++) arc[i] = arc[i - 1] + points[i].distanceTo(points[i - 1]);
  const L = arc[n - 1];
  const end = L - H.tipGap;
  const start = Math.max(0, L - H.zone);
  if (end <= start) return out;
  const t = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let seg = 1;
  for (let k = Math.ceil(start / H.spacing); k * H.spacing <= end; k++) {
    const rng = new SeededRandom(id * 7919 + k * 131 + 17);
    // Jittered along the root so they do not line up like comb teeth (still fixed: seeded by the slot).
    const s = Math.min(Math.max((k + rng.range(-0.45, 0.45)) * H.spacing, start), end);
    if (s < arc[seg - 1]) seg = 1;
    while (seg < n - 1 && arc[seg] < s) seg++;
    const span = Math.max(arc[seg] - arc[seg - 1], 1e-6);
    const u = Math.min(Math.max((s - arc[seg - 1]) / span, 0), 1);
    const p = points[seg - 1].clone().lerp(points[seg], u);
    t.subVectors(points[seg], points[seg - 1]).normalize();
    // A frame around the tangent, then a seeded angle around it.
    a.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0).cross(t).normalize();
    b.crossVectors(t, a);
    const ang = rng.next() * Math.PI * 2;
    const dir = a.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b, Math.sin(ang)).addScaledVector(t, rng.range(-0.45, 0.1)).normalize();
    const fromTip = L - s;
    const along = Math.min(Math.max((fromTip - H.tipGap) / (H.zone - H.tipGap), 0), 1);
    const len = (H.length[0] + (H.length[1] - H.length[0]) * Math.pow(along, 0.7)) * rng.range(0.5, 1.4);
    const fade = Math.min(1, (H.zone - fromTip) / (H.zone * 0.25));
    const r = radiusAt(L > 0 ? s / L : 0);
    out.push({ base: p.addScaledVector(dir, r * 0.9), dir, len, fade: Math.max(fade, 0), phase: rng.next() * Math.PI * 2 });
  }
  return out;
}

export class RootHairs {
  readonly lines: THREE.LineSegments;
  private readonly pos: Float32Array;
  private readonly end: Float32Array; // 0 at the root, 1 at the hair's end
  private readonly phase: Float32Array;
  private readonly fade: Float32Array;
  private readonly max: number;
  private key = '';
  private shown = 0;
  private readonly uniforms;

  constructor() {
    this.max = H.maxTips * (Math.ceil(H.zone / H.spacing) + 1);
    const verts = this.max * 2;
    this.pos = new Float32Array(verts * 3);
    this.end = new Float32Array(verts);
    this.phase = new Float32Array(verts);
    this.fade = new Float32Array(verts);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aEnd', new THREE.BufferAttribute(this.end, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aPhase', new THREE.BufferAttribute(this.phase, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFade', new THREE.BufferAttribute(this.fade, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uColor: { value: new THREE.Color(H.color) } }]);
    this.lines = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        transparent: true,
        depthWrite: false,
        fog: true,
        vertexShader: /* glsl */ `
          attribute float aEnd; attribute float aPhase; attribute float aFade;
          uniform float uTime;
          varying float vAlpha;
          #include <fog_pars_vertex>
          void main() {
            float w = uTime * ${f(H.swayHz * Math.PI * 2)} + aPhase;
            vec3 p = position + vec3(sin(w), 0.6 * cos(w * 0.8 + aPhase), cos(w)) * ${f(H.swayM)} * aEnd;
            vAlpha = aFade * (1.0 - 0.55 * aEnd);
            vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          #include <fog_pars_fragment>
          void main() {
            gl_FragColor = vec4(uColor * ${f(H.glow)}, ${f(H.alpha)} * vAlpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`,
      }),
    );
    this.lines.frustumCulled = false;
  }

  /** Hairs drawn (tests). */
  get count(): number {
    return this.shown;
  }

  update(limbs: readonly Limb[], realTime: number): void {
    this.uniforms.uTime.value = realTime;
    const roots = hairRoots(limbs);
    const key = roots.map((l) => `${l.id}:${l.version}`).join('|');
    if (key === this.key) return;
    this.key = key;
    let h = 0;
    for (const l of roots) {
      for (const s of hairSpots(l.points, (frac) => l.radiusAt(frac), l.id)) {
        if (h >= this.max) break;
        const i = h * 2;
        this.pos.set([s.base.x, s.base.y, s.base.z], i * 3);
        this.pos.set([s.base.x + s.dir.x * s.len, s.base.y + s.dir.y * s.len, s.base.z + s.dir.z * s.len], i * 3 + 3);
        this.end[i] = 0;
        this.end[i + 1] = 1;
        this.phase[i] = this.phase[i + 1] = s.phase;
        this.fade[i] = this.fade[i + 1] = s.fade;
        h++;
      }
    }
    this.shown = h;
    const g = this.lines.geometry;
    g.setDrawRange(0, h * 2);
    for (const name of ['position', 'aEnd', 'aPhase', 'aFade']) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }
}
