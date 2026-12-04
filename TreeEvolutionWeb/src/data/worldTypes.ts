// The open world around the clearing (web only): terrain grid and levels of detail, the land's shape,
// ground colours, how far creatures may walk, shadows that follow the view and the Greenwood trees.
// Every number lives in worldTuning.json. The clearing itself (the core terrain square, its props and
// forest wall) still comes from tuning.json / the C++ core and is not changed here.
import raw from './worldTuning.json';
import tuning from './tuning.json';
import type { QualityLevel } from '../config/webTuning';
import { UE_TO_M } from '../wasm/coreBridge';

export type Rgb = [number, number, number];

export interface WorldGridTuning {
  /** Terrain chunks per tile side (odd, so the core square is the middle chunk of the centre tile). */
  ChunksPerTile: number;
  /** Tiles on each side of the centre tile. */
  TileRings: number;
  /** m between terrain vertices: a chunk near the camera, other chunks of a split tile, a whole tile. */
  FineCell: number;
  MidCell: number;
  FarCell: number;
  /** m from the camera to a chunk's edge for FineCell. */
  FineWithin: number;
  /** m from the camera to a tile's edge to split it into chunks. */
  SplitWithin: number;
  /** m a patch's edge skirt hangs down: SkirtBase + SkirtPerCell × cell (hides cracks between detail levels). */
  SkirtBase: number;
  SkirtPerCell: number;
  BuildsPerFrame: number;
  /** Chunk meshes kept after they are no longer needed (tiles are always kept). */
  KeepChunks: number;
}

export interface WorldShapeTuning {
  /** m from the centre: the land rises out of the hollow between these. */
  HollowStart: number;
  HollowEnd: number;
  HollowRise: number;
  /** Extra rise on the east and west sides (the canyon walls), × HollowRise. */
  WallBoost: number;
  HillsAmplitude: number;
  HillsWavelength: number;
  HillsOctaves: number;
  DetailAmplitude: number;
  DetailWavelength: number;
  DetailOctaves: number;
  /** m from the centre: the border mountains rise between these. */
  BorderStart: number;
  BorderEnd: number;
  BorderHeight: number;
  BorderRidge: number;
  BorderRidgeWavelength: number;
  Seed: number;
}

export interface WorldColorTuning {
  Floor: Rgb;
  Moss: Rgb;
  Meadow: Rgb;
  Rock: Rgb;
  Snow: Rgb;
  /** m across the floor / moss patches. Meadow grass grows in the glades (Trees.GladeBelow). */
  PatchWavelength: number;
  /** Up component of the ground normal: rock starts below RockFromNy, full below RockFullNy. */
  RockFromNy: number;
  RockFullNy: number;
  SnowFrom: number;
  SnowFull: number;
  SnowMinNy: number;
}

export interface WorldTreeTuning {
  Seed: number;
  Inner: number;
  Outer: number;
  /** m: one tree at most per Spacing × Spacing cell (jittered). */
  Spacing: number;
  Chance: number;
  ConiferShare: number;
  /** No trees where the ground normal's up component is below this (cliffs). */
  MinNy: number;
  /** No trees above this height (m). */
  TreeLine: number;
  /** Open glades where this noise (−1..1) is below GladeBelow. */
  GladeWavelength: number;
  GladeBelow: number;
  ConiferHeight: [number, number];
  BroadleafHeight: [number, number];
  /** m: detailed model closer than this, simple model up to CullDistance. */
  NearDistance: Record<QualityLevel, number>;
  CullDistance: Record<QualityLevel, number>;
  /** Fraction of trees kept. */
  Density: Record<QualityLevel, number>;
  /** m the camera moves before the visible trees are gathered again. */
  RebuildStep: number;
  WindWeight: number;
  TrunkColor: Rgb;
  /** Foliage colour at the bottom and the top of the crown. */
  ConiferColors: [Rgb, Rgb];
  BroadleafColors: [Rgb, Rgb];
  /** Each tree's colour is multiplied by a random value in this range. */
  Tint: [number, number];
  /** m a trunk's base goes below the ground (so it never floats on a slope). */
  Sink: number;
}

export interface WorldTuning {
  Grid: WorldGridTuning;
  Shape: WorldShapeTuning;
  Colors: WorldColorTuning;
  /** How far a creature the player drives may go and how steep it may climb. */
  Walk: { Radius: number; MaxSlopeDeg: number };
  /** The sun's shadow box stays on the clearing until the camera is FollowBeyond m out, then follows
   *  it in Snap m steps. */
  Shadows: { FollowBeyond: number; Snap: number };
  Trees: WorldTreeTuning;
}

/** Derived sizes (m). The core square is one chunk, centred on the origin. */
export interface WorldGrid {
  coreHalf: number;
  chunk: number;
  tile: number;
  /** Half the side of the whole terrain. */
  half: number;
}

