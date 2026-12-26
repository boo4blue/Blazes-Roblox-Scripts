// The areas' decor: boulders, mire reeds, glowing Glowdeep crystals and the Elder Grove's giant trees
// are scattered per terrain chunk (seeded, so always the same) by the rules of the area each spot
// falls in, then drawn near the camera with one instanced mesh per kind, gathered again after the
// camera moves Trees.RebuildStep m. Silk strands across every ravine and the Glowdeep cave mouth are
// built once. Numbers in worldTuning.json (Decor, Greenwood.Decor, Areas[].Decor).
import * as THREE from 'three';
import { FoliageWind, TreeGroundShadow, type QualityLevel } from '../../config/webTuning';
import { TreeGroundShadows } from './treeGroundShadow';
import type { AreaDecorTuning, DecorKindTuning, Rgb, WorldGrid, WorldTuning } from '../../data/worldTypes';
import { createMaterial, rockMaterial, sharedMaterial } from '../../render/materials';
import { areaDistance, areaWeights, pickArea, ravineCentre, ravineHalfWidth, rockColor, type Area } from './areas';
import { boulderGeometry, caveMouthGeometry, crystalGeometry, giantGeometry, reedGeometry, strandGeometry, webGeometry } from './areaDecorModels';
import { hash2 } from './noise2';
import { rectDistance } from './terrainPatches';
import type { Land } from './worldHeight';
import { leafyTreeMaterial } from './treeModels';

export type DecorKind = 'Boulders' | 'Reeds' | 'Crystals' | 'Giants';
export const DECOR_KINDS: DecorKind[] = ['Boulders', 'Reeds', 'Crystals', 'Giants'];
/** Floats per item: x, y, z, size, rotation, r, g, b (instance colour). */
export const DECOR_STRIDE = 8;
const SLOPE_STEP = 1.5; // m (also the ground slope under a giant, which its ground shadow tilts with)
const CAPACITY_MARGIN = 1.4;
const KIND_SALT: Record<DecorKind, number> = { Boulders: 0, Reeds: 20, Crystals: 40, Giants: 60 };
const STRAND_SALT = 80;
const WEB_SALT = 90;
const WEB_HEIGHT = 0.5; // the web's middle hangs half way down the ravine ...
const WEB_DEPTH = 0.45; // ... and reaches this fraction of its depth up and down
const GIANT_TINT: [number, number] = [0.85, 1.1];
const REED_TINT: [number, number] = [0.8, 1.15];
const CRYSTAL_SPREAD_MIN = 0.3; // crystals round the cave mouth start this fraction of Spread out
const UP = new THREE.Vector3(0, 1, 0);

const slopeNy = (land: Land, x: number, z: number): number => {
  const gx = (land.height(x + SLOPE_STEP, z) - land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
  const gz = (land.height(x, z + SLOPE_STEP) - land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
  return 1 / Math.hypot(gx, 1, gz);
};

/**
 * The items of one decor kind whose jittered cells start inside [x0, x0 + size)², as DECOR_STRIDE
 * floats each. Decor uses the same ring as the trees (Trees.Inner..Outer).
 */
export function scatterDecor(
  t: WorldTuning,
  kind: DecorKind,
  land: Land,
  x0: number,
  z0: number,
  size: number,
  density: number,
): Float32Array {
  const k: DecorKindTuning = t.Decor[kind];
  const seed = t.Decor.Seed + KIND_SALT[kind];
  const s = k.Spacing;
  const out: number[] = [];
  const weights = new Array<number>(land.areas.length).fill(0);
  const rgb: Rgb = [0, 0, 0];
  const i0 = Math.ceil(x0 / s);
  const i1 = Math.ceil((x0 + size) / s);
  const j0 = Math.ceil(z0 / s);
  const j1 = Math.ceil((z0 + size) / s);
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const x = (i + hash2(i, j, seed + 1)) * s;
      const z = (j + hash2(i, j, seed + 2)) * s;
      const r = Math.hypot(x, z);
      if (r < t.Trees.Inner || r > t.Trees.Outer) continue;
      areaWeights(land.areas, x, z, weights);
      const picked = pickArea(weights, hash2(i, j, seed + 3));
      const rules: AreaDecorTuning = picked < 0 ? t.Greenwood.Decor : land.areas[picked].t.Decor;
      if (hash2(i, j, seed) >= rules[kind] * density) continue;
      if (k.MinNy > 0 && slopeNy(land, x, z) < k.MinNy) continue;
      const sz = k.Size[0] + (k.Size[1] - k.Size[0]) * hash2(i, j, seed + 4);
      const rot = hash2(i, j, seed + 5) * Math.PI * 2;
      const v = hash2(i, j, seed + 6);
      if (kind === 'Boulders') rockColor(t.Colors.Rock, land.areas, weights, rgb);
      else if (kind === 'Crystals') mixInto(t.Decor.Crystals.Colors[0], t.Decor.Crystals.Colors[1], v, rgb);
      else {
        const [a, b] = kind === 'Giants' ? GIANT_TINT : REED_TINT;
        rgb[0] = rgb[1] = rgb[2] = a + (b - a) * v;
      }
      out.push(x, land.height(x, z), z, sz, rot, rgb[0], rgb[1], rgb[2]);
    }
  }
  return new Float32Array(out);
}

