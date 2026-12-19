// The Greenwood: trees scattered over the open world around the clearing. Each terrain chunk's trees
// are worked out once (seeded, so always the same), then the ones near the camera are drawn with a few
// instanced meshes: a detailed model up close and a simple one out to the cull distance. The visible
// set is gathered again each time the camera has moved RebuildStep m. Each tree follows the rules of
// the area it falls in (density, conifer / dead share), picked by chance for soft area borders.
// Numbers in worldTuning.json (Trees, Greenwood, Areas).
import * as THREE from 'three';
import { TreeGroundShadow, TreeShape, type QualityLevel } from '../../config/webTuning';
import { TreeGroundShadows } from './treeGroundShadow';
import type { AreaTreeTuning, WorldGrid, WorldTreeTuning } from '../../data/worldTypes';
import { leafCardMaterial } from '../../render/materials';
import { areaWeights, pickArea, treeRules } from './areas';
import { hash2 } from './noise2';
import { rectDistance } from './terrainPatches';
import { leafCardTexture, leafyTreeMaterial, treeCards, treeGeometry, variantCount, type TreeDetail, type TreeKind } from './treeModels';
import type { Land } from './worldHeight';

/** Floats per tree in a chunk's list: x, y, z, height, rotation, kind (0 conifer, 1 broadleaf, 2 dead), tint. */
export const TREE_STRIDE = 9; // x, y, z, height, yaw, kind, tint, ground slope dy/dx, dy/dz
const SLOPE_STEP = 1.5; // m, for the ground normal under a tree
const CAPACITY_MARGIN = 1.3;
const KINDS: TreeKind[] = ['conifer', 'broadleaf', 'dead'];
const AREA_SALT = 7; // hash offsets for the area pick and the dead-tree roll
const DEAD_SALT = 8;
const VARIANT_MARGIN = 1.6; // variants are picked by hash, so one can get more than its share nearby
const VARIANT_SALT = 9.17;

/** Which shape variant stands at (x, z): a stable hash of the spot (the same tree keeps its shape). */
export function treeVariant(x: number, z: number, variants: number): number {
  const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233 + VARIANT_SALT) * 43758.5453) % 1;
  return Math.min(variants - 1, Math.floor(h * variants));
}

/** The trees whose jittered cells start inside [x0, x0 + size)², as TREE_STRIDE floats each. */
/** A spot kept free of trees: x, z, radius (m). */
export type ClearSpot = [number, number, number];

export function scatterTrees(
  t: WorldTreeTuning,
  greenwood: AreaTreeTuning,
  land: Land,
  x0: number,
  z0: number,
  size: number,
  density: number,
  keepClear: ClearSpot[] = [],
): Float32Array {
  const s = t.Spacing;
  const out: number[] = [];
  const weights = new Array<number>(land.areas.length).fill(0);
  const i0 = Math.ceil(x0 / s);
  const i1 = Math.ceil((x0 + size) / s);
  const j0 = Math.ceil(z0 / s);
  const j1 = Math.ceil((z0 + size) / s);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const x = (i + hash2(i, j, t.Seed + 1)) * s;
      const z = (j + hash2(i, j, t.Seed + 2)) * s;
      const r = Math.hypot(x, z);
      if (r < t.Inner || r > t.Outer) continue;
      if (keepClear.some(([cx, cz, cr]) => (x - cx) ** 2 + (z - cz) ** 2 < cr * cr)) continue;
      const rules = treeRules(land.areas, greenwood, pickArea(areaWeights(land.areas, x, z, weights), hash2(i, j, t.Seed + AREA_SALT)));
      if (hash2(i, j, t.Seed) >= t.Chance * density * rules.Density) continue;
      if (land.glade(x, z) < t.GladeBelow) continue;
      const y = land.height(x, z);
      if (y > t.TreeLine) continue;
      const gx = (land.height(x + SLOPE_STEP, z) - land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
      const gz = (land.height(x, z + SLOPE_STEP) - land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
      if (1 / Math.hypot(gx, 1, gz) < t.MinNy) continue;
      const kind = hash2(i, j, t.Seed + DEAD_SALT) < rules.DeadShare ? 2 : hash2(i, j, t.Seed + 3) < rules.ConiferShare ? 0 : 1;
      const [hMin, hMax] = kind === 0 ? t.ConiferHeight : kind === 1 ? t.BroadleafHeight : t.DeadHeight;
      const h = hMin + (hMax - hMin) * hash2(i, j, t.Seed + 4);
      const rot = hash2(i, j, t.Seed + 5) * Math.PI * 2;
      const tint = t.Tint[0] + (t.Tint[1] - t.Tint[0]) * hash2(i, j, t.Seed + 6);
      out.push(x, y - t.Sink, z, h, rot, kind, tint, gx, gz);
    }
  }
  return new Float32Array(out);
}

