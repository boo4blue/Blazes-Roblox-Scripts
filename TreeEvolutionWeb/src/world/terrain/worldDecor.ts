// The Greenwood: trees scattered over the open world around the clearing. Each terrain chunk's trees
// are worked out once (seeded, so always the same), then the ones near the camera are drawn with a few
// instanced meshes: a detailed model up close and a simple one out to the cull distance. The visible
// set is gathered again each time the camera has moved RebuildStep m. Each tree follows the rules of
// the area it falls in (density, conifer / dead share), picked by chance for soft area borders.
// Numbers in worldTuning.json (Trees, Greenwood, Areas).
import * as THREE from 'three';
import type { QualityLevel } from '../../config/webTuning';
import type { AreaTreeTuning, WorldGrid, WorldTreeTuning } from '../../data/worldTypes';
import { sceneryTreeMaterial } from '../../render/materials';
import { areaWeights, pickArea, treeRules } from './areas';
import { hash2 } from './noise2';
import { rectDistance } from './terrainPatches';
import { treeGeometry, type TreeDetail, type TreeKind } from './treeModels';
import type { Land } from './worldHeight';

/** Floats per tree in a chunk's list: x, y, z, height, rotation, kind (0 conifer, 1 broadleaf, 2 dead), tint. */
export const TREE_STRIDE = 7;
const SLOPE_STEP = 1.5; // m, for the ground normal under a tree
const CAPACITY_MARGIN = 1.3;
const KINDS: TreeKind[] = ['conifer', 'broadleaf', 'dead'];
const AREA_SALT = 7; // hash offsets for the area pick and the dead-tree roll
const DEAD_SALT = 8;
const DETAILS: TreeDetail[] = ['near', 'far'];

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
      out.push(x, y - t.Sink, z, h, rot, kind, tint);
    }
  }
  return new Float32Array(out);
}

export class WorldTrees {
  readonly group = new THREE.Group();
  private chunks = new Map<string, Float32Array>();
  /** [kind][detail] */
  private meshes: THREE.InstancedMesh[][];
  private near: number;
  private cull: number;
  private density: number;
  private last: { x: number; z: number } | null = null;

  constructor(
    private t: WorldTreeTuning,
    private greenwood: AreaTreeTuning,
    private land: Land,
    private grid: WorldGrid,
    quality: QualityLevel,
    private shadows: boolean,
    private keepClear: ClearSpot[] = [],
  ) {
    this.near = t.NearDistance[quality];
    this.cull = t.CullDistance[quality];
    this.density = t.Density[quality];
    const perArea = (t.Chance * this.density) / (t.Spacing * t.Spacing);
    const material = sceneryTreeMaterial();
    this.meshes = KINDS.map((kind) =>
      DETAILS.map((detail) => {
        const radius = detail === 'near' ? this.near : this.cull;
        const capacity = Math.ceil(Math.PI * radius * radius * perArea * CAPACITY_MARGIN);
        const mesh = new THREE.InstancedMesh(treeGeometry(kind, detail, t), material, capacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.setColorAt(0, new THREE.Color(1, 1, 1)); // creates the per-tree tint buffer
        mesh.count = 0;
        mesh.castShadow = false; // setShadows
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      }),
    );
  }

  /** Near trees cast shadows only while the shadow box is out in the open world: on the clearing the
   *  low sun would put the whole clearing in their shade. */
  setShadows(on: boolean): void {
    for (const row of this.meshes) row[0].castShadow = on && this.shadows;
  }

  /** Trees drawn now, for tests. */
  get count(): number {
    return this.meshes.flat().reduce((n, m) => n + m.count, 0);
  }

  private chunkTrees(x0: number, z0: number): Float32Array {
    const key = `${x0}:${z0}`;
    let list = this.chunks.get(key);
    if (!list) {
      list = scatterTrees(this.t, this.greenwood, this.land, x0, z0, this.grid.chunk, this.density, this.keepClear);
      this.chunks.set(key, list);
    }
    return list;
  }

  /** Every tree standing inside the rectangle (x, ground y, z, height, kind 0 conifer / 1 broadleaf / 2 dead). */
  treesIn(minX: number, maxX: number, minZ: number, maxZ: number): { x: number; z: number; height: number; kind: number }[] {
    const c = this.grid.chunk;
    const h = this.grid.coreHalf;
    const first = (v: number) => Math.floor((v + h) / c) * c - h;
    const out: { x: number; z: number; height: number; kind: number }[] = [];
    for (let z0 = first(minZ); z0 <= maxZ; z0 += c) {
      for (let x0 = first(minX); x0 <= maxX; x0 += c) {
        const list = this.chunkTrees(x0, z0);
        for (let k = 0; k < list.length; k += TREE_STRIDE) {
          const x = list[k];
          const z = list[k + 2];
          if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) out.push({ x, z, height: list[k + 3], kind: list[k + 5] });
        }
      }
    }
    return out;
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
    for (const mesh of this.meshes.flat()) mesh.count = 0;
    const c = this.grid.chunk;
    const first = (v: number) => Math.floor((v - this.cull + this.grid.coreHalf) / c) * c - this.grid.coreHalf;
    for (let z0 = first(camZ); z0 <= camZ + this.cull; z0 += c) {
      for (let x0 = first(camX); x0 <= camX + this.cull; x0 += c) {
        if (rectDistance(camX, camZ, x0, z0, c) > this.cull) continue;
        const list = this.chunkTrees(x0, z0);
        for (let k = 0; k < list.length; k += TREE_STRIDE) {
          const d = Math.hypot(list[k] - camX, list[k + 2] - camZ);
          if (d > this.cull) continue;
          const mesh = this.meshes[list[k + 5]][d < this.near ? 0 : 1];
          if (mesh.count >= mesh.instanceMatrix.count) continue;
          const h = list[k + 3];
          m.compose(pos.set(list[k], list[k + 1], list[k + 2]), q.setFromAxisAngle(up, list[k + 4]), scale.set(h, h, h));
          mesh.setMatrixAt(mesh.count, m);
          mesh.setColorAt(mesh.count, tint.setScalar(list[k + 6]));
          mesh.count++;
        }
      }
    }
    for (const mesh of this.meshes.flat()) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
