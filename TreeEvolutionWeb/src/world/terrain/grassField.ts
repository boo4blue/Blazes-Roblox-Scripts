// The grass field (Breath-of-the-Wild style, user 2026-12-20): single blades in 2 m patches of ground around the
// camera, built on the GPU (render/grassFieldShader.ts). Each patch stores only its ground (four corner heights, the
// ground and grass colours, how dense and tall its grass is); the blades come from one shared layout of N blades
// spread evenly (R2 sequence), so the first half or quarter of them still covers the patch evenly. Patches go to
// four meshes by distance: all N blades, the first N/2, N/4, N/8; in between, the shader shrinks away the blades
// ranked past the density at their distance, so nothing pops. Patch ground is worked out once and cached (dropped when
// far). Up to GrassField.push.max characters bend the blades. Every quality (2026-12-20: "every little piece grass"):
// grass up to the water's edge (blades in water are dropped per corner), on slopes up to GrassField.minNy.
// Numbers: GrassField in webTuning.ts; where grass grows and its colours: worldTuning.json (Areas[].Cover,
// Greenwood.Cover).
import * as THREE from 'three';
import { GrassField as G, FoliageWind, type QualityLevel } from '../../config/webTuning';
import type { AreaCoverTuning, Rgb, WorldTuning } from '../../data/worldTypes';
import { createMaterial } from '../../render/materials';
import { asGrassField, grassFieldUniforms } from '../../render/grassFieldShader';
import { areaWeights, pickArea } from './areas';
import { hash2 } from './noise2';
import type { Land } from './worldHeight';

const VERTS = 9; // three triangles per blade: a rectangle at the bottom, a point on top
const SALT = 911;

/** Is the grass field drawn at this quality? */
export const grassFieldOn = (q: QualityLevel) => (G.qualities as readonly string[]).includes(q);

/** The share of blades each mesh draws (all, half, a quarter, an eighth). */
export const MESH_SHARES = [1, 0.5, 0.25, 0.125] as const;

/** Density (0..1) at distance d for rings [full until, half by, quarter by, eighth by, none by]: as the shader. */
export function ringDensity(d: number, r: readonly number[]): number {
  if (d < r[0]) return 1;
  if (d < r[1]) return 1 - 0.5 * ((d - r[0]) / (r[1] - r[0]));
  if (d < r[2]) return 0.5 - 0.25 * ((d - r[1]) / (r[2] - r[1]));
  if (d < r[3]) return 0.25 - 0.125 * ((d - r[2]) / (r[3] - r[2]));
  return Math.max(0, 0.125 * (1 - (d - r[3]) / (r[4] - r[3])));
}

/** Which mesh a patch whose nearest point is `near` m away goes to: 0 all blades, 1 half, 2 a quarter, 3 an eighth,
 *  -1 none.
 *  `slack` m is how far the camera may move before the next regather (the patch must still have enough blades). */
export function patchBucket(near: number, rings: readonly number[], slack: number): number {
  if (near > rings[4]) return -1;
  const d = ringDensity(Math.max(0, near - slack), rings);
  return d > 0.5 ? 0 : d > 0.25 ? 1 : d > 0.125 ? 2 : 3;
}

/** The shared blade layout: per vertex `position` (side −1..1 × width, height 0..1, 0) and `aBlade` (u, v, rank,
 *  hash). Blade i sits at the i-th point of the R2 sequence, so any first k blades cover the patch evenly. */
export function bladeLayout(n: number): { position: Float32Array; blade: Float32Array } {
  const shape: [number, number][] = [
    [-1, 0], [1, 0], [0.7, 0.5],
    [-1, 0], [0.7, 0.5], [-0.7, 0.5],
    [-0.7, 0.5], [0.7, 0.5], [0, 1],
  ];
  const position = new Float32Array(n * VERTS * 3);
  const blade = new Float32Array(n * VERTS * 4);
  const a1 = 0.7548776662466927;
  const a2 = 0.5698402909980532;
  for (let i = 0; i < n; i++) {
    const u = (0.5 + a1 * (i + 1)) % 1;
    const v = (0.5 + a2 * (i + 1)) % 1;
    const rank = (i + 0.5) / n;
    const h = hash2(i, 0, SALT);
    for (let k = 0; k < VERTS; k++) {
      const o = i * VERTS + k;
      position.set([shape[k][0], shape[k][1], 0], o * 3);
      blade.set([u, v, rank, h], o * 4);
    }
  }
  return { position, blade };
}

