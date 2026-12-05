// Loads tree_core.wasm (TreeCore C++ compiled by wasm/build.sh) and exposes its content
// generators. Converts Unreal space (X forward, Y right, Z up, cm) to three.js space
// (metres, Y up): three = (ueX, ueZ, ueY) / 100. That swap mirrors the space, which also turns
// Unreal's clockwise front faces into three.js's counter-clockwise ones, so indices are used as-is.

import type { MaterialKind } from '../render/materials';
export const UE_TO_M = 0.01;

export interface MeshArrays {
  positions: Float32Array; // three.js space, metres
  normals: Float32Array;
  colors: Float32Array; // linear RGB
  windWeight: Float32Array; // vertex colour alpha (foliage sway weight)
  indices: Uint32Array;
}

export const SLOT = { surface: 0, foliage: 1, emissive: 2, water: 3, wingLeft: 4, wingRight: 5 } as const;

/** Order must match te_layout_set in wasm/web_api.cpp. */
export const LAYOUT_KEYS = [
  'Seed', 'TerrainHalfExtent', 'TerrainCellSize', 'ClearingRadius', 'EdgeRise', 'NoiseAmplitude',
  'SaplingKeepOut', 'InnerPropRadius', 'EdgePropMin', 'EdgePropMax', 'ForestInnerRadius', 'ForestOuterRadius',
  'PondRadius', 'SpringRadius', 'Sunpetals', 'Dewferns', 'Thornberries', 'Glowcaps', 'Puffballs',
  'MossyBoulders', 'VeinedBoulders', 'Crystals', 'FallenLogs', 'SeedPods', 'LeyMotes', 'Hares', 'Glowmoths',
  'GrassClumps', 'TinyFlowerPatches', 'Pebbles', 'SmallFerns', 'BroadleafTrees', 'ConiferTrees',
] as const;
export type LayoutKey = (typeof LAYOUT_KEYS)[number];

/** Must match TreeCore::PropKind order. */
export const PROP_KINDS = [
  'Sunpetal', 'Dewfern', 'Thornberry', 'Glowcap', 'Puffball', 'MossyBoulder', 'VeinedBoulder', 'Crystal',
  'Pond', 'Spring', 'FallenLog', 'SeedPod', 'LeyMote', 'Hare', 'Glowmoth',
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

/** Must match TreeCore::PropDefinitionId. */
export const PROP_DEFINITION_IDS: Record<PropKind, string> = {
  Sunpetal: 'plant_sunpetal', Dewfern: 'plant_dewfern', Thornberry: 'plant_thornberry', Glowcap: 'mushroom_glowcap',
  Puffball: 'mushroom_puffball', MossyBoulder: 'rock_mossy', VeinedBoulder: 'rock_veined', Crystal: 'crystal_azure',
  Pond: 'water_pond', Spring: 'water_spring', FallenLog: 'log_fallen', SeedPod: 'seed_windborne',
  LeyMote: 'resource_leymote', Hare: 'animal_hare', Glowmoth: 'animal_glowmoth',
};

export const isCreature = (k: PropKind) => k === 'Hare' || k === 'Glowmoth';

export interface Placement {
  index: number;
  kind: PropKind;
  /** three.js space, metres. */
  position: [number, number, number];
  /** three.js rotation.y (Unreal yaw is the negated angle around the up axis after the swap). */
  rotationY: number;
  radius: number; // metres
  seed: number;
}

export interface PropMeshes {
  slots: (MeshArrays | null)[];
  selectCenter: [number, number, number]; // local, three space
  selectRadius: number;
  /** Web models (world/areaLife): a material per slot instead of the slot's usual one. */
  materials?: (MaterialKind | undefined)[];
}

interface Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  te_scratch(): number;
  te_slot_vertex_count(slot: number): number;
  te_slot_index_count(slot: number): number;
  te_slot_vertices(slot: number): number;
  te_slot_indices(slot: number): number;
  te_layout_set(key: number, value: number): void;
  te_layout_generate(): number;
  te_layout_prop(i: number): number;
  te_layout_decor_count(): number;
  te_layout_pond_count(): number;
  te_layout_pond(i: number): number;
  te_terrain_height(x: number, y: number): number;
  te_terrain_build(): number;
  te_chunks_build(size: number, cull: number, sectors: number, lowDetail: number): number;
  te_chunk_select(i: number): number;
  te_chunks_free(): void;
  te_prop_build(i: number, minSelectRadius: number): number;
  te_sapling_build(h: number, r: number, branches: number, roots: number, seed: number): number;
  te_icon_select(id: number): number;
  te_icon_stroke_points(s: number): number;
  te_icon_stroke_closed(s: number): number;
  te_icon_stroke_data(s: number): number;
}

const FLOATS_PER_VERTEX = 10;

// Minimal WASI: TreeCore never does I/O; these only satisfy libc's stdio references.
const WASI_ERRNO_BADF = 8;
const wasiStubs = {
  fd_close: () => 0,
  fd_seek: () => WASI_ERRNO_BADF,
  fd_write: () => WASI_ERRNO_BADF,
};

export class TreeCoreWasm {
  private constructor(private x: Exports) {}

  static async load(bytes: BufferSource): Promise<TreeCoreWasm> {
    const { instance } = await WebAssembly.instantiate(bytes, { wasi_snapshot_preview1: wasiStubs });
    const exports = instance.exports as unknown as Exports;
    exports._initialize();
    return new TreeCoreWasm(exports);
  }

  private f32(ptr: number, count: number): Float32Array {
    return new Float32Array(this.x.memory.buffer, ptr, count);
  }

  private scratch(count: number): Float32Array {
    return this.f32(this.x.te_scratch(), count).slice();
  }