/** A kind's height range (m). */
function heightRange(t: WorldTreeTuning, kind: TreeKind): readonly [number, number] {
  return kind === 'conifer' ? t.ConiferHeight : kind === 'broadleaf' ? t.BroadleafHeight : t.DeadHeight;
}

/** Near-model size buckets for a kind (dead trees have no leaves: one). */
const bucketCount = (kind: TreeKind) => (kind === 'dead' ? 1 : TreeShape.leafSizeBuckets);

/** The height bucket b of B is built at: the middle of its slice of the range, log-spaced. */
export function bucketHeight([lo, hi]: readonly [number, number], b: number, B: number): number {
  return lo * (hi / lo) ** ((b + 0.5) / B);
}

/** The near row (size bucket) a tree `h` m tall is drawn with. */
export function nearRow(t: WorldTreeTuning, kind: number, h: number): number {
  const k = KINDS[kind];
  const B = bucketCount(k);
  const [lo, hi] = heightRange(t, k);
  return Math.min(B - 1, Math.max(0, Math.floor((B * Math.log(h / lo)) / Math.log(hi / lo))));
}

export class WorldTrees {
  readonly group = new THREE.Group();
  private chunks = new Map<string, Float32Array>();
  /** [kind][variant][row]: rows 0 .. buckets - 1 are the near model built at each size bucket's height (same leaf
   *  size on every tree, TreeShape.leafCardMetres), the last row the far model. */
  private meshes: THREE.InstancedMesh[][][];
  /** [kind][variant] leaf cards on near trees (High only; none for dead trees). */
  private cards: (THREE.InstancedMesh | null)[][];
  private near: number;
  private cull: number;
  /** Soft dark patches on the ground under the near trees. */
  private groundShadows: TreeGroundShadows;
  private density: number;
  private last: { x: number; z: number } | null = null;
  /** Trees left out of the drawing (broken ones, game/surface/sceneryBreaks.ts). */
  hidden: ((x: number, z: number) => boolean) | null = null;