function mixInto(a: Rgb, b: Rgb, t: number, out: Rgb): void {
  for (let c = 0; c < 3; c++) out[c] = a[c] + (b[c] - a[c]) * t;
}

/** Strand end points across every ravine area: [x0, y0, z0, x1, y1, z1] each. */
export function ravineStrands(t: WorldTuning, land: Land): number[][] {
  const st = t.Decor.Strands;
  const out: number[][] = [];
  for (const a of land.areas) {
    if (a.t.Shape.Kind !== 'ravine') continue;
    const toWorld = (lx: number, lz: number): [number, number] => [a.cx + lx * a.cos - lz * a.sin, a.cz + lx * a.sin + lz * a.cos];
    const length = a.rx * 0.8;
    const seed = t.Decor.Seed + STRAND_SALT + a.index;
    let n = 0;
    for (let lx = -length; lx <= length; lx += st.Spacing, n++) {
      for (let k = 0; k < 2; k++) {
        // One strand straight across, one slanting along the ravine.
        // Every strand slants a little; the second of each pair more, along the ravine.
        const slant = (hash2(n, k, seed) * 2 - 1) * st.Spacing * (k === 0 ? 0.4 : 1.5);
        const lx1 = lx + slant;
        const lx0 = lx + (hash2(n, k, seed + 3) - 0.5) * st.Spacing * 0.5;
        const [x0, z0] = toWorld(lx0, ravineCentre(a, lx0) - ravineHalfWidth(a, lx0) - st.Reach);
        const [x1, z1] = toWorld(lx1, ravineCentre(a, lx1) + ravineHalfWidth(a, lx1) + st.Reach);
        const drop = (u: number) => st.Drop[0] + (st.Drop[1] - st.Drop[0]) * u;
        out.push([x0, land.height(x0, z0) - drop(hash2(n, k, seed + 1)), z0, x1, land.height(x1, z1) - drop(hash2(n, k, seed + 2)), z1]);
      }
    }
  }
  return out;
}

/** A web across a ravine: its middle, the way its face points (unit x, z) and its radii across / up (m). */
export interface WebSpot {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  across: number;
  up: number;
}

/** The webs hung across every ravine area. */
export function ravineWebs(t: WorldTuning, land: Land): WebSpot[] {
  const wb = t.Decor.Webs;
  const out: WebSpot[] = [];
  for (const a of land.areas) {
    if (a.t.Shape.Kind !== 'ravine') continue;
    const seed = t.Decor.Seed + WEB_SALT + a.index;
    const toWorld = (lx: number, lz: number): [number, number] => [a.cx + lx * a.cos - lz * a.sin, a.cz + lx * a.sin + lz * a.cos];
    const length = a.rx * 0.7;
    let n = 0;
    for (let lx = -length; lx <= length; lx += wb.Spacing, n++) {
      if (hash2(n, 0, seed) >= wb.Chance) continue;
      const mid = ravineCentre(a, lx);
      const half = ravineHalfWidth(a, lx);
      const [x, z] = toWorld(lx, mid);
      const [rx0, rz0] = toWorld(lx, mid - half);
      const [rx1, rz1] = toWorld(lx, mid + half);
      const floor = land.height(x, z);
      const rim = (land.height(rx0, rz0) + land.height(rx1, rz1)) / 2;
      const depth = Math.max(0, rim - floor);
      // Faces along the ravine (so it spans across it), turned a little.
      const turn = ((hash2(n, 1, seed) * 2 - 1) * wb.Turn * Math.PI) / 180;
      const ax = Math.cos(turn) * a.cos - Math.sin(turn) * a.sin;
      const az = Math.sin(turn) * a.cos + Math.cos(turn) * a.sin;
      out.push({ x, y: floor + depth * WEB_HEIGHT, z, nx: ax, nz: az, across: half * wb.Fill, up: depth * WEB_DEPTH });
    }
  }
  return out;
}