  private readSlot(slot: number): MeshArrays | null {
    const vCount = this.x.te_slot_vertex_count(slot);
    const iCount = this.x.te_slot_index_count(slot);
    if (vCount === 0 || iCount === 0) return null;
    const v = this.f32(this.x.te_slot_vertices(slot), vCount * FLOATS_PER_VERTEX);
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const colors = new Float32Array(vCount * 3);
    const windWeight = new Float32Array(vCount);
    for (let i = 0; i < vCount; i++) {
      const s = i * FLOATS_PER_VERTEX;
      positions[i * 3] = v[s] * UE_TO_M;
      positions[i * 3 + 1] = v[s + 2] * UE_TO_M;
      positions[i * 3 + 2] = v[s + 1] * UE_TO_M;
      normals[i * 3] = v[s + 3];
      normals[i * 3 + 1] = v[s + 5];
      normals[i * 3 + 2] = v[s + 4];
      colors[i * 3] = v[s + 6];
      colors[i * 3 + 1] = v[s + 7];
      colors[i * 3 + 2] = v[s + 8];
      windWeight[i] = v[s + 9];
    }
    const indices = new Uint32Array(this.x.memory.buffer, this.x.te_slot_indices(slot), iCount).slice();
    return { positions, normals, colors, windWeight, indices };
  }

  private readSlots(count: number): (MeshArrays | null)[] {
    const out: (MeshArrays | null)[] = [];
    for (let s = 0; s < count; s++) out.push(this.readSlot(s));
    return out;
  }

  /** Values in Unreal units (cm), exactly as in TreeTuning.json's World section. */
  generateLayout(values: Record<LayoutKey, number>): Placement[] {
    LAYOUT_KEYS.forEach((key, i) => this.x.te_layout_set(i, values[key]));
    const count = this.x.te_layout_generate();
    const out: Placement[] = [];
    for (let i = 0; i < count; i++) {
      const seed = this.x.te_layout_prop(i) >>> 0;
      const s = this.scratch(6);
      out.push({
        index: i,
        kind: PROP_KINDS[s[0]],
        position: [s[1] * UE_TO_M, s[3] * UE_TO_M, s[2] * UE_TO_M],
        rotationY: -s[4],
        radius: s[5] * UE_TO_M,
        seed,
      });
    }
    return out;
  }

  decorCount(): number {
    return this.x.te_layout_decor_count();
  }

  /** Pond water discs in three.js space (metres): centre x, z and radius. */
  ponds(): { x: number; z: number; radius: number }[] {
    const out: { x: number; z: number; radius: number }[] = [];
    const n = this.x.te_layout_pond_count();
    for (let i = 0; i < n; i++) {
      this.x.te_layout_pond(i);
      const s = this.scratch(3);
      out.push({ x: s[0] * UE_TO_M, z: s[1] * UE_TO_M, radius: s[2] * UE_TO_M });
    }
    return out;
  }

  /** Ground height (metres) at a three.js (x, z) position. */
  groundHeight(x: number, z: number): number {
    return this.x.te_terrain_height(x / UE_TO_M, z / UE_TO_M) * UE_TO_M;
  }

  buildTerrain(): MeshArrays | null {
    this.x.te_terrain_build();
    return this.readSlot(SLOT.surface);
  }

  /** Builds the merged decor chunks; read them one by one with readChunk, then freeChunks. */
  buildChunks(smallChunkSizeCm: number, smallCullCm: number, treeSectors: number, treeLowDetailCm: number): number {
    return this.x.te_chunks_build(smallChunkSizeCm, smallCullCm, treeSectors, treeLowDetailCm);
  }

  readChunk(i: number): { origin: [number, number, number]; cullDistance: number; surface: MeshArrays | null; foliage: MeshArrays | null } {
    this.x.te_chunk_select(i);
    const s = this.scratch(4);
    return {
      origin: [s[0] * UE_TO_M, s[2] * UE_TO_M, s[1] * UE_TO_M],
      cullDistance: s[3] * UE_TO_M,
      surface: this.readSlot(SLOT.surface),
      foliage: this.readSlot(SLOT.foliage),
    };
  }

  freeChunks(): void {
    this.x.te_chunks_free();
  }

  buildProp(index: number, minSelectRadiusCm: number): PropMeshes {
    this.x.te_prop_build(index, minSelectRadiusCm);
    const s = this.scratch(4);
    return {
      slots: this.readSlots(6),
      selectCenter: [s[0] * UE_TO_M, s[2] * UE_TO_M, s[1] * UE_TO_M],
      selectRadius: s[3] * UE_TO_M,
    };
  }

  buildSapling(heightCm: number, trunkRadiusCm: number, branches: number, roots: number, seed: number) {
    this.x.te_sapling_build(heightCm, trunkRadiusCm, branches, roots, seed >>> 0);
    const s = this.scratch(3);
    return {
      bark: this.readSlot(0),
      leaves: this.readSlot(1),
      crownTop: [s[0] * UE_TO_M, s[2] * UE_TO_M, s[1] * UE_TO_M] as [number, number, number],
    };
  }

  /** Icon strokes in 0..1 coordinates, Y down. id = index in ICON_IDS (ui/icons.ts). */
  iconStrokes(id: number): { points: number[]; closed: boolean }[] {
    const n = this.x.te_icon_select(id);
    const out: { points: number[]; closed: boolean }[] = [];
    for (let s = 0; s < n; s++) {
      const count = this.x.te_icon_stroke_points(s);
      out.push({ points: Array.from(this.f32(this.x.te_icon_stroke_data(s), count * 2)), closed: this.x.te_icon_stroke_closed(s) === 1 });
    }
    return out;
  }
}
