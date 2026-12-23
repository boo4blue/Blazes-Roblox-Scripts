// Grass tufts, flower clusters and small plants on the open-world ground, drawn near the camera
// only (Cull per quality): each spot is seeded, so the same place always grows the same cover, and
// takes the rules and colours of the area it falls in (Areas[].Cover, Greenwood.Cover). Spots are
// scattered per small cover chunk (cached, dropped when far) and gathered into one instanced mesh
// per kind after the camera moves RebuildStep m. Numbers in worldTuning.json (GroundCover).
import * as THREE from 'three';
import { FoliageWind, type QualityLevel } from '../../config/webTuning';
import type { AreaCoverTuning, CoverKindTuning, Rgb, WorldTuning } from '../../data/worldTypes';
import { createMaterial } from '../../render/materials';
import { areaWeights, pickArea } from './areas';
import { flowerHeadGeometry, flowerStemGeometry, grassGeometry, plantGeometry } from './groundCoverModels';
import { hash2 } from './noise2';
import type { Land } from './worldHeight';

export type CoverKind = 'Grass' | 'Flowers' | 'Plants';
export const COVER_KINDS: CoverKind[] = ['Grass', 'Flowers', 'Plants'];
/** Floats per spot: x, y, z, size, rotation, r, g, b (instance colour). */
export const COVER_STRIDE = 8;
const KIND_SALT: Record<CoverKind, number> = { Grass: 0, Flowers: 20, Plants: 40 };
const CHUNK = 24; // m: cover chunk side (small, so a new one is quick to scatter)
const SLOPE_STEP = 1; // m
const SINK = 0.05; // m: feet go this far into the ground (no floating on slopes)
const CAPACITY_MARGIN = 1.3;
const UP = new THREE.Vector3(0, 1, 0);
const THIN_SALT = 0x7f10;
const THIN_GRID = 10; // per metre: the spot's cell for its keep / drop roll

/** Whether a flower / plant spot at (x, z) stays when only `amount` (0..1) of them show. The roll is fixed per
 *  spot, so lowering the amount only takes spots away (and raising it brings the same ones back). */
export function coverKept(x: number, z: number, amount: number): boolean {
  if (amount >= 1) return true;
  if (amount <= 0) return false;
  return hash2(Math.floor(x * THIN_GRID), Math.floor(z * THIN_GRID), THIN_SALT) < amount;
}

/** Spots of one cover kind whose jittered cells start inside [x0, x0 + size)², COVER_STRIDE floats each. */
export function scatterCover(
  t: WorldTuning,
  kind: CoverKind,
  land: Land,
  wet: (x: number, z: number) => boolean,
  x0: number,
  z0: number,
  size: number,
  density: number,
): Float32Array {
  const gc = t.GroundCover;
  const k: CoverKindTuning = gc[kind];
  const seed = gc.Seed + KIND_SALT[kind];
  const s = k.Spacing;
  const out: number[] = [];
  const weights = new Array<number>(land.areas.length).fill(0);
  const i0 = Math.ceil(x0 / s);
  const i1 = Math.ceil((x0 + size) / s);
  const j0 = Math.ceil(z0 / s);
  const j1 = Math.ceil((z0 + size) / s);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const x = (i + hash2(i, j, seed + 1)) * s;
      const z = (j + hash2(i, j, seed + 2)) * s;
      if (Math.hypot(x, z) < gc.Inner) continue;
      areaWeights(land.areas, x, z, weights);
      const picked = pickArea(weights, hash2(i, j, seed + 3));
      const rules: AreaCoverTuning = picked < 0 ? t.Greenwood.Cover : land.areas[picked].t.Cover;
      let chance = rules[kind] * density;
      if (kind === 'Flowers' && land.glade(x, z) < t.Trees.GladeBelow) chance *= gc.GladeFlowers;
      if (hash2(i, j, seed) >= chance) continue;
      const h = land.height(x, z);
      const gx = (land.height(x + SLOPE_STEP, z) - h) / SLOPE_STEP;
      const gz = (land.height(x, z + SLOPE_STEP) - h) / SLOPE_STEP;
      if (1 / Math.hypot(gx, 1, gz) < k.MinNy) continue;
      if (wet(x, z)) continue;
      const v = hash2(i, j, seed + 6);
      const rgb = colourFor(kind, rules, v);
      const sz = k.Size[0] + (k.Size[1] - k.Size[0]) * hash2(i, j, seed + 4);
      out.push(x, h - SINK, z, sz, hash2(i, j, seed + 5) * Math.PI * 2, rgb[0], rgb[1], rgb[2]);
    }
  }
  return new Float32Array(out);
}

function colourFor(kind: CoverKind, rules: AreaCoverTuning, v: number): Rgb {
  if (kind === 'Plants') return rules.PlantColor;
  if (kind === 'Flowers') return rules.FlowerColors[Math.min(rules.FlowerColors.length - 1, Math.floor(v * rules.FlowerColors.length))];
  const [a, b] = rules.GrassColors;
  return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v];
}

export class GroundCover {
  readonly group = new THREE.Group();
  private chunks = new Map<string, Float32Array[]>();
  /** Per kind; flowers draw two meshes (stems, heads) from the same spots. */
  private meshes: THREE.InstancedMesh[][];
  private cull: number[];
  private density: number;
  private last: { x: number; z: number } | null = null;
  /** Share of the flowers and small plants that show (Graphics tab "Flowers & plants"); grass is not thinned. */
  private amount = 1;