/** Where the cave mouth stands and the way it faces (toward the clearing), or null without its area. */
export function caveMouthSpot(t: WorldTuning, areas: Area[]): { x: number; z: number; ux: number; uz: number } | null {
  const a = areas.find((it) => it.t.Id === t.Decor.CaveMouth.Area);
  if (!a) return null;
  const len = Math.hypot(a.cx, a.cz);
  const ux = -a.cx / len;
  const uz = -a.cz / len;
  // areaDistance grows linearly along a ray from the centre.
  const s = t.Decor.CaveMouth.At / areaDistance(a, a.cx + ux, a.cz + uz);
  return { x: a.cx + ux * s, z: a.cz + uz * s, ux, uz };
}

export class AreaDecor {
  readonly group = new THREE.Group();
  private chunks = new Map<string, Float32Array[]>();
  private meshes: THREE.InstancedMesh[];
  private cull: number[];
  private density: number;
  private last: { x: number; z: number } | null = null;
  /** Soft dark patches on the ground under the Elder Grove giants (like the forest trees'). */
  private giantShadows: TreeGroundShadows;
  /** Items left out of the drawing (broken boulders and giants, game/surface/sceneryBreaks.ts). */
  hidden: ((kind: DecorKind, x: number, z: number) => boolean) | null = null;

  constructor(
    private t: WorldTuning,
    private land: Land,
    private grid: WorldGrid,
    quality: QualityLevel,
    private shadows: boolean,
  ) {
    this.density = t.Trees.Density[quality];
    const geometry: Record<DecorKind, THREE.BufferGeometry> = {
      Boulders: boulderGeometry(1), // detail 1: enough facets for painted edges
      Reeds: reedGeometry(t.Decor),
      Crystals: crystalGeometry(),
      Giants: giantGeometry(t.Decor),
    };
    const material: Record<DecorKind, THREE.Material> = {
      Boulders: rockMaterial(),
      Reeds: createMaterial('foliage', false, true, FoliageWind.groundCoverScale, true).material, // stylised, like the grass
      Crystals: sharedMaterial('emissive'),
      Giants: leafyTreeMaterial(), // leaf cards only, like the scenery trees
    };
    // Capacity: the busiest area's density over the whole cull circle.
    const maxRule = (k: DecorKind) => Math.max(t.Greenwood.Decor[k], ...t.Areas.map((a) => a.Decor[k]));
    this.cull = DECOR_KINDS.map((k) => t.Decor[k].Cull[quality]);
    this.meshes = DECOR_KINDS.map((k, n) => {
      const cells = (Math.PI * this.cull[n] * this.cull[n]) / (t.Decor[k].Spacing * t.Decor[k].Spacing);
      const capacity = Math.max(1, Math.ceil(cells * maxRule(k) * this.density * CAPACITY_MARGIN));
      const mesh = new THREE.InstancedMesh(geometry[k], material[k], capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.receiveShadow = k !== 'Crystals';
      this.group.add(mesh);
      return mesh;
    });
    const giants = this.meshes[DECOR_KINDS.indexOf('Giants')];
    this.giantShadows = new TreeGroundShadows(giants.instanceMatrix.count);
    this.group.add(this.giantShadows.mesh);
    this.buildStrands();
    this.buildWebs();
    this.buildCaveMouth();
  }

  /** Boulders and giants cast shadows only while the shadow box is out in the open world (as trees). */
  setShadows(on: boolean): void {
    this.meshes[DECOR_KINDS.indexOf('Boulders')].castShadow = on && this.shadows;
    this.meshes[DECOR_KINDS.indexOf('Giants')].castShadow = on && this.shadows;
    this.giantShadows.setRealShadows(on && this.shadows);
  }

  /** Items drawn now per kind, for tests. */
  get counts(): Record<DecorKind, number> {
    const c = {} as Record<DecorKind, number>;
    DECOR_KINDS.forEach((k, n) => (c[k] = this.meshes[n].count));
    return c;
  }

  private chunkItems(x0: number, z0: number): Float32Array[] {
    const key = `${x0}:${z0}`;
    let lists = this.chunks.get(key);
    if (!lists) {
      lists = DECOR_KINDS.map((k) => scatterDecor(this.t, k, this.land, x0, z0, this.grid.chunk, this.density));
      this.chunks.set(key, lists);
    }
    return lists;
  }

  /** Regather on the next update (the hidden set changed). */
  refresh(): void {
    this.last = null;
  }

  /** Items of one kind standing in the rectangle: foot (x, y, z), scale, colour. */
  itemsIn(kind: DecorKind, minX: number, maxX: number, minZ: number, maxZ: number): { x: number; y: number; z: number; size: number; color: [number, number, number] }[] {
    const n = DECOR_KINDS.indexOf(kind);
    const s = this.t.Decor[kind].Spacing;
    const c = this.grid.chunk;
    const h = this.grid.coreHalf;
    // An item belongs to the chunk its jittered cell starts in: up to one Spacing before its spot.
    const first = (v: number) => Math.floor((v - s + h) / c) * c - h;
    const out: { x: number; y: number; z: number; size: number; color: [number, number, number] }[] = [];
    for (let z0 = first(minZ); z0 <= maxZ; z0 += c) {
      for (let x0 = first(minX); x0 <= maxX; x0 += c) {
        const list = this.chunkItems(x0, z0)[n];
        for (let k = 0; k < list.length; k += DECOR_STRIDE) {
          const x = list[k];
          const z = list[k + 2];
          if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) out.push({ x, y: list[k + 1], z, size: list[k + 3], color: [list[k + 5], list[k + 6], list[k + 7]] });
        }
      }
    }
    return out;
  }

