// The visible tube of one root or branch, swept along its path (parallel-transport frames so it
// never twists), tapering to a pointed tip. Buffers are allocated once for the limb's maximum
// point count and only rewritten when the path changes (or every frame for the controlled tip's
// searching wiggle), with setDrawRange so a short limb draws only what it uses.
import * as THREE from 'three';
import { createMaterial, type TreeMaterial } from '../../render/materials';
import type { Limb } from '../../game/growth/limb';
import { BraidLook } from '../../config/webTuning';

export interface LimbLook {
  sides: number;
  baseColor: THREE.Color;
  tipColor: THREE.Color; // young growth near the tip
  witheredColor: THREE.Color;
  youngLength: number; // m of lighter colour behind the tip
  tipPointLength: number; // pointed cap length as a multiple of the tip radius
  wiggleAmplitude: number; // m
  wiggleSpeed: number; // rad/s
  wiggleRings: number; // rings behind the tip that wiggle
  /** Roots ("dirty water" overhaul phase C): ridges and spiral stripes on the older part (RootBarkLook). */
  bark?: { ringDepth: number; creaseDark: number; stripes: number; stripeDark: number; stripeTwist: number; smoothLength: number };
}

const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);

export class LimbMesh {
  readonly mesh: THREE.Mesh;
  readonly material: TreeMaterial;
  /** Shared with the tunnel trail (tunnelTrail.ts), which reads `aRadius`. */
  readonly geometry = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly nrm: Float32Array;
  private readonly col: Float32Array;
  private readonly rad: Float32Array; // ring radius per vertex (0 at the point)
  private readonly maxRings: number;
  private builtVersion = -1;
  private wiggled = false;
  // Scratch
  private readonly t = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(readonly limb: Limb, private look: LimbLook) {
    this.maxRings = limb.t.MaxPoints;
    const sides = look.sides;
    const verts = this.maxRings * sides + 1;
    this.pos = new Float32Array(verts * 3);
    this.nrm = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 3);
    this.rad = new Float32Array(verts);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aRadius', new THREE.BufferAttribute(this.rad, 1).setUsage(THREE.DynamicDrawUsage));
    // Index buffer for the maximum ring count; the draw range picks the used part.
    const idx = new Uint32Array(((this.maxRings - 1) * sides * 2 + sides) * 3);
    let k = 0;
    for (let r = 0; r < this.maxRings - 1; r++) {
      for (let s = 0; s < sides; s++) {
        const a = r * sides + s;
        const b = r * sides + ((s + 1) % sides);
        const c = a + sides;
        const d = b + sides;
        idx.set([a, c, b, b, c, d], k);
        k += 6;
      }
    }
    this.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    this.material = createMaterial('surface', false, true, 0); // stylised bark shading (no wind)
    this.mesh = new THREE.Mesh(this.geometry, this.material.material);
    this.mesh.castShadow = limb.kind === 'branch';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false; // bounds change every frame while growing
  }

  /** Rebuilds when the path changed; `wiggle` (real time seconds or -1) animates the searching tip. */
  update(wiggleTime: number): void {
    const wiggle = wiggleTime >= 0;
    if (this.limb.version === this.builtVersion && !wiggle && !this.wiggled) return;
    this.build(wiggle ? wiggleTime : 0, wiggle);
    this.builtVersion = this.limb.version;
    this.wiggled = wiggle;
  }

  private build(time: number, wiggle: boolean): void {
    const pts = this.limb.points;
    const look = this.look;
    const sides = look.sides;
    const rings = Math.min(pts.length, this.maxRings);
    const length = Math.max(this.limb.length, 1e-6);
    const withered = this.limb.withered;
    // A combined part is drawn as strands around a thinner core (limbBraid.ts); aRadius keeps the full radius.
    const coreShare = this.limb.bulkStrands > 1 ? BraidLook.coreShare : 1;
    // Initial frame.
    this.tangent(0, this.t);
    this.n.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t).normalize();
    let along = 0;
    let w = 0;
    for (let r = 0; r < rings; r++) {
      if (r > 0) {
        along += pts[r].distanceTo(pts[r - 1]);
        this.tangent(r, this.t);
        // Parallel transport: remove the tangent component from the previous normal.
        this.n.addScaledVector(this.t, -this.n.dot(this.t));
        if (this.n.lengthSq() < 1e-10) this.n.copy(Math.abs(this.t.dot(UP)) > 0.95 ? SIDE : UP).cross(this.t);
        this.n.normalize();
      }
      this.b.crossVectors(this.t, this.n).normalize();
      const frac = along / length;
      const fromTip = length - along;
      const bark = look.bark;
      // 0 on the young growth behind the tip, 1 once it is older than smoothLength.
      const mature = bark ? Math.min(Math.max((fromTip - bark.smoothLength * 0.5) / (bark.smoothLength * 0.5), 0), 1) : 0;
      const ring = bark && r % 2 === 0 ? 1 + bark.ringDepth * mature : 1;
      const radius = this.limb.radiusAt(frac, coreShare) * ring;
      const fullRadius = coreShare < 1 ? this.limb.radiusAt(frac) * ring : radius;
      const young = Math.min(Math.max(1 - fromTip / look.youngLength, 0), 1);
      if (withered) this.c.copy(look.witheredColor);
      else this.c.copy(look.baseColor).lerp(look.tipColor, young);
      let ox = 0;
      let oy = 0;
      let oz = 0;
      if (wiggle && r >= rings - look.wiggleRings) {
        const k = (r - (rings - look.wiggleRings) + 1) / look.wiggleRings;
        const s = Math.sin(time * look.wiggleSpeed + r * 0.9) * look.wiggleAmplitude * k * k;
        const s2 = Math.cos(time * look.wiggleSpeed * 0.7 + r * 1.3) * look.wiggleAmplitude * k * k;
        ox = this.n.x * s + this.b.x * s2;
        oy = this.n.y * s + this.b.y * s2;
        oz = this.n.z * s + this.b.z * s2;
      }
      const p = pts[r];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        this.v.set(this.n.x * ca + this.b.x * sa, this.n.y * ca + this.b.y * sa, this.n.z * ca + this.b.z * sa);
        const i = (r * sides + s) * 3;
        this.pos[i] = p.x + this.v.x * radius + ox;
        this.pos[i + 1] = p.y + this.v.y * radius + oy;
        this.pos[i + 2] = p.z + this.v.z * radius + oz;
        this.nrm[i] = this.v.x;
        this.nrm[i + 1] = this.v.y;
        this.nrm[i + 2] = this.v.z;
        const crease = bark && r % 2 === 1 ? 1 - bark.creaseDark * mature : 1;
        const shade = bark ? crease * (1 - bark.stripeDark * mature * (0.5 + 0.5 * Math.cos(a * bark.stripes + along * bark.stripeTwist))) : 1;
        this.col[i] = this.c.r * shade;
        this.col[i + 1] = this.c.g * shade;
        this.col[i + 2] = this.c.b * shade;
        this.rad[r * sides + s] = fullRadius;
      }
      w = r;
    }
    // Pointed tip: one vertex beyond the last ring, fan to it.
    const tipIndex = rings * sides;
    this.tangent(rings - 1, this.t);
    const tipLen = this.limb.tipRadius() * look.tipPointLength;
    const ti = tipIndex * 3;
    const lastRing = (w * sides) * 3;
    // Offset of the last ring's centre (wiggle) so the point stays on the tube.
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let s = 0; s < sides; s++) {
      cx += this.pos[lastRing + s * 3];
      cy += this.pos[lastRing + s * 3 + 1];
      cz += this.pos[lastRing + s * 3 + 2];
    }
    cx /= sides;
    cy /= sides;
    cz /= sides;
    this.pos[ti] = cx + this.t.x * tipLen;
    this.pos[ti + 1] = cy + this.t.y * tipLen;
    this.pos[ti + 2] = cz + this.t.z * tipLen;
    this.nrm[ti] = this.t.x;
    this.nrm[ti + 1] = this.t.y;
    this.nrm[ti + 2] = this.t.z;
    this.col[ti] = this.c.r;
    this.col[ti + 1] = this.c.g;
    this.col[ti + 2] = this.c.b;
    this.rad[tipIndex] = 0;
    // The fan triangles live after the tube quads in the index buffer; rewrite them for this ring count.
    const index = this.geometry.index!;
    const arr = index.array as Uint32Array;
    const fanStart = (rings - 1) * sides * 6;
    for (let s = 0; s < sides; s++) {
      const a = w * sides + s;
      const b = w * sides + ((s + 1) % sides);
      arr[fanStart + s * 3] = a;
      arr[fanStart + s * 3 + 1] = tipIndex;
      arr[fanStart + s * 3 + 2] = b;
    }
    // Restore the quad indices that a longer previous build overwrote with fan triangles.
    if (this.lastFanStart >= 0 && this.lastFanStart !== fanStart && this.lastFanStart < fanStart) this.restoreQuads(this.lastFanStart, fanStart);
    this.lastFanStart = fanStart;
    index.needsUpdate = true;
    this.geometry.setDrawRange(0, fanStart + sides * 3);
    for (const name of ['position', 'normal', 'color', 'aRadius']) (this.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  private lastFanStart = -1;

  private restoreQuads(from: number, to: number): void {
    const sides = this.look.sides;
    const arr = this.geometry.index!.array as Uint32Array;
    for (let k = from; k < to; k += 6) {
      const quad = k / 6;
      const r = Math.floor(quad / sides);
      const s = quad % sides;
      const a = r * sides + s;
      const b = r * sides + ((s + 1) % sides);
      arr.set([a, a + sides, b, b, a + sides, b + sides], k);
    }
  }

  private tangent(i: number, out: THREE.Vector3): THREE.Vector3 {
    const pts = this.limb.points;
    const n = pts.length;
    const a = pts[Math.max(i - 1, 0)];
    const b = pts[Math.min(i + 1, n - 1)];
    out.subVectors(b, a);
    if (out.lengthSq() < 1e-12 && i > 0) out.subVectors(pts[i], pts[Math.max(i - 2, 0)]);
    if (out.lengthSq() < 1e-12) out.set(1, 0, 0);
    return out.normalize();
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.material.dispose();
  }
}