export function worldGrid(t: WorldTuning, coreHalf: number): WorldGrid {
  const chunk = coreHalf * 2;
  const tile = chunk * t.Grid.ChunksPerTile;
  return { coreHalf, chunk, tile, half: tile * (t.Grid.TileRings + 0.5) };
}

const QUALITIES: QualityLevel[] = ['high', 'medium', 'low'];

export function validateWorldTuning(t: WorldTuning, coreHalf: number): WorldTuning {
  const fail = (m: string): never => {
    throw new Error(`worldTuning.json: ${m}`);
  };
  const g = t.Grid;
  const grid = worldGrid(t, coreHalf);
  const divides = (size: number, cell: number) => Math.abs(size / cell - Math.round(size / cell)) < 1e-6;
  if (!(Number.isInteger(g.ChunksPerTile) && g.ChunksPerTile % 2 === 1)) fail('Grid.ChunksPerTile must be odd');
  if (!(Number.isInteger(g.TileRings) && g.TileRings >= 1)) fail('Grid.TileRings');
  for (const c of [g.FineCell, g.MidCell]) if (!(c > 0 && divides(grid.chunk, c))) fail(`Grid: cell ${c} must divide the chunk (${grid.chunk} m)`);
  if (!(g.FarCell > 0 && divides(grid.chunk, g.FarCell))) fail(`Grid.FarCell must divide the chunk (${grid.chunk} m)`);
  if (!(g.FineCell <= g.MidCell && g.MidCell <= g.FarCell)) fail('Grid: cells grow fine -> mid -> far');
  if (!(g.FineWithin >= 0 && g.SplitWithin > g.FineWithin)) fail('Grid: FineWithin / SplitWithin');
  if (!(g.SkirtBase >= 0 && g.SkirtPerCell >= 0 && g.BuildsPerFrame >= 1 && g.KeepChunks >= 0)) fail('Grid: bad numbers');
  const s = t.Shape;
  // The core square must stay untouched: the hollow starts beyond its corners.
  if (!(s.HollowStart >= coreHalf * Math.SQRT2 && s.HollowEnd > s.HollowStart)) fail('Shape: HollowStart must be beyond the core square corners');
  if (!(s.BorderStart > s.HollowEnd && s.BorderEnd > s.BorderStart && s.BorderEnd <= grid.half)) fail('Shape: border must lie between the hollow and the terrain edge');
  for (const v of [s.HillsWavelength, s.DetailWavelength, s.BorderRidgeWavelength]) if (!(v > 0)) fail('Shape: wavelengths');
  if (!(s.HillsOctaves >= 1 && s.DetailOctaves >= 1 && s.HollowRise >= 0 && s.BorderHeight >= 0)) fail('Shape: bad numbers');
  const c = t.Colors;
  for (const col of [c.Floor, c.Moss, c.Meadow, c.Rock, c.Snow]) if (!(col.length === 3 && col.every((v) => v >= 0 && v <= 1))) fail('Colors: 0..1');
  if (!(c.RockFullNy < c.RockFromNy && c.SnowFull > c.SnowFrom && c.PatchWavelength > 0)) fail('Colors: bad numbers');
  if (!(t.Walk.Radius > coreHalf && t.Walk.Radius < s.BorderEnd && t.Walk.MaxSlopeDeg > 0 && t.Walk.MaxSlopeDeg < 90)) fail('Walk: bad numbers');
  if (!(t.Shadows.FollowBeyond >= 0 && t.Shadows.Snap > 0)) fail('Shadows: bad numbers');
  const tr = t.Trees;
  if (!(tr.Inner >= 0 && tr.Outer > tr.Inner && tr.Spacing > 0 && tr.Chance >= 0 && tr.Chance <= 1 && tr.ConiferShare >= 0 && tr.ConiferShare <= 1)) fail('Trees: bad numbers');
  for (const h of [tr.ConiferHeight, tr.BroadleafHeight]) if (!(h[0] > 0 && h[1] >= h[0])) fail('Trees: heights');
  for (const q of QUALITIES) {
    if (!(tr.NearDistance[q] > 0 && tr.CullDistance[q] >= tr.NearDistance[q] && tr.Density[q] > 0 && tr.Density[q] <= 1)) fail(`Trees: ${q} distances / density`);
  }
  if (!(tr.RebuildStep > 0 && tr.WindWeight >= 0 && tr.GladeWavelength > 0 && tr.Sink >= 0)) fail('Trees: bad numbers');
  for (const col of [tr.TrunkColor, ...tr.ConiferColors, ...tr.BroadleafColors]) if (!(col.length === 3 && col.every((v) => v >= 0 && v <= 1))) fail('Trees: colours are 0..1');
  if (!(tr.Tint[0] > 0 && tr.Tint[1] >= tr.Tint[0])) fail('Trees: Tint');
  return t;
}

/** Half the side of the core terrain square (m), from the shared tuning. */
export const CORE_HALF = tuning.World.TerrainHalfExtent * UE_TO_M;

export const WORLD: WorldTuning = validateWorldTuning(raw as unknown as WorldTuning, CORE_HALF);