  /** A stand-alone copy of the item at (x, z), in a group whose origin is its foot (it can be tipped over about
   *  it). Null if none stands there. Shares geometry and material: remove it, never dispose it. */
  model(kind: DecorKind, x: number, z: number): THREE.Group | null {
    const n = DECOR_KINDS.indexOf(kind);
    const s = this.t.Decor[kind].Spacing;
    const c = this.grid.chunk;
    const h = this.grid.coreHalf;
    const first = (v: number) => Math.floor((v - s + h) / c) * c - h;
    for (let z0 = first(z); z0 <= z; z0 += c) {
      for (let x0 = first(x); x0 <= x; x0 += c) {
        const list = this.chunkItems(x0, z0)[n];
        for (let k = 0; k < list.length; k += DECOR_STRIDE) {
          if (Math.abs(list[k] - x) > 0.01 || Math.abs(list[k + 2] - z) > 0.01) continue;
          const src = this.meshes[n];
          const sz = list[k + 3];
          const rot = list[k + 4];
          const squash = this.t.Decor.Boulders.Squash;
          const sy = n === 0 ? sz * (squash[0] + (squash[1] - squash[0]) * ((rot / (Math.PI * 2)) % 1)) : sz;
          const one = new THREE.InstancedMesh(src.geometry, src.material, 1);
          one.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromAxisAngle(UP, rot), new THREE.Vector3(sz, sy, sz)));
          one.setColorAt(0, new THREE.Color(list[k + 5], list[k + 6], list[k + 7]));
          one.frustumCulled = false;
          const group = new THREE.Group();
          group.position.set(list[k], list[k + 1], list[k + 2]);
          group.add(one);
          return group;
        }
      }
    }
    return null;
  }

  update(camX: number, camZ: number, force = false): void {
    if (!force && this.last && Math.hypot(camX - this.last.x, camZ - this.last.z) < this.t.Trees.RebuildStep) return;
    this.last = { x: camX, z: camZ };
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    for (const mesh of this.meshes) mesh.count = 0;
    this.giantShadows.begin();
    const giantKind = DECOR_KINDS.indexOf('Giants');
    const far = Math.max(...this.cull);
    const c = this.grid.chunk;
    const first = (v: number) => Math.floor((v - far + this.grid.coreHalf) / c) * c - this.grid.coreHalf;
    const squash = this.t.Decor.Boulders.Squash;
    for (let z0 = first(camZ); z0 <= camZ + far; z0 += c) {
      for (let x0 = first(camX); x0 <= camX + far; x0 += c) {
        const chunkDist = rectDistance(camX, camZ, x0, z0, c);
        if (chunkDist > far) continue;
        const lists = this.chunkItems(x0, z0);
        for (let n = 0; n < DECOR_KINDS.length; n++) {
          const cull = this.cull[n];
          if (chunkDist > cull) continue;
          const list = lists[n];
          const mesh = this.meshes[n];
          for (let k = 0; k < list.length; k += DECOR_STRIDE) {
            if (Math.hypot(list[k] - camX, list[k + 2] - camZ) > cull) continue;
            if (mesh.count >= mesh.instanceMatrix.count) break;
            if (this.hidden?.(DECOR_KINDS[n], list[k], list[k + 2])) continue;
            const sz = list[k + 3];
            const rot = list[k + 4];
            // Boulders get a flatter or rounder shape per rock (from the rotation's hash).
            const sy = n === 0 ? sz * (squash[0] + (squash[1] - squash[0]) * ((rot / (Math.PI * 2)) % 1)) : sz;
            m.compose(pos.set(list[k], list[k + 1], list[k + 2]), q.setFromAxisAngle(UP, rot), scale.set(sz, sy, sz));
            mesh.setMatrixAt(mesh.count, m);
            mesh.setColorAt(mesh.count, colour.setRGB(list[k + 5], list[k + 6], list[k + 7]));
            mesh.count++;
            if (n === giantKind) {
              const x = list[k];
              const z = list[k + 2];
              const gx = (this.land.height(x + SLOPE_STEP, z) - this.land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
              const gz = (this.land.height(x, z + SLOPE_STEP) - this.land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
              this.giantShadows.add(x, this.land.height(x, z), z, sz * TreeGroundShadow.giantRadius, gx, gz);
            }
          }
        }
      }
    }
    this.giantShadows.end();
    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  private buildStrands(): void {
    const strands = ravineStrands(this.t, this.land);
    if (strands.length === 0) return;
    const st = this.t.Decor.Strands;
    const mesh = new THREE.InstancedMesh(strandGeometry(), sharedMaterial('emissive'), strands.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color(...st.Color);
    strands.forEach((s, i) => {
      a.set(s[0], s[1], s[2]);
      b.set(s[3], s[4], s[5]);
      dir.subVectors(b, a);
      const len = dir.length();
      q.setFromUnitVectors(UP, dir.normalize());
      m.compose(a, q, scale.set(st.Radius, len, st.Radius));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, colour);
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  private buildWebs(): void {
    const webs = ravineWebs(this.t, this.land);
    if (webs.length === 0) return;
    const mesh = new THREE.InstancedMesh(webGeometry(this.t.Decor), sharedMaterial('foliage'), webs.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    webs.forEach((w, i) => {
      q.setFromAxisAngle(UP, Math.atan2(w.nx, w.nz)); // the model's face (+z) along the ravine
      m.compose(pos.set(w.x, w.y, w.z), q, scale.set(w.across, w.up, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildCaveMouth(): void {
    const spot = caveMouthSpot(this.t, this.land.areas);
    if (!spot) return;
    const c = this.t.Decor.CaveMouth;
    const { rock, opening } = caveMouthGeometry(this.t.Decor);
    const root = new THREE.Group();
    root.position.set(spot.x, this.land.height(spot.x, spot.z), spot.z);
    root.rotation.y = Math.atan2(spot.ux, spot.uz); // the model faces +z: turn it toward the clearing
    const rockMesh = new THREE.Mesh(rock, rockMaterial());
    rockMesh.castShadow = this.shadows;
    rockMesh.receiveShadow = true;
    root.add(rockMesh, new THREE.Mesh(opening, sharedMaterial('emissive')));
    this.group.add(root);

    // Glowing crystals scattered in front of the opening.
    if (c.Crystals === 0) return;
    const crystals = new THREE.InstancedMesh(crystalGeometry(), sharedMaterial('emissive'), c.Crystals);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const k = this.t.Decor.Crystals;
    const seed = this.t.Decor.Seed + STRAND_SALT + 50;
    for (let i = 0; i < c.Crystals; i++) {
      // Half circle in front (toward the clearing) of the mouth.
      const ang = (hash2(i, 0, seed) - 0.5) * Math.PI;
      const r = c.Spread * (CRYSTAL_SPREAD_MIN + (1 - CRYSTAL_SPREAD_MIN) * hash2(i, 1, seed));
      const fx = spot.ux * Math.cos(ang) - spot.uz * Math.sin(ang);
      const fz = spot.ux * Math.sin(ang) + spot.uz * Math.cos(ang);
      const x = spot.x + fx * r;
      const z = spot.z + fz * r;
      const sz = k.Size[0] + (k.Size[1] - k.Size[0]) * hash2(i, 2, seed);
      m.compose(pos.set(x, this.land.height(x, z), z), q.setFromAxisAngle(UP, hash2(i, 3, seed) * Math.PI * 2), scale.set(sz, sz, sz));
      crystals.setMatrixAt(i, m);
      const v = hash2(i, 4, seed);
      crystals.setColorAt(i, colour.setRGB(...k.Colors[0]).lerp(new THREE.Color(...k.Colors[1]), v));
    }
    crystals.computeBoundingSphere();
    this.group.add(crystals);
  }
}