export class GrassField {
  readonly group = new THREE.Group();
  readonly enabled: boolean;
  /** Characters that bend the grass this frame besides the creatures (the player's body): x, y, z, radius. */
  readonly extraPushers: [number, number, number, number][] = [];
  private meshes: { geo: THREE.InstancedBufferGeometry; attrs: Record<string, THREE.InstancedBufferAttribute> }[] = [];
  private patches = new Map<number, Float32Array | null>();
  private rings: readonly number[] = [0, 0, 0, 0, 0];
  private last: { x: number; z: number } | null = null;
  private weights: number[];
  private rgb: Rgb = [0, 0, 0];
  private bladeCount = 0;
  private amountNow: number = G.amount.default;
  private autoCap = 1;

  constructor(
    private t: WorldTuning,
    private land: Land,
    private wet: (x: number, z: number) => boolean,
    quality: QualityLevel,
  ) {
    this.enabled = grassFieldOn(quality);
    this.weights = new Array<number>(land.areas.length).fill(0);
    if (!this.enabled) return;
    this.rings = G.rings[quality];
    grassFieldUniforms.uTeGrassRings.value.set(this.rings[0], this.rings[1], this.rings[2], this.rings[3]);
    grassFieldUniforms.uTeGrassEnd.value = this.rings[4];
    const n = G.blades[quality];
    this.bladeCount = n;
    const layout = bladeLayout(n);
    const position = new THREE.BufferAttribute(layout.position, 3);
    const blade = new THREE.BufferAttribute(layout.blade, 4);
    const material = asGrassField(createMaterial('foliage', false, true, FoliageWind.groundCoverScale, true).material as THREE.MeshLambertMaterial);
    const P = G.patchM;
    const reach = this.rings[4] + P * 2;
    const capacity = Math.ceil((Math.PI * reach * reach) / (P * P));
    for (const share of MESH_SHARES) {
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', position);
      geo.setAttribute('aBlade', blade);
      const attrs = {
        aPatch: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
        aGround: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
        aGroundCol: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
        aGrassCol: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
        aWet: new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4),
      };
      for (const [name, a] of Object.entries(attrs)) {
        a.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute(name, a);
      }
      geo.setDrawRange(0, Math.ceil(n * share) * VERTS);
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false; // blades are placed in the shader
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.meshes.push({ geo, attrs });
    }
  }

  /** Settings "Grass density": 0.25..1 (clamped). Fewer blades are drawn at once: the shader scales the density and
   *  each mesh draws only its first blades (they are ranked, so the ones cut are the ones that would fade first). */
  setAmount(a: number): void {
    this.amountNow = Math.min(G.amount.max, Math.max(G.amount.min, Number.isFinite(a) ? a : G.amount.default));
    this.apply();
  }

  /** The Settings value (what the slider shows). */
  get amount(): number {
    return this.amountNow;
  }

  /** What is drawn: the Settings value, capped by auto quality's thinning. */
  get effectiveAmount(): number {
    return Math.min(this.amountNow, this.autoCap);
  }

  /** Auto quality (low frame rate): thins the grass by GrassField.auto.step down to auto.min for this session.
   *  Returns false when it cannot thin any more (or the field is off). */
  thinForSpeed(): boolean {
    const now = this.effectiveAmount;
    if (!this.enabled || now <= G.auto.min + 1e-6) return false;
    this.autoCap = Math.max(G.auto.min, now - G.auto.step);
    this.apply();
    return true;
  }

  private apply(): void {
    const v = this.effectiveAmount;
    grassFieldUniforms.uTeGrassAmount.value = v;
    this.meshes.forEach((m, b) => m.geo.setDrawRange(0, Math.ceil(this.bladeCount * MESH_SHARES[b] * v) * VERTS));
  }

  /** Blades each mesh draws per patch now (for tests). */
  get bladesPerPatch(): number[] {
    return this.meshes.map((m) => m.geo.drawRange.count / VERTS);
  }

  /** Patches drawn now per mesh (all / half / quarter / eighth blades), for tests. */
  get counts(): number[] {
    return this.meshes.map((m) => m.geo.instanceCount);
  }

  /** The cached ground of patch (i, j) (corner at i·P, j·P), or null where no grass grows: h00, h10, h01, h11,
   *  ground rgb, grass rgb, density, height factor, wet at the four corners (1 = water: blades there are dropped). */
  patchAt(i: number, j: number): Float32Array | null {
    const key = i * 100003 + j;
    let p = this.patches.get(key);
    if (p === undefined) {
      p = this.buildPatch(i, j);
      this.patches.set(key, p);
    }
    return p;
  }

  private buildPatch(i: number, j: number): Float32Array | null {
    const P = G.patchM;
    const x0 = i * P;
    const z0 = j * P;
    const L = this.land;
    const h00 = L.height(x0, z0);
    const h10 = L.height(x0 + P, z0);
    const h01 = L.height(x0, z0 + P);
    const h11 = L.height(x0 + P, z0 + P);
    const dx = (h10 - h00 + (h11 - h01)) / (2 * P);
    const dz = (h01 - h00 + (h11 - h10)) / (2 * P);
    const ny = 1 / Math.hypot(dx, 1, dz);
    if (ny < G.minNy) return null;
    const cx = x0 + P / 2;
    const cz = z0 + P / 2;
    const w00 = this.wet(x0, z0) ? 1 : 0;
    const w10 = this.wet(x0 + P, z0) ? 1 : 0;
    const w01 = this.wet(x0, z0 + P) ? 1 : 0;
    const w11 = this.wet(x0 + P, z0 + P) ? 1 : 0;
    const wetCorners = w00 + w10 + w01 + w11;
    // Grass up to the water's edge: only patches all in water (or wet in the middle and on two sides) are skipped.
    if (wetCorners === 4 || (wetCorners >= 2 && this.wet(cx, cz))) return null;
    areaWeights(L.areas, cx, cz, this.weights);
    const picked = pickArea(this.weights, hash2(i, j, SALT + 1));
    const rules: AreaCoverTuning = picked < 0 ? this.t.Greenwood.Cover : L.areas[picked].t.Cover;
    if (rules.Grass <= 0) return null;
    const density = G.minDensity + (1 - G.minDensity) * Math.min(1, rules.Grass);
    const [a, b] = rules.GrassColors;
    const v = hash2(i, j, SALT + 2);
    const ground = L.color(cx, cz, (h00 + h10 + h01 + h11) / 4, ny, this.rgb);
    const glade = L.glade(cx, cz) < this.t.Trees.GladeBelow ? 1.2 : 1;
    const tall = (0.85 + 0.3 * hash2(i, j, SALT + 3)) * glade;
    return new Float32Array([h00, h10, h01, h11, ground[0], ground[1], ground[2], a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v, density, tall, w00, w10, w01, w11]);
  }

  /** Call once the camera has its place: regathers the patches after GrassField.rebuildStep m (or when forced). */
  update(camX: number, camZ: number, force = false): void {
    if (!this.enabled) return;
    if (force || !this.last || Math.hypot(camX - this.last.x, camZ - this.last.z) >= G.rebuildStep) this.gather(camX, camZ);
  }

  private gather(camX: number, camZ: number): void {
    this.last = { x: camX, z: camZ };
    const P = G.patchM;
    const far = this.rings[4];
    const counts = [0, 0, 0, 0];
    const i0 = Math.floor((camX - far) / P);
    const i1 = Math.floor((camX + far) / P);
    const j0 = Math.floor((camZ - far) / P);
    const j1 = Math.floor((camZ + far) / P);
    const used = new Set<number>();
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x0 = i * P;
        const z0 = j * P;
        const near = Math.hypot(Math.max(x0 - camX, 0, camX - (x0 + P)), Math.max(z0 - camZ, 0, camZ - (z0 + P)));
        const bucket = patchBucket(near, this.rings, G.rebuildStep);
        if (bucket < 0) continue;
        used.add(i * 100003 + j);
        const p = this.patchAt(i, j);
        if (!p) continue;
        const m = this.meshes[bucket];
        const k = counts[bucket];
        if (k >= m.attrs.aPatch.count) continue;
        m.attrs.aPatch.setXYZW(k, x0, z0, p[10], p[11]);
        m.attrs.aGround.setXYZW(k, p[0], p[1], p[2], p[3]);
        m.attrs.aGroundCol.setXYZ(k, p[4], p[5], p[6]);
        m.attrs.aGrassCol.setXYZ(k, p[7], p[8], p[9]);
        m.attrs.aWet.setXYZW(k, p[12], p[13], p[14], p[15]);
        counts[bucket] = k + 1;
      }
    }
    for (const key of this.patches.keys()) if (!used.has(key)) this.patches.delete(key);
    this.meshes.forEach((m, b) => {
      m.geo.instanceCount = counts[b];
      for (const a of Object.values(m.attrs)) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, counts[b] * a.itemSize);
        a.needsUpdate = true;
      }
    });
  }

  /** Sets who bends the grass this frame: the extra pushers first, then the given spots (nearest the camera
   *  first), up to GrassField.push.max. Each is x, y (feet), z, radius. */
  setPushers(spots: [number, number, number, number][]): void {
    const out = grassFieldUniforms.uTeGrassPush.value;
    let n = 0;
    for (const s of [...this.extraPushers, ...spots]) {
      if (n >= out.length) break;
      out[n++].set(s[0], s[1], s[2], s[3]);
    }
    for (; n < out.length; n++) out[n].set(0, 0, 0, 0);
  }
}