  constructor(
    private t: WorldTreeTuning,
    private greenwood: AreaTreeTuning,
    private land: Land,
    private grid: WorldGrid,
    quality: QualityLevel,
    private shadows: boolean,
    private keepClear: ClearSpot[] = [],
    /** Fixed trees added to the scatter (TREE_STRIDE rows, e.g. the clearing's shade trees). */
    private extra: Float32Array = new Float32Array(0),
  ) {
    this.near = t.NearDistance[quality];
    this.cull = t.CullDistance[quality];
    this.density = t.Density[quality];
    const perArea = (t.Chance * this.density) / (t.Spacing * t.Spacing);
    const material = leafyTreeMaterial(); // made only of leaf cards unless TreeShape.leafPuffs
    const cardMaterial = (TreeShape.cardQualities as readonly QualityLevel[]).includes(quality) ? leafCardMaterial(leafCardTexture()) : null;
    const instanced = (geometry: THREE.BufferGeometry, mat: THREE.Material, capacity: number) => {
      const mesh = new THREE.InstancedMesh(geometry, mat, capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // creates the per-tree tint buffer
      mesh.count = 0;
      mesh.castShadow = false; // setShadows
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const capacityFor = (detail: TreeDetail, variants: number) => {
      const radius = detail === 'near' ? this.near : this.cull;
      return Math.ceil((Math.PI * radius * radius * perArea * CAPACITY_MARGIN * VARIANT_MARGIN) / variants);
    };
    this.meshes = KINDS.map((kind) => {
      const n = variantCount(kind);
      const B = bucketCount(kind);
      return Array.from({ length: n }, (_, v) => [
        ...Array.from({ length: B }, (_, b) => instanced(treeGeometry(kind, 'near', t, v, bucketHeight(heightRange(t, kind), b, B)), material, capacityFor('near', n))),
        instanced(treeGeometry(kind, 'far', t, v), material, capacityFor('far', n)),
      ]);
    });
    this.groundShadows = new TreeGroundShadows(Math.ceil(Math.PI * this.near * this.near * perArea * CAPACITY_MARGIN));
    this.group.add(this.groundShadows.mesh);
    this.cards = KINDS.map((kind) => {
      const n = variantCount(kind);
      return Array.from({ length: n }, (_, v) => {
        const geometry = cardMaterial ? treeCards(kind, t, v) : null;
        if (!geometry || !cardMaterial) return null;
        const mesh = instanced(geometry, cardMaterial, capacityFor('near', n));
        mesh.receiveShadow = true;
        return mesh;
      });
    });
  }

  /** Near trees cast shadows on Medium / High (also on the clearing since 2026-12-19: the user wants their shade). */
  setShadows(on: boolean): void {
    for (const kind of this.meshes) for (const rows of kind) for (let r = 0; r < rows.length - 1; r++) rows[r].castShadow = on && this.shadows;
    this.groundShadows.setRealShadows(on && this.shadows);
  }

  /** Trees drawn now, for tests. */
  get count(): number {
    return this.meshes.flat(2).reduce((n, m) => n + m.count, 0);
  }

  private chunkTrees(x0: number, z0: number): Float32Array {
    const key = `${x0}:${z0}`;
    let list = this.chunks.get(key);
    if (!list) {
      list = scatterTrees(this.t, this.greenwood, this.land, x0, z0, this.grid.chunk, this.density, this.keepClear);
      const c = this.grid.chunk;
      const mine: number[] = [];
      for (let k = 0; k < this.extra.length; k += TREE_STRIDE) {
        const x = this.extra[k];
        const z = this.extra[k + 2];
        if (x >= x0 && x < x0 + c && z >= z0 && z < z0 + c) for (let f = 0; f < TREE_STRIDE; f++) mine.push(this.extra[k + f]);
      }
      if (mine.length) {
        const both = new Float32Array(list.length + mine.length);
        both.set(list);
        both.set(mine, list.length);
        list = both;
      }
      this.chunks.set(key, list);
    }
    return list;
  }

  /** Every tree standing inside the rectangle (x, ground y, z, height, kind 0 conifer / 1 broadleaf / 2 dead). */
  treesIn(minX: number, maxX: number, minZ: number, maxZ: number): { x: number; y: number; z: number; height: number; kind: number }[] {
    const c = this.grid.chunk;
    const h = this.grid.coreHalf;
    const first = (v: number) => Math.floor((v + h) / c) * c - h;
    const out: { x: number; y: number; z: number; height: number; kind: number }[] = [];
    for (let z0 = first(minZ); z0 <= maxZ; z0 += c) {
      for (let x0 = first(minX); x0 <= maxX; x0 += c) {
        const list = this.chunkTrees(x0, z0);
        for (let k = 0; k < list.length; k += TREE_STRIDE) {
          const x = list[k];
          const z = list[k + 2];
          if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) out.push({ x, y: list[k + 1], z, height: list[k + 3], kind: list[k + 5] });
        }
      }
    }
    return out;
  }

  /** Regather on the next update (the hidden set changed). */
  refresh(): void {
    this.last = null;
  }

  /** A stand-alone copy of the tree at (x, z) (near model, leaf cards too), in a group whose origin is the tree's
   *  foot (it can be tipped over about it). Null if no tree stands there. Shares geometry and materials: remove it,
   *  never dispose it. */
  model(x: number, z: number): THREE.Group | null {
    // A tree belongs to the chunk its jittered cell starts in: up to one Spacing before its spot.
    const s = this.t.Spacing;
    const keys = new Set([this.chunkOf(x, z), this.chunkOf(x - s, z), this.chunkOf(x, z - s), this.chunkOf(x - s, z - s)].map((c) => c.join(':')));
    for (const key of keys) {
      const [x0, z0] = key.split(':').map(Number);
      const found = this.modelIn(this.chunkTrees(x0, z0), x, z);
      if (found) return found;
    }
    return null;
  }

  private modelIn(list: Float32Array, x: number, z: number): THREE.Group | null {
    for (let k = 0; k < list.length; k += TREE_STRIDE) {
      if (Math.abs(list[k] - x) > 0.01 || Math.abs(list[k + 2] - z) > 0.01) continue;
      const kind = list[k + 5];
      const variant = treeVariant(list[k], list[k + 2], this.meshes[kind].length);
      const group = new THREE.Group();
      group.position.set(list[k], list[k + 1], list[k + 2]);
      const h = list[k + 3];
      const m = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), list[k + 4]), new THREE.Vector3(h, h, h));
      const tint = new THREE.Color().setScalar(list[k + 6]);
      for (const src of [this.meshes[kind][variant][nearRow(this.t, kind, h)], this.cards[kind][variant]]) {
        if (!src) continue;
        const one = new THREE.InstancedMesh(src.geometry, src.material, 1);
        one.setMatrixAt(0, m);
        one.setColorAt(0, tint);
        one.frustumCulled = false;
        group.add(one);
      }
      return group;
    }
    return null;
  }

  private chunkOf(x: number, z: number): [number, number] {
    const c = this.grid.chunk;
    const h = this.grid.coreHalf;
    return [Math.floor((x + h) / c) * c - h, Math.floor((z + h) / c) * c - h];
  }

  /** Call every frame with the camera's position; regathers after RebuildStep m (or when forced). */
  update(camX: number, camZ: number, force = false): void {
    if (!force && this.last && Math.hypot(camX - this.last.x, camZ - this.last.z) < this.t.RebuildStep) return;
    this.last = { x: camX, z: camZ };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const tint = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const all = [...this.meshes.flat(2), ...this.cards.flat().filter((m): m is THREE.InstancedMesh => m !== null)];
    for (const mesh of all) mesh.count = 0;
    this.groundShadows.begin();
    const c = this.grid.chunk;
    const first = (v: number) => Math.floor((v - this.cull + this.grid.coreHalf) / c) * c - this.grid.coreHalf;
    for (let z0 = first(camZ); z0 <= camZ + this.cull; z0 += c) {
      for (let x0 = first(camX); x0 <= camX + this.cull; x0 += c) {
        if (rectDistance(camX, camZ, x0, z0, c) > this.cull) continue;
        const list = this.chunkTrees(x0, z0);
        for (let k = 0; k < list.length; k += TREE_STRIDE) {
          const d = Math.hypot(list[k] - camX, list[k + 2] - camZ);
          if (d > this.cull) continue;
          if (this.hidden?.(list[k], list[k + 2])) continue;
          const kind = list[k + 5];
          const variant = treeVariant(list[k], list[k + 2], this.meshes[kind].length);
          const near = d < this.near;
          const h = list[k + 3];
          const rows = this.meshes[kind][variant];
          const mesh = rows[near ? nearRow(this.t, kind, h) : rows.length - 1];
          if (mesh.count >= mesh.instanceMatrix.count) continue;
          m.compose(pos.set(list[k], list[k + 1], list[k + 2]), q.setFromAxisAngle(up, list[k + 4]), scale.set(h, h, h));
          tint.setScalar(list[k + 6]);
          mesh.setMatrixAt(mesh.count, m);
          mesh.setColorAt(mesh.count, tint);
          mesh.count++;
          if (near) this.groundShadows.add(list[k], list[k + 1] + this.t.Sink, list[k + 2], h * TreeGroundShadow.radius[KINDS[kind]], list[k + 7], list[k + 8]);
          const cards = near ? this.cards[kind][variant] : null;
          if (cards && cards.count < cards.instanceMatrix.count) {
            cards.setMatrixAt(cards.count, m);
            cards.setColorAt(cards.count, tint);
            cards.count++;
          }
        }
      }
    }
    this.groundShadows.end();
    for (const mesh of all) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