  constructor(
    private t: WorldTuning,
    private land: Land,
    private wet: (x: number, z: number) => boolean,
    quality: QualityLevel,
    /** The grass field (grassField.ts) draws the grass instead: no grass tufts. */
    noGrass = false,
  ) {
    const gc = t.GroundCover;
    this.density = t.Trees.Density[quality];
    this.cull = COVER_KINDS.map((k) => (noGrass && k === 'Grass' ? -1 : gc[k].Cull[quality]));
    // Stylised foliage lighting and wind (render/foliageShader.ts), front side only: the models carry both
    // faces (groundCoverModels.ts).
    const foliage = createMaterial('foliage', false, true, FoliageWind.groundCoverScale, true).material; // cut by cave mouths, torn away by ground scars
    foliage.side = THREE.FrontSide;
    const maxRule = (k: CoverKind) => Math.max(t.Greenwood.Cover[k], ...t.Areas.map((a) => a.Cover[k])) * (k === 'Flowers' ? Math.max(1, gc.GladeFlowers) : 1);
    const make = (geometry: THREE.BufferGeometry, n: number, tinted: boolean) => {
      const k = COVER_KINDS[n];
      const cull = Math.max(0, this.cull[n]);
      const cells = (Math.PI * cull * cull) / (gc[k].Spacing * gc[k].Spacing);
      const capacity = Math.max(1, Math.ceil(cells * Math.min(1, maxRule(k)) * this.density * CAPACITY_MARGIN));
      const mesh = new THREE.InstancedMesh(geometry, foliage, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (tinted) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.meshes = [
      [make(grassGeometry(), 0, true)],
      [make(flowerStemGeometry(gc.StemColor), 1, false), make(flowerHeadGeometry(), 1, true)],
      [make(plantGeometry(), 2, true)],
    ];
  }

  /** Spots drawn now per kind, for tests. */
  get counts(): Record<CoverKind, number> {
    const c = {} as Record<CoverKind, number>;
    COVER_KINDS.forEach((k, n) => (c[k] = this.meshes[n][0].count));
    return c;
  }

  /** Shows this share (0..1) of the flowers and small plants; redraws at the next update. */
  setAmount(a: number): void {
    const v = Math.min(1, Math.max(0, a));
    if (v === this.amount) return;
    this.amount = v;
    this.last = null;
  }

  private chunkSpots(x0: number, z0: number): Float32Array[] {
    const key = `${x0}:${z0}`;
    let lists = this.chunks.get(key);
    if (!lists) {
      lists = COVER_KINDS.map((k) => scatterCover(this.t, k, this.land, this.wet, x0, z0, CHUNK, this.density));
      this.chunks.set(key, lists);
    }
    return lists;
  }

  update(camX: number, camZ: number, force = false): void {
    if (!force && this.last && Math.hypot(camX - this.last.x, camZ - this.last.z) < this.t.GroundCover.RebuildStep) return;
    this.last = { x: camX, z: camZ };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    for (const list of this.meshes) for (const mesh of list) mesh.count = 0;
    const far = Math.max(...this.cull);
    const used = new Set<string>();
    for (let z0 = Math.floor((camZ - far) / CHUNK) * CHUNK; z0 <= camZ + far; z0 += CHUNK) {
      for (let x0 = Math.floor((camX - far) / CHUNK) * CHUNK; x0 <= camX + far; x0 += CHUNK) {
        const dx = Math.max(x0 - camX, 0, camX - (x0 + CHUNK));
        const dz = Math.max(z0 - camZ, 0, camZ - (z0 + CHUNK));
        const chunkDist = Math.hypot(dx, dz);
        if (chunkDist > far) continue;
        used.add(`${x0}:${z0}`);
        const lists = this.chunkSpots(x0, z0);
        for (let n = 0; n < COVER_KINDS.length; n++) {
          const cull = this.cull[n];
          if (chunkDist > cull) continue;
          const list = lists[n];
          const meshes = this.meshes[n];
          const lead = meshes[0];
          const thin = COVER_KINDS[n] === 'Grass' ? 1 : this.amount;
          for (let k = 0; k < list.length; k += COVER_STRIDE) {
            if (Math.hypot(list[k] - camX, list[k + 2] - camZ) > cull) continue;
            if (!coverKept(list[k], list[k + 2], thin)) continue;
            if (lead.count >= lead.instanceMatrix.count) break;
            const sz = list[k + 3];
            m.compose(pos.set(list[k], list[k + 1], list[k + 2]), q.setFromAxisAngle(UP, list[k + 4]), scale.set(sz, sz, sz));
            colour.setRGB(list[k + 5], list[k + 6], list[k + 7]);
            for (const mesh of meshes) {
              mesh.setMatrixAt(mesh.count, m);
              if (mesh.instanceColor) mesh.setColorAt(mesh.count, colour);
              mesh.count++;
            }
          }
        }
      }
    }
    // Forget chunks out of reach, so the cache stays small while walking far.
    for (const key of this.chunks.keys()) if (!used.has(key)) this.chunks.delete(key);
    for (const list of this.meshes) {
      for (const mesh of list) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  }
}
