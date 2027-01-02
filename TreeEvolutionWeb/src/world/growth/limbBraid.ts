// The combined part of a limb (limbGroup.ts) drawn as the combined limbs twisting around each other: N strand tubes
// on a helix around a thinner core (LimbMesh draws the core with BraidLook.coreShare of the extra radius). The strands
// come out of the core where combining started, weave in and out over each other, keep slowly turning, and meet
// again at the tip. Rebuilt every frame (the spin), only for limbs that have a combined part.
import * as THREE from 'three';
import { BraidLook as B } from '../../config/webTuning';
import { createMaterial, type TreeMaterial } from '../../render/materials';
import type { Limb } from '../../game/growth/limb';
import type { LimbLook } from './limbMesh';

const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);
const TAU = Math.PI * 2;

function smooth(x: number): number {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
}

/** Pure helper (tested): how many samples per strand for a combined part this long. */
export function braidSamples(bulkLength: number): number {
  return Math.min(Math.max(Math.ceil(bulkLength * B.twistPerMetre * B.samplesPerTurn) + 1, 2), B.maxSamples);
}

/** Pure helper (tested): strand centre distance from the limb's centre line and strand radius at `s` m along. */
export function braidShape(limb: Limb, s: number): { orbit: number; strand: number } {
  const length = Math.max(limb.length, 1e-6);
  const frac = s / length;
  const full = limb.radiusAt(frac);
  const core = limb.radiusAt(frac, B.coreShare);
  const ends = smooth((s - limb.bulkFrom) / B.flareLength) * smooth((length - s) / B.convergeLength);
  const strand = Math.max((full - core) * B.strandShare, B.minStrandRadius) * ends;
  return { orbit: (core + strand * B.embed) * ends, strand };
}

export class LimbBraid {
  readonly mesh: THREE.Mesh;
  readonly material: TreeMaterial;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly nrm: Float32Array;
  private readonly col: Float32Array;
  private readonly rad: Float32Array;
  private readonly idx: Uint32Array;
  private indexKey = '';
  // Per-limb-point arc length and transported frame (rebuilt when the path changes).
  private builtVersion = -1;
  private cum: number[] = [];
  private frameN: THREE.Vector3[] = [];
  // Strand centres and radii for one strand (scratch).
  private readonly centres: THREE.Vector3[] = [];
  private readonly radii = new Float32Array(B.maxSamples);
  private readonly radial: THREE.Vector3[] = [];
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly base = new THREE.Color();

