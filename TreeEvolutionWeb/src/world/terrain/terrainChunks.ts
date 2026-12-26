// Draws the open-world terrain around the core square: every tile's far mesh is built at start, the
// tile under the camera is swapped for its chunks once they are built (a few per frame, nearest first),
// and chunk meshes no longer needed are kept for a while, then freed. Which patches and their meshes
// come from terrainPatches.ts; numbers from worldTuning.json (Grid).
import * as THREE from 'three';
import type { WorldGrid, WorldGridTuning } from '../../data/worldTypes';
import { groundGrassMaterial } from '../../render/groundGrassLook';
import type { Land } from './worldHeight';
import { buildPatch, buildSquareSkirt, chunkKey, selectPatches, skirtDepth, type PatchArrays, type PatchSpec } from './terrainPatches';

const CORE_SKIRT_CELL = 1; // m, the core terrain's own vertex spacing

interface ChunkEntry {
  mesh: THREE.Mesh;
  used: number; // frame it was last drawn
}

function toMesh(a: PatchArrays): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(a.colors, 3));
  g.setIndex(new THREE.BufferAttribute(a.indices, 1));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, groundGrassMaterial()); // the ground painted as grass
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export class TerrainChunks {
  readonly group = new THREE.Group();
  private tiles = new Map<string, THREE.Mesh>();
  private chunks = new Map<string, ChunkEntry>();
  private frame = 0;

  constructor(
    private grid: WorldGrid,
    private g: WorldGridTuning,
    private land: Land,
    private view: number,
  ) {
    const color = land.color;
    // The core terrain has no skirt of its own: one around it hides cracks against coarser chunks.
    this.group.add(toMesh(buildSquareSkirt(grid.coreHalf, CORE_SKIRT_CELL, land.height, color, skirtDepth(g, g.MidCell))));
    for (const v of selectPatches(grid, g, 0, 0, Infinity)) {
      const mesh = toMesh(buildPatch(v.tile, land.height, color, skirtDepth(g, v.tile.cell)));
      mesh.visible = false;
      this.tiles.set(v.tile.key, mesh);
      this.group.add(mesh);
    }
  }

  setView(metres: number): void {
    this.view = metres;
  }

  /** Meshes built so far (tiles + chunks), for tests. */
  get counts(): { tiles: number; chunks: number; visibleChunks: number } {
    let visibleChunks = 0;
    for (const c of this.chunks.values()) if (c.mesh.visible) visibleChunks++;
    return { tiles: this.tiles.size, chunks: this.chunks.size, visibleChunks };
  }

  private build(p: PatchSpec): void {
    const mesh = toMesh(buildPatch(p, this.land.height, this.land.color, skirtDepth(this.g, p.cell)));
    this.chunks.set(p.key, { mesh, used: this.frame });
    this.group.add(mesh);
  }

  /** The built chunk for p: its own detail if ready, else the other one. */
  private ready(p: PatchSpec): ChunkEntry | undefined {
    const other = p.cell === this.g.FineCell ? this.g.MidCell : this.g.FineCell;
    return this.chunks.get(p.key) ?? this.chunks.get(chunkKey(p.x0, p.z0, other));
  }

  /** Call every frame with the camera's position; builds at most `maxBuilds` chunks. */
  update(camX: number, camZ: number, maxBuilds = this.g.BuildsPerFrame): void {
    this.frame++;
    const views = selectPatches(this.grid, this.g, camX, camZ, this.view);
    const wanted = views.flatMap((v) => v.chunks ?? []).sort((a, b) => a.dist - b.dist);
    let built = 0;
    // A split tile needs every chunk at some detail first, so chunks with no version at all go first.
    for (const pass of [0, 1]) {
      for (const p of wanted) {
        if (built >= maxBuilds) break;
        if (this.chunks.has(p.key) || (pass === 0 && this.ready(p))) continue;
        this.build(p);
        built++;
      }
    }
    for (const m of this.tiles.values()) m.visible = false;
    for (const c of this.chunks.values()) c.mesh.visible = false;
    for (const v of views) {
      const parts = v.chunks?.map((p) => this.ready(p));
      if (parts && parts.every((e) => e)) {
        for (const e of parts as ChunkEntry[]) {
          e.mesh.visible = true;
          e.used = this.frame;
        }
      } else {
        this.tiles.get(v.tile.key)!.visible = true;
      }
    }
    this.evict();
  }

  private evict(): void {
    const idle = [...this.chunks.entries()].filter(([, e]) => !e.mesh.visible);
    if (idle.length <= this.g.KeepChunks) return;
    idle.sort((a, b) => a[1].used - b[1].used);
    for (const [key, e] of idle.slice(0, idle.length - this.g.KeepChunks)) {
      this.group.remove(e.mesh);
      e.mesh.geometry.dispose();
      this.chunks.delete(key);
    }
  }
}