  constructor(readonly limb: Limb, private look: LimbLook) {
    const verts = B.maxStrands * B.maxSamples * B.sides;
    this.pos = new Float32Array(verts * 3);
    this.nrm = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 3);
    this.rad = new Float32Array(verts);
    this.idx = new Uint32Array(B.maxStrands * (B.maxSamples - 1) * B.sides * 6);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aRadius', new THREE.BufferAttribute(this.rad, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setIndex(new THREE.BufferAttribute(this.idx, 1));
    for (let i = 0; i < B.maxSamples; i++) {
      this.centres.push(new THREE.Vector3());
      this.radial.push(new THREE.Vector3());
    }
    this.material = createMaterial('surface', false, true, 0);
    this.mesh = new THREE.Mesh(this.geometry, this.material.material);
    this.mesh.castShadow = limb.kind === 'branch';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** `time`: real seconds (the slow spin). */
  update(time: number): void {
    const limb = this.limb;
    const strands = Math.min(limb.bulkStrands, B.maxStrands);
    const from = limb.bulkFrom;
    const bulkLen = limb.length - from;
    if (from < 0 || strands < 2 || bulkLen <= 1e-3 || limb.points.length < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }
    if (limb.version !== this.builtVersion) this.frames();
    const samples = braidSamples(bulkLen);
    const sides = B.sides;
    this.writeIndex(strands, samples);
    const look = this.look;
    for (let k = 0; k < strands; k++) {
      // Strand centres along the helix.
      for (let i = 0; i < samples; i++) {
        const s = from + (bulkLen * i) / (samples - 1);
        this.sample(s);
        const { orbit, strand } = braidShape(limb, s);
        const turns = (s - from) * B.twistPerMetre;
        const angle = turns * TAU + time * B.spinSpeed + (k / strands) * TAU;
        const weave = 1 + B.weave * Math.sin(turns * TAU * B.weaveRate + k * Math.PI);
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        this.radial[i].set(this.n.x * ca + this.b.x * sa, this.n.y * ca + this.b.y * sa, this.n.z * ca + this.b.z * sa);
        this.centres[i].copy(this.p).addScaledVector(this.radial[i], orbit * weave);
        this.radii[i] = strand;
      }
      // Tubes around them, with their own transported frame.
      const jitter = 1 + B.shadeJitter * (((k * 7) % strands) / Math.max(strands - 1, 1) - 0.5) * 2;
      let fn = this.n;
      for (let i = 0; i < samples; i++) {
        const a = this.centres[Math.max(i - 1, 0)];
        const c = this.centres[Math.min(i + 1, samples - 1)];
        this.t.subVectors(c, a);
        if (this.t.lengthSq() < 1e-12) this.t.set(1, 0, 0);
        this.t.normalize();
        if (i === 0) fn = this.v.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
        fn.addScaledVector(this.t, -fn.dot(this.t));
        if (fn.lengthSq() < 1e-10) fn.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
        fn.normalize();
        this.b.crossVectors(this.t, fn).normalize();
        const s = from + (bulkLen * i) / (samples - 1);
        const fromTip = limb.length - s;
        const young = Math.min(Math.max(1 - fromTip / look.youngLength, 0), 1);
        if (limb.withered) this.base.copy(look.witheredColor);
        else this.base.copy(look.baseColor).lerp(look.tipColor, young);
        this.base.multiplyScalar(jitter);
        const centre = this.centres[i];
        const r = this.radii[i];
        const out = this.radial[i];
        for (let j = 0; j < sides; j++) {
          const ang = (j / sides) * TAU;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const dx = fn.x * ca + this.b.x * sa;
          const dy = fn.y * ca + this.b.y * sa;
          const dz = fn.z * ca + this.b.z * sa;
          const vi = (k * samples + i) * sides + j;
          const q = vi * 3;
          this.pos[q] = centre.x + dx * r;
          this.pos[q + 1] = centre.y + dy * r;
          this.pos[q + 2] = centre.z + dz * r;
          this.nrm[q] = dx;
          this.nrm[q + 1] = dy;
          this.nrm[q + 2] = dz;
          // Darker where the strand faces the core: the gaps between strands read as depth.
          const facing = dx * out.x + dy * out.y + dz * out.z;
          const shade = 1 - B.innerShade * (0.5 - 0.5 * facing);
          this.col[q] = this.base.r * shade;
          this.col[q + 1] = this.base.g * shade;
          this.col[q + 2] = this.base.b * shade;
          this.rad[vi] = r;
        }
      }
    }
    this.geometry.setDrawRange(0, strands * (samples - 1) * sides * 6);
    for (const name of ['position', 'normal', 'color', 'aRadius']) (this.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Quads joining each strand's rings, for this strand and sample count. */
  private writeIndex(strands: number, samples: number): void {
    const key = `${strands}:${samples}`;
    if (key === this.indexKey) return;
    this.indexKey = key;
    const sides = B.sides;
    let w = 0;
    for (let k = 0; k < strands; k++) {
      for (let i = 0; i < samples - 1; i++) {
        for (let j = 0; j < sides; j++) {
          const a = (k * samples + i) * sides + j;
          const b = (k * samples + i) * sides + ((j + 1) % sides);
          this.idx.set([a, a + sides, b, b, a + sides, b + sides], w);
          w += 6;
        }
      }
    }
    this.geometry.index!.needsUpdate = true;
  }

  /** Arc lengths and parallel-transported normals at the limb's points. */
  private frames(): void {
    this.builtVersion = this.limb.version;
    const pts = this.limb.points;
    this.cum = [0];
    this.frameN = [];
    const n = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      this.tangentAt(i, this.t);
      if (i === 0) n.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
      n.addScaledVector(this.t, -n.dot(this.t));
      if (n.lengthSq() < 1e-10) n.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
      n.normalize();
      this.frameN.push(n.clone());
    }
  }

  /** Sets p (centre), t, n, b at `s` m along the limb. */
  private sample(s: number): void {
    const pts = this.limb.points;
    const cum = this.cum;
    const last = pts.length - 1;
    // Scale arc lengths to the limb's length (they agree; this guards rounding).
    const total = cum[last] || 1e-6;
    const target = (s / Math.max(this.limb.length, 1e-6)) * total;
    let i = 0;
    while (i < last - 1 && cum[i + 1] < target) i++;
    const seg = Math.max(cum[i + 1] - cum[i], 1e-9);
    const f = Math.min(Math.max((target - cum[i]) / seg, 0), 1);
    this.p.lerpVectors(pts[i], pts[i + 1], f);
    this.t.subVectors(pts[i + 1], pts[i]);
    if (this.t.lengthSq() < 1e-12) this.tangentAt(i, this.t);
    this.t.normalize();
    this.n.lerpVectors(this.frameN[i], this.frameN[i + 1], f);
    this.n.addScaledVector(this.t, -this.n.dot(this.t));
    if (this.n.lengthSq() < 1e-10) this.n.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
    this.n.normalize();
    this.b.crossVectors(this.t, this.n).normalize();
  }

  private tangentAt(i: number, out: THREE.Vector3): THREE.Vector3 {
    const pts = this.limb.points;
    const a = pts[Math.max(i - 1, 0)];
    const b = pts[Math.min(i + 1, pts.length - 1)];
    out.subVectors(b, a);
    if (out.lengthSq() < 1e-12) out.set(1, 0, 0);
    return out.normalize();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.material.dispose();
  }
}
