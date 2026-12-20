// The open world around the clearing (web only): terrain grid and levels of detail, the land's shape,
// ground colours, how far creatures may walk, shadows that follow the view and the Greenwood trees.
// Every number lives in worldTuning.json. The clearing itself (the core terrain square, its props and
// forest wall) still comes from tuning.json / the C++ core and is not changed here.
import raw from './worldTuning.json';
import tuning from './tuning.json';
import type { QualityLevel } from '../config/webTuning';
import { UE_TO_M } from '../wasm/coreBridge';
import { outerReach } from '../world/terrain/areas';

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
  /** Bare dead trees (areas set their share): height range (m) and colour. */
  DeadHeight: [number, number];
  DeadColor: Rgb;
}

/** How an area bends the land, inside its ellipse (d = 0 at the centre, 1 at the edge):
 *  dome / peak: raise by Height (peak: a cone, `Sharpness` its power); mesa: a flat top Height up with
 *  cliffs over the outer `Sharpness` of the radius; basin: sink to Height m below the natural ground at
 *  the centre, walls over the outer `Sharpness`; ravine: a trench Height deep and `Sharpness` m half-wide
 *  along the ellipse's long (local x) axis. Noise: m of ridged (dome, peak) or rolling (mesa, basin,
 *  ravine floor) noise on top, NoiseWavelength m across. Ragged (fraction): how far the outline wanders from
 *  a clean ellipse (a ravine: how much it winds, as a fraction of its half-width Radius[1]). Top (peak only, optional):
 *  the summit is a flat plateau out to this fraction of the radius, easing into the slope. */
export type AreaShapeKind = 'dome' | 'peak' | 'mesa' | 'basin' | 'ravine';
export const AREA_SHAPES: AreaShapeKind[] = ['dome', 'peak', 'mesa', 'basin', 'ravine'];

export interface AreaTreeTuning {
  /** × Trees.Chance. */
  Density: number;
  ConiferShare: number;
  /** Share of the trees that are bare dead ones. */
  DeadShare: number;
}

/** Fraction (0..1) of each decor kind's grid cells that get one, before the quality density. */
export interface AreaDecorTuning {
  Boulders: number;
  Reeds: number;
  Crystals: number;
  Giants: number;
}

export interface AreaTuning {
  Id: string;
  Name: string;
  /** x, z (m). North is −z, east +x. */
  Centre: [number, number];
  /** Half-size (m) along the area's own x / z, before Angle (degrees, turning +x toward +z). */
  Radius: [number, number];
  Angle: number;
  /** Outer fraction of the ellipse over which the area fades into its surroundings (colour, fog, trees). */
  Blend: number;
  Shape: { Kind: AreaShapeKind; Height: number; Sharpness: number; Noise: number; NoiseWavelength: number; Ragged: number; Top?: number };
  /** Ground colour mixed in by up to GroundMix; rock (steep ground) colour mixed in by up to RockMix. */
  Ground: Rgb;
  GroundMix: number;
  Rock: Rgb;
  RockMix: number;
  /** Fog with the camera inside: colour mixed in by up to FogMix, fog end × FogFar (1 = unchanged). */
  FogColor: Rgb;
  FogMix: number;
  FogFar: number;
  Trees: AreaTreeTuning;
  Decor: AreaDecorTuning;
  Cover: AreaCoverTuning;
  /** Light with the camera inside: sun / sky-light colour multiplied by these (1 = unchanged), by area weight. */
  Light: { Sun: Rgb; Sky: Rgb };
  /** Colour grade with the camera inside (world/areaGrade.ts), by area weight: the ground bounce light's colour
   *  × Bounce, and the renderer's exposure × Exposure (1 = unchanged); the sky dome's top / horizon colours
   *  × SkyTop / SkyHorizon, and Clouds added to the cloud cover (0 = unchanged). */
  Grade: { Bounce: Rgb; Exposure: number; SkyTop: Rgb; SkyHorizon: Rgb; Clouds: number };
  /** Falling leaves / petals / spores with the camera inside (world/areaFall.ts), by area weight: Amount 0..1 of the
   *  particle pool shown, coloured between Colors[0] and Colors[1]; Speed m/s down (negative rises); Sway m side to
   *  side; Size cm; Glow 0 lit like a leaf .. 1 self-lit (blooms); Round 0 leaf shape .. 1 round mote. */
  Fall: { Amount: number; Colors: [Rgb, Rgb]; Speed: number; Sway: number; Size: number; Glow: number; Round: number };
}

/** Soft fog / mist sheets (terrain/softMist.ts): Sheets spots, each Layers sheets LayerGap m apart. */
export interface MistTuning {
  Sheets: number;
  Layers: number;
  LayerGap: number;
  /** m across, per sheet. */
  Size: [number, number];
  /** m above the ground (or water) of the lowest layer. */
  Lift: number;
  Opacity: number;
  Color: Rgb;
  /** m/s the mist pattern drifts. */
  Drift: number;
}

/** Glowing points that drift and blink (terrain/glowMotes.ts). */
export interface GlowMoteTuning {
  Count: number;
  Lift: [number, number];
  /** m across. */
  Size: number;
  Color: Rgb;
  /** Blinks per second (about). */
  Blink: number;
}

/** Hand-placed landmarks of the areas (terrain/landmarks/*.ts). Placement "At" / "From" are area-local fractions of its radii. */
export interface LandmarksTuning {
  Seed: number;
  Mire: {
    Area: string;
    /** A giant bleached crocodile skull, mouth open, half sunk in the mud: lower jaw tip Height m up, upper jaw raised Gape degrees. */
    Jaw: { At: [number, number]; Yaw: number; Length: number; Width: number; Height: number; Gape: number; Sink: number; Radius: number; Teeth: number; ToothHeight: [number, number]; Color: Rgb };
    /** Broken dead trunks standing in the shallows (water at most MaxDepth deep) and on the shore. */
    Snags: { Count: number; Height: [number, number]; Radius: [number, number]; LeanDeg: number; MaxDepth: number; Color: Rgb };
    /** Lily pads on the lake where it is at least MinDepth deep. */
    Lilies: { Count: number; Size: [number, number]; MinDepth: number; Color: Rgb; FlowerShare: number; FlowerColor: Rgb };
    Fog: MistTuning;
    Fireflies: GlowMoteTuning;
  };
  Mistveil: {
    Area: string;
    Crags: { Count: number; Height: [number, number]; Width: [number, number]; From: [number, number]; Sink: number; Color: Rgb };
    /** Pines bent by the wind (all lean toward WindDeg, by Lean m per m of height). */
    BentPines: { Count: number; Height: [number, number]; Lean: number; WindDeg: number; From: [number, number]; MinNy: number };
    /** Mist banks in the valleys: spots ValleyBelow m lower than the ground ValleyRing m around them. */
    Mist: MistTuning & { ValleyBelow: number; ValleyRing: number; SearchStep: number };
    /** A pale shimmer inside the mist. */
    Shimmer: GlowMoteTuning;
  };
  Glowdeep: {
    Area: string;
    /** Spirit-stone outcrops: dark rocks (RockSize m across) with Crystals glowing shards (CrystalSize m) on and round them,
     *  on ground at least MinNy flat, KeepOff m clear of the stream and outside the cave mouth's KeepClear. The shards
     *  glow through fog: they take only FogShare of it. */
    Seams: { Count: number; From: [number, number]; RockSize: [number, number]; Sink: number; RockColor: Rgb; MinNy: number; Crystals: [number, number]; CrystalSize: [number, number]; Colors: [Rgb, Rgb]; FogShare: number; KeepOff: number };
    /** The spirit river (water/spiritRiver.ts): a glowing ribbon on the Glowdeep Stream, starting Back m inside the cave,
     *  bands BandLength m long flowing at Flow m/s, fading out over the last FadeEnd m. */
    River: { Width: number; Lift: number; Back: number; Step: number; Color: Rgb; Glow: number; Flow: number; BandLength: number; FadeEnd: number };
    /** Spirit wisps drifting over the river. */
    Wisps: GlowMoteTuning;
  };
  MonkeyCrown: {
    Area: string;
    /** The ape king's stone throne on a stepped dais at the summit, Size m across, facing the clearing. */
    Throne: { Size: number; Sink: number; Color: Rgb };
    /** Giant broadleaf trees round the summit plateau (Ring: area fractions), Spread × wider than tall-scaled,
     *  none within ThroneGap m in front of the throne. */
    CrownTrees: { Count: number; Ring: [number, number]; Height: [number, number]; Spread: number; ThroneGap: number };
    /** A plank platform round each crown tree's trunk At × its height, Radius × its height across, with Posts posts. */
    Platforms: { At: number; Radius: number; Thickness: number; Posts: number; PostHeight: number; Color: Rgb };
    /** Vines hanging from each platform's edge. */
    Vines: { PerTree: number; Length: [number, number]; Radius: number; Sway: number; Color: Rgb };
  };
  HawkCliffs: {
    Area: string;
    /** Giant stick nests with eggs on the mesa's rim: Inset m back from where the top has dropped RimDrop m. */
    Nests: { Count: number; Size: [number, number]; RimDrop: number; Inset: number; TwigColor: Rgb; EggColor: Rgb };
    /** Trees on the top, bent by the wind (as Mistveil's BentPines). */
    BentTrees: { Count: number; Height: [number, number]; Lean: number; WindDeg: number; From: [number, number]; MinNy: number };
    /** Sandstone spires round the cliff foot (From beyond 1 = outside the area's edge). */
    Spires: { Count: number; Height: [number, number]; Width: [number, number]; From: [number, number]; Sink: number; Color: Rgb };
  };
  Silkhollow: {
    Area: string;
    /** Bleached dead trees on the ravine floor (Color replaces Trees.DeadColor). */
    PaleTrees: { Count: number; Height: [number, number]; From: [number, number]; MinNy: number; Color: Rgb };
    /** Silk shrouds over a Share of the pale trees' crowns: a sagging tent from Top × the tree's height down
     *  Drop × its height, Radius × its height across; see-through (Opacity), lit and Glow of its colour on its own. */
    Shrouds: { Share: number; Radius: [number, number]; Top: number; Drop: number; Sag: number; Opacity: number; Glow: number; Color: Rgb };
    /** Cocoons hanging from each shroud's hem on silk threads (Thread m), Size m long. */
    Cocoons: { PerShroud: [number, number]; Size: [number, number]; Thread: [number, number]; Color: Rgb };
  };
  ElderGrove: {
    Area: string;
    /** Arches of twisted roots (Strands roots each) Span m across, Height m high, roots Radius m thick at the foot,
     *  ends Sink m into the ground, on ground at least MinNy flat. Moss grows on faces turned up more than MossFromNy
     *  (fully over MossBlend more), so the tops and upper sides are green all along; faces turned down are darkened to
     *  UnderShade × their colour (the shade under the arch). */
    RootArches: { Count: number; From: [number, number]; Span: [number, number]; Height: [number, number]; Radius: [number, number]; Strands: number; MinNy: number; Sink: number; Color: Rgb; Moss: Rgb; MossFromNy: number; MossBlend: number; UnderShade: number };
    /** Clusters of glowing mushrooms (Size m tall) within Spread m; the caps glow through fog (they take FogShare of it). */
    Mushrooms: { Clusters: number; From: [number, number]; PerCluster: [number, number]; Spread: number; Size: [number, number]; MinNy: number; StemColor: Rgb; CapColors: [Rgb, Rgb]; FogShare: number };
    /** Glowing spores drifting over the mushrooms. */
    Spores: GlowMoteTuning;
    /** Mossy stones: a ring of Circle standing stones CircleRadius m round the grove's middle, and Scatter boulders;
     *  moss on faces turned up more than MossFromNy. */
    Stones: { Circle: number; CircleRadius: number; Height: [number, number]; Width: [number, number]; Scatter: number; ScatterSize: [number, number]; From: [number, number]; Sink: number; Color: Rgb; Moss: Rgb; MossFromNy: number };
  };
  /** The clearing (the core and the bowl round it; distances in m from the world's middle). */
  Clearing: {
    /** Rock faces on the bowl's wall (Ring m out), mostly east / west where it rises most (|cos| of the bearing ≥ Sides),
     *  KeepOff m clear of the Glowdeep Stream; trees keep off them. */
    CanyonWalls: { Count: number; Ring: [number, number]; Sides: number; Height: [number, number]; Width: [number, number]; Depth: [number, number]; Sink: number; KeepOff: number; Color: Rgb };
    /** Garden patches just outside the core: soil, a low stone border (Stones), Flowers flowers and Herbs herb clumps; trees keep off them. */
    Gardens: { Count: number; Ring: [number, number]; Radius: [number, number]; MinNy: number; Flowers: number; Herbs: number; FlowerColors: Rgb[]; HerbColor: Rgb; SoilColor: Rgb; StoneColor: Rgb; Stones: number };
  };
}

/** Ground cover of an area (terrain/groundCover.ts): chance per cell of each kind and its colours. */
export interface AreaCoverTuning {
  Grass: number;
  Flowers: number;
  Plants: number;
  /** Grass tufts get a colour between these two. */
  GrassColors: [Rgb, Rgb];
  /** Flower heads pick one of these. */
  FlowerColors: Rgb[];
  PlantColor: Rgb;
}

export interface CoverKindTuning {
  Spacing: number;
  Size: [number, number];
  Cull: Record<QualityLevel, number>;
  MinNy: number;
}

/** Grass, flowers and small plants drawn near the camera only (terrain/groundCover.ts). */
export interface GroundCoverTuning {
  Seed: number;
  /** m from the tree: none closer (the clearing has its own grass). */
  Inner: number;
  /** m the camera moves before the cover near it is gathered again. */
  RebuildStep: number;
  /** Flower chance × this in glades (meadows). */
  GladeFlowers: number;
  Grass: CoverKindTuning;
  Flowers: CoverKindTuning;
  Plants: CoverKindTuning;
  StemColor: Rgb;
}

export interface DecorKindTuning {
  /** m: one at most per Spacing × Spacing cell (jittered). */
  Spacing: number;
  /** Size range (m): boulders across, reeds / crystals / giants tall. */
  Size: [number, number];
  Cull: Record<QualityLevel, number>;
  /** None where the ground normal's up component is below this (0 = anywhere, cliffs too). */
  MinNy: number;
}

export interface WorldDecorTuning {
  Seed: number;
  Boulders: DecorKindTuning & { Squash: [number, number] };
  Reeds: DecorKindTuning & { Colors: [Rgb, Rgb] };
  Crystals: DecorKindTuning & { Colors: [Rgb, Rgb] };
  Giants: DecorKindTuning & { TrunkColor: Rgb; CrownColors: [Rgb, Rgb] };
  /** Silk strands across every ravine: one pair per Spacing m of its length, ends Reach m past the
   *  trench edge, Drop m (range) below the rim. */
  Strands: { Spacing: number; Radius: number; Drop: [number, number]; Reach: number; Color: Rgb };
  /** Spider webs hung across every ravine: one try per Spacing m of its length (Chance), filling Fill of
   *  the ravine's width and half its depth, turned up to Turn degrees off square; Width is the thread width
   *  (× the web's radius). Wind: how much the web sways. */
  Webs: { Spacing: number; Chance: number; Width: number; Fill: number; Turn: number; Color: Rgb; Wind: number };
  /** A cave mouth in the side of `Area` facing the clearing, at d = At, with glowing crystals around it
   *  and no trees within KeepClear m. */
  CaveMouth: { Area: string; At: number; Radius: number; Crystals: number; Spread: number; KeepClear: number; ArchColor: Rgb; Dark: Rgb };
}

/** "Entering <Area>" banners (game/areaBanner.ts, ui/areaBanner.ts). Seconds are real time. */
export interface BannerTuning {
  EnterSeconds: number; // the camera must stay this long in an area before it counts as entered
  RepeatSeconds: number; // the same area is not announced again sooner than this
  FadeInSeconds: number;
  ShowSeconds: number;
  FadeOutSeconds: number;
  TopFraction: number; // banner top, as a share of the safe area's height
}

/** Open-world water (world/water/*): a lake in one area's basin and a stream running downhill from the cave
 *  mouth. Possessed creatures drink there (Stamina / Mana, no XP); the spirit fills her Water storage. */
export interface WaterTuning {
  Lake: {
    Area: string; // the area whose lowest ground holds the lake
    Name: string;
    LevelAboveFloor: number; // m of water above the lowest ground found
    SearchStep: number; // m between ground samples when looking for the floor
  };
  Stream: {
    Name: string;
    Width: number; // m
    Step: number; // m per path step (downhill walk from the cave mouth)
    MaxLength: number; // m
    StartOut: number; // m out from the cave mouth (toward the clearing) where it begins
    TurnDeg: number; // the walk looks this far left / right of its heading for lower ground
    StopRise: number; // m: stops when every step ahead climbs more than this
    Lift: number; // m above the ground
  };
  Color: Rgb;
  Opacity: number;
  /** Possessed creatures at the water: per world second. */
  Drink: { StaminaPerSecond: number; ManaPerSecond: number };
}

export interface WorldTuning {
  Water: WaterTuning;
  Banner: BannerTuning;
  Grid: WorldGridTuning;
  Shape: WorldShapeTuning;
  Colors: WorldColorTuning;
  /** How far a creature the player drives may go and how steep it may climb. */
  Walk: { Radius: number; MaxSlopeDeg: number };
  /** The sun's shadow box stays on the clearing until the camera is FollowBeyond m out, then follows
   *  it in Snap m steps. */
  Shadows: { FollowBeyond: number; Snap: number };
  Trees: WorldTreeTuning;
  /** The plain forest between the areas (its trees: Trees.Chance × Density). */
  Greenwood: { Trees: AreaTreeTuning; Decor: AreaDecorTuning; Cover: AreaCoverTuning };
  GroundCover: GroundCoverTuning;
  Landmarks: LandmarksTuning;
  Areas: AreaTuning[];
  Decor: WorldDecorTuning;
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
  if (!(tr.Inner >= 0 && tr.Outer > tr.Inner && tr.Spacing > 0 && tr.Chance >= 0 && tr.Chance <= 1)) fail('Trees: bad numbers');
  for (const h of [tr.ConiferHeight, tr.BroadleafHeight]) if (!(h[0] > 0 && h[1] >= h[0])) fail('Trees: heights');
  for (const q of QUALITIES) {
    if (!(tr.NearDistance[q] > 0 && tr.CullDistance[q] >= tr.NearDistance[q] && tr.Density[q] > 0 && tr.Density[q] <= 1)) fail(`Trees: ${q} distances / density`);
  }
  if (!(tr.RebuildStep > 0 && tr.WindWeight >= 0 && tr.GladeWavelength > 0 && tr.Sink >= 0)) fail('Trees: bad numbers');
  for (const col of [tr.TrunkColor, ...tr.ConiferColors, ...tr.BroadleafColors]) if (!(col.length === 3 && col.every((v) => v >= 0 && v <= 1))) fail('Trees: colours are 0..1');
  if (!(tr.Tint[0] > 0 && tr.Tint[1] >= tr.Tint[0])) fail('Trees: Tint');
  if (!(tr.DeadHeight[0] > 0 && tr.DeadHeight[1] >= tr.DeadHeight[0])) fail('Trees: DeadHeight');
  const colour = (col: Rgb, what: string) => {
    if (!(col.length === 3 && col.every((v) => v >= 0 && v <= 1))) fail(`${what}: colours are 0..1`);
  };
  colour(tr.DeadColor, 'Trees.DeadColor');
  const share = (v: number) => v >= 0 && v <= 1;
  const checkTrees = (a: AreaTreeTuning, what: string) => {
    if (!(a.Density >= 0 && share(a.ConiferShare) && share(a.DeadShare))) fail(`${what}: Trees`);
  };
  const checkDecor = (d: AreaDecorTuning, what: string) => {
    if (![d.Boulders, d.Reeds, d.Crystals, d.Giants].every(share)) fail(`${what}: Decor is 0..1`);
  };
  checkTrees(t.Greenwood.Trees, 'Greenwood');
  checkDecor(t.Greenwood.Decor, 'Greenwood');
  const checkCover = (c: AreaCoverTuning, what: string) => {
    if (![c.Grass, c.Flowers, c.Plants].every(share)) fail(`${what}: Cover chances are 0..1`);
    if (c.FlowerColors.length === 0) fail(`${what}: Cover.FlowerColors`);
    for (const col of [...c.GrassColors, ...c.FlowerColors, c.PlantColor]) colour(col, `${what}.Cover`);
  };
  checkCover(t.Greenwood.Cover, 'Greenwood');
  const gc = t.GroundCover;
  if (!(gc.Inner >= 0 && gc.RebuildStep > 0 && gc.GladeFlowers >= 0)) fail('GroundCover: Inner / RebuildStep / GladeFlowers');
  for (const [k, kind] of [['Grass', gc.Grass], ['Flowers', gc.Flowers], ['Plants', gc.Plants]] as const) {
    if (!(kind.Spacing > 0 && kind.Size[0] > 0 && kind.Size[1] >= kind.Size[0] && kind.MinNy >= 0 && kind.MinNy < 1)) fail(`GroundCover.${k}`);
    for (const q of QUALITIES) if (!(kind.Cull[q] > 0)) fail(`GroundCover.${k}: Cull`);
  }
  colour(gc.StemColor, 'GroundCover.StemColor');
  const lm = t.Landmarks;
  const range = (r: [number, number], what: string, min = 0) => {
    if (!(r.length === 2 && r[0] >= min && r[1] >= r[0])) fail(`Landmarks.${what}: range`);
  };
  const checkMist = (m: MistTuning, what: string) => {
    if (!(m.Sheets >= 0 && m.Layers >= 1 && m.LayerGap >= 0 && m.Lift >= 0 && m.Opacity > 0 && m.Opacity <= 1 && m.Drift >= 0)) fail(`Landmarks.${what}`);
    range(m.Size, what, 0.1);
    colour(m.Color, `Landmarks.${what}`);
  };
  const checkGlow = (g: GlowMoteTuning, what: string) => {
    if (!(g.Count >= 0 && g.Size > 0 && g.Blink >= 0)) fail(`Landmarks.${what}`);
    range(g.Lift, what);
    colour(g.Color, `Landmarks.${what}`);
  };
  const areaIds = new Set(t.Areas.map((a) => a.Id));
  const mi = lm.Mire;
  if (!areaIds.has(mi.Area)) fail('Landmarks.Mire.Area');
  const jw = mi.Jaw;
  if (!(jw.Length > 0 && jw.Width > 0 && jw.Height > 0 && jw.Gape >= 0 && jw.Gape < 80 && jw.Sink >= 0 && jw.Radius > 0 && jw.Teeth >= 0)) fail('Landmarks.Mire.Jaw');
  range(jw.ToothHeight, 'Mire.Jaw.ToothHeight', 0.01);
  colour(jw.Color, 'Landmarks.Mire.Jaw');
  if (!(mi.Snags.Count >= 0 && mi.Snags.MaxDepth >= 0 && mi.Snags.LeanDeg >= 0)) fail('Landmarks.Mire.Snags');
  range(mi.Snags.Height, 'Mire.Snags.Height', 0.1);
  range(mi.Snags.Radius, 'Mire.Snags.Radius', 0.01);
  colour(mi.Snags.Color, 'Landmarks.Mire.Snags');
  if (!(mi.Lilies.Count >= 0 && mi.Lilies.MinDepth >= 0 && share(mi.Lilies.FlowerShare))) fail('Landmarks.Mire.Lilies');
  range(mi.Lilies.Size, 'Mire.Lilies.Size', 0.01);
  colour(mi.Lilies.Color, 'Landmarks.Mire.Lilies');
  colour(mi.Lilies.FlowerColor, 'Landmarks.Mire.Lilies');
  checkMist(mi.Fog, 'Mire.Fog');
  checkGlow(mi.Fireflies, 'Mire.Fireflies');
  const mv = lm.Mistveil;
  if (!areaIds.has(mv.Area)) fail('Landmarks.Mistveil.Area');
  if (!(mv.Crags.Count >= 0 && mv.Crags.Sink >= 0)) fail('Landmarks.Mistveil.Crags');
  range(mv.Crags.Height, 'Mistveil.Crags.Height', 0.1);
  range(mv.Crags.Width, 'Mistveil.Crags.Width', 0.1);
  range(mv.Crags.From, 'Mistveil.Crags.From');
  colour(mv.Crags.Color, 'Landmarks.Mistveil.Crags');
  if (!(mv.BentPines.Count >= 0 && mv.BentPines.Lean >= 0 && mv.BentPines.MinNy >= 0 && mv.BentPines.MinNy < 1)) fail('Landmarks.Mistveil.BentPines');
  range(mv.BentPines.Height, 'Mistveil.BentPines.Height', 0.1);
  range(mv.BentPines.From, 'Mistveil.BentPines.From');
  checkMist(mv.Mist, 'Mistveil.Mist');
  if (!(mv.Mist.ValleyBelow >= 0 && mv.Mist.ValleyRing > 0 && mv.Mist.SearchStep > 0)) fail('Landmarks.Mistveil.Mist: valley search');
  checkGlow(mv.Shimmer, 'Mistveil.Shimmer');
  const gd = lm.Glowdeep;
  if (!areaIds.has(gd.Area)) fail('Landmarks.Glowdeep.Area');
  const se = gd.Seams;
  if (!(se.Count >= 0 && se.Sink >= 0 && se.MinNy >= 0 && se.MinNy < 1 && se.KeepOff >= 0 && share(se.FogShare))) fail('Landmarks.Glowdeep.Seams');
  range(se.From, 'Glowdeep.Seams.From');
  range(se.RockSize, 'Glowdeep.Seams.RockSize', 0.1);
  range(se.Crystals, 'Glowdeep.Seams.Crystals');
  range(se.CrystalSize, 'Glowdeep.Seams.CrystalSize', 0.05);
  colour(se.RockColor, 'Landmarks.Glowdeep.Seams');
  se.Colors.forEach((c) => colour(c, 'Landmarks.Glowdeep.Seams.Colors'));
  const rv = gd.River;
  if (!(rv.Width > 0 && rv.Lift >= 0 && rv.Back >= 0 && rv.Step > 0 && rv.Glow > 0 && rv.Flow >= 0 && rv.BandLength > 0 && rv.FadeEnd >= 0)) fail('Landmarks.Glowdeep.River');
  colour(rv.Color, 'Landmarks.Glowdeep.River');
  checkGlow(gd.Wisps, 'Glowdeep.Wisps');
  const mc = lm.MonkeyCrown;
  if (!areaIds.has(mc.Area)) fail('Landmarks.MonkeyCrown.Area');
  if (!(mc.Throne.Size > 0 && mc.Throne.Sink >= 0)) fail('Landmarks.MonkeyCrown.Throne');
  colour(mc.Throne.Color, 'Landmarks.MonkeyCrown.Throne');
  const ct = mc.CrownTrees;
  if (!(ct.Count >= 0 && ct.Spread > 0 && ct.ThroneGap >= 0)) fail('Landmarks.MonkeyCrown.CrownTrees');
  range(ct.Ring, 'MonkeyCrown.CrownTrees.Ring');
  range(ct.Height, 'MonkeyCrown.CrownTrees.Height', 1);
  const pf = mc.Platforms;
  if (!(pf.At > 0 && pf.At < 1 && pf.Radius > 0 && pf.Thickness > 0 && pf.Posts >= 0 && pf.PostHeight >= 0)) fail('Landmarks.MonkeyCrown.Platforms');
  colour(pf.Color, 'Landmarks.MonkeyCrown.Platforms');
  const vn = mc.Vines;
  if (!(vn.PerTree >= 0 && vn.Radius > 0 && vn.Sway >= 0)) fail('Landmarks.MonkeyCrown.Vines');
  range(vn.Length, 'MonkeyCrown.Vines.Length', 0.1);
  colour(vn.Color, 'Landmarks.MonkeyCrown.Vines');
  const hc = lm.HawkCliffs;
  if (!areaIds.has(hc.Area)) fail('Landmarks.HawkCliffs.Area');
  const ns = hc.Nests;
  if (!(ns.Count >= 0 && ns.RimDrop > 0 && ns.Inset >= 0)) fail('Landmarks.HawkCliffs.Nests');
  range(ns.Size, 'HawkCliffs.Nests.Size', 0.1);
  colour(ns.TwigColor, 'Landmarks.HawkCliffs.Nests');
  colour(ns.EggColor, 'Landmarks.HawkCliffs.Nests');
  const bt = hc.BentTrees;
  if (!(bt.Count >= 0 && bt.Lean >= 0 && bt.MinNy >= 0 && bt.MinNy < 1)) fail('Landmarks.HawkCliffs.BentTrees');
  range(bt.Height, 'HawkCliffs.BentTrees.Height', 0.1);
  range(bt.From, 'HawkCliffs.BentTrees.From');
  const sp = hc.Spires;
  if (!(sp.Count >= 0 && sp.Sink >= 0)) fail('Landmarks.HawkCliffs.Spires');
  range(sp.Height, 'HawkCliffs.Spires.Height', 0.1);
  range(sp.Width, 'HawkCliffs.Spires.Width', 0.1);
  range(sp.From, 'HawkCliffs.Spires.From');
  colour(sp.Color, 'Landmarks.HawkCliffs.Spires');
  const sh = lm.Silkhollow;
  if (!areaIds.has(sh.Area)) fail('Landmarks.Silkhollow.Area');
  const pt = sh.PaleTrees;
  if (!(pt.Count >= 0 && pt.MinNy >= 0 && pt.MinNy < 1)) fail('Landmarks.Silkhollow.PaleTrees');
  range(pt.Height, 'Silkhollow.PaleTrees.Height', 0.1);
  range(pt.From, 'Silkhollow.PaleTrees.From');
  colour(pt.Color, 'Landmarks.Silkhollow.PaleTrees');
  const sr = sh.Shrouds;
  if (!(sr.Share >= 0 && sr.Share <= 1 && sr.Top > 0 && sr.Drop > 0 && sr.Drop < sr.Top && sr.Sag >= 0 && sr.Opacity > 0 && sr.Opacity <= 1 && sr.Glow >= 0 && sr.Glow <= 1)) fail('Landmarks.Silkhollow.Shrouds');
  range(sr.Radius, 'Silkhollow.Shrouds.Radius', 0.01);
  colour(sr.Color, 'Landmarks.Silkhollow.Shrouds');
  const cc = sh.Cocoons;
  range(cc.PerShroud, 'Silkhollow.Cocoons.PerShroud');
  range(cc.Size, 'Silkhollow.Cocoons.Size', 0.1);
  range(cc.Thread, 'Silkhollow.Cocoons.Thread');
  colour(cc.Color, 'Landmarks.Silkhollow.Cocoons');
  const eg = lm.ElderGrove;
  if (!areaIds.has(eg.Area)) fail('Landmarks.ElderGrove.Area');
  const ra = eg.RootArches;
  if (!(ra.Count >= 0 && ra.Strands >= 1 && ra.MinNy >= 0 && ra.MinNy < 1 && ra.Sink >= 0)) fail('Landmarks.ElderGrove.RootArches');
  if (!(ra.MossFromNy >= -1 && ra.MossFromNy < 1 && ra.MossBlend > 0 && ra.UnderShade > 0 && ra.UnderShade <= 1)) fail('Landmarks.ElderGrove.RootArches moss');
  range(ra.From, 'ElderGrove.RootArches.From');
  range(ra.Span, 'ElderGrove.RootArches.Span', 1);
  range(ra.Height, 'ElderGrove.RootArches.Height', 0.5);
  range(ra.Radius, 'ElderGrove.RootArches.Radius', 0.05);
  colour(ra.Color, 'Landmarks.ElderGrove.RootArches');
  colour(ra.Moss, 'Landmarks.ElderGrove.RootArches');
  const mu = eg.Mushrooms;
  if (!(mu.Clusters >= 0 && mu.Spread >= 0 && mu.MinNy >= 0 && mu.MinNy < 1 && mu.FogShare >= 0 && mu.FogShare <= 1)) fail('Landmarks.ElderGrove.Mushrooms');
  range(mu.From, 'ElderGrove.Mushrooms.From');
  range(mu.PerCluster, 'ElderGrove.Mushrooms.PerCluster');
  range(mu.Size, 'ElderGrove.Mushrooms.Size', 0.05);
  colour(mu.StemColor, 'Landmarks.ElderGrove.Mushrooms');
  mu.CapColors.forEach((c) => colour(c, 'Landmarks.ElderGrove.Mushrooms.CapColors'));
  checkGlow(eg.Spores, 'ElderGrove.Spores');
  const sto = eg.Stones;
  if (!(sto.Circle >= 0 && sto.CircleRadius > 0 && sto.Scatter >= 0 && sto.Sink >= 0 && sto.MossFromNy >= -1 && sto.MossFromNy < 1)) fail('Landmarks.ElderGrove.Stones');
  range(sto.Height, 'ElderGrove.Stones.Height', 0.1);
  range(sto.Width, 'ElderGrove.Stones.Width', 0.1);
  range(sto.ScatterSize, 'ElderGrove.Stones.ScatterSize', 0.1);
  range(sto.From, 'ElderGrove.Stones.From');
  colour(sto.Color, 'Landmarks.ElderGrove.Stones');
  colour(sto.Moss, 'Landmarks.ElderGrove.Stones');
  const cw = lm.Clearing.CanyonWalls;
  if (!(cw.Count >= 0 && cw.Sides >= 0 && cw.Sides < 1 && cw.Sink >= 0 && cw.KeepOff >= 0)) fail('Landmarks.Clearing.CanyonWalls');
  range(cw.Ring, 'Clearing.CanyonWalls.Ring', 1);
  range(cw.Height, 'Clearing.CanyonWalls.Height', 0.1);
  range(cw.Width, 'Clearing.CanyonWalls.Width', 0.1);
  range(cw.Depth, 'Clearing.CanyonWalls.Depth', 0.1);
  colour(cw.Color, 'Landmarks.Clearing.CanyonWalls');
  const gd2 = lm.Clearing.Gardens;
  if (!(gd2.Count >= 0 && gd2.MinNy >= 0 && gd2.MinNy < 1 && gd2.Flowers >= 0 && gd2.Herbs >= 0 && gd2.Stones >= 0 && gd2.FlowerColors.length > 0)) fail('Landmarks.Clearing.Gardens');
  range(gd2.Ring, 'Clearing.Gardens.Ring', 1);
  range(gd2.Radius, 'Clearing.Gardens.Radius', 0.5);
  gd2.FlowerColors.forEach((c) => colour(c, 'Landmarks.Clearing.Gardens.FlowerColors'));
  colour(gd2.HerbColor, 'Landmarks.Clearing.Gardens');
  colour(gd2.SoilColor, 'Landmarks.Clearing.Gardens');
  colour(gd2.StoneColor, 'Landmarks.Clearing.Gardens');
  const ids = new Set<string>();
  for (const a of t.Areas) {
    const what = `Areas.${a.Id}`;
    if (!a.Id || ids.has(a.Id) || !a.Name) fail(`${what}: Id must be unique, Name set`);
    ids.add(a.Id);
    if (!(a.Radius[0] > 0 && a.Radius[1] > 0 && a.Blend > 0 && a.Blend <= 1)) fail(`${what}: Radius / Blend`);
    const sh = a.Shape;
    if (!AREA_SHAPES.includes(sh.Kind)) fail(`${what}: Shape.Kind`);
    if (!(sh.Sharpness > 0 && sh.Noise >= 0 && sh.NoiseWavelength > 0 && sh.Ragged >= 0 && sh.Ragged < 0.5)) fail(`${what}: Shape numbers`);
    if ((sh.Kind === 'mesa' || sh.Kind === 'basin') && !(sh.Sharpness < 1)) fail(`${what}: Shape.Sharpness is a fraction of the radius`);
    if (sh.Top !== undefined && !(sh.Kind === 'peak' && sh.Top >= 0 && sh.Top < 0.6)) fail(`${what}: Shape.Top (peak only, 0 to 0.6)`);
    // Areas stay off the hollow (ragged outline included), so the clearing and its rim are never bent.
    if (!(Math.hypot(a.Centre[0], a.Centre[1]) - outerReach(a) >= s.HollowEnd)) fail(`${what}: must stay outside the hollow (HollowEnd)`);
    if (sh.Kind === 'ravine' && !(sh.Sharpness < Math.min(a.Radius[0], a.Radius[1]) && a.Radius[0] >= a.Radius[1])) fail(`${what}: ravine half-width / long axis`);
    for (const [col, n] of [[a.Ground, 'Ground'], [a.Rock, 'Rock'], [a.FogColor, 'FogColor']] as const) colour(col, `${what}.${n}`);
    if (!(share(a.GroundMix) && share(a.RockMix) && share(a.FogMix) && a.FogFar > 0 && a.FogFar <= 1)) fail(`${what}: mixes / FogFar`);
    checkTrees(a.Trees, what);
    checkDecor(a.Decor, what);
    checkCover(a.Cover, what);
    if (![...a.Light.Sun, ...a.Light.Sky].every((v) => v >= 0 && v <= 2) || a.Light.Sun.length !== 3 || a.Light.Sky.length !== 3) fail(`${what}: Light is 0..2 per channel`);
    if (a.Grade.Bounce.length !== 3 || !a.Grade.Bounce.every((v) => v >= 0 && v <= 2)) fail(`${what}: Grade.Bounce is 0..2 per channel`);
    if (!(a.Grade.Exposure >= 0.5 && a.Grade.Exposure <= 1.5)) fail(`${what}: Grade.Exposure is 0.5..1.5`);
    for (const k of ['SkyTop', 'SkyHorizon'] as const) if (a.Grade[k].length !== 3 || !a.Grade[k].every((v) => v >= 0 && v <= 2)) fail(`${what}: Grade.${k} is 0..2 per channel`);
    if (!(a.Grade.Clouds >= -1 && a.Grade.Clouds <= 1)) fail(`${what}: Grade.Clouds is -1..1`);
    const f = a.Fall;
    if (!f) fail(`${what}: Fall is missing`);
    if (!(f.Amount >= 0 && f.Amount <= 1)) fail(`${what}: Fall.Amount is 0..1`);
    if (f.Colors.length !== 2 || !f.Colors.every((c) => c.length === 3 && c.every((v) => v >= 0 && v <= 2))) fail(`${what}: Fall.Colors is two RGB 0..2`);
    if (!(f.Speed >= -2 && f.Speed <= 4)) fail(`${what}: Fall.Speed is -2..4 m/s`);
    if (!(f.Sway >= 0 && f.Sway <= 3)) fail(`${what}: Fall.Sway is 0..3 m`);
    if (!(f.Size > 0 && f.Size <= 30)) fail(`${what}: Fall.Size is 0..30 cm`);
    if (!(f.Glow >= 0 && f.Glow <= 1)) fail(`${what}: Fall.Glow is 0..1`);
    if (!(f.Round >= 0 && f.Round <= 1)) fail(`${what}: Fall.Round is 0..1`);
  }
  const wt = t.Water;
  if (!ids.has(wt.Lake.Area) || !wt.Lake.Name || !(wt.Lake.LevelAboveFloor > 0 && wt.Lake.SearchStep > 0)) fail('Water.Lake');
  const sw = wt.Stream;
  if (!sw.Name || !(sw.Width > 0 && sw.Step > 0 && sw.MaxLength >= sw.Step && sw.StartOut >= 0 && sw.TurnDeg > 0 && sw.TurnDeg < 90 && sw.StopRise >= 0 && sw.Lift >= 0)) fail('Water.Stream');
  colour(wt.Color, 'Water.Color');
  if (!(wt.Opacity > 0 && wt.Opacity <= 1 && wt.Drink.StaminaPerSecond >= 0 && wt.Drink.ManaPerSecond >= 0)) fail('Water: Opacity / Drink');
  const bn = t.Banner;
  if (!(bn.EnterSeconds >= 0 && bn.RepeatSeconds >= 0 && bn.FadeInSeconds > 0 && bn.ShowSeconds >= 0 && bn.FadeOutSeconds > 0 && bn.TopFraction >= 0 && bn.TopFraction < 1)) fail('Banner');
  const d = t.Decor;
  for (const [k, kind] of [['Boulders', d.Boulders], ['Reeds', d.Reeds], ['Crystals', d.Crystals], ['Giants', d.Giants]] as const) {
    if (!(kind.Spacing > 0 && kind.Size[0] > 0 && kind.Size[1] >= kind.Size[0] && kind.MinNy >= 0 && kind.MinNy < 1)) fail(`Decor.${k}: Spacing / Size / MinNy`);
    for (const q of QUALITIES) if (!(kind.Cull[q] > 0)) fail(`Decor.${k}: Cull`);
  }
  if (!(d.Boulders.Squash[0] > 0 && d.Boulders.Squash[1] >= d.Boulders.Squash[0])) fail('Decor.Boulders.Squash');
  for (const col of [...d.Reeds.Colors, ...d.Crystals.Colors, d.Giants.TrunkColor, ...d.Giants.CrownColors, d.Strands.Color, d.CaveMouth.ArchColor, d.CaveMouth.Dark]) colour(col, 'Decor');
  const st = d.Strands;
  if (!(st.Spacing > 0 && st.Radius > 0 && st.Reach >= 0 && st.Drop[0] >= 0 && st.Drop[1] >= st.Drop[0])) fail('Decor.Strands');
  const wb = d.Webs;
  if (!(wb.Spacing > 0 && share(wb.Chance) && wb.Width > 0 && wb.Fill > 0 && wb.Fill <= 1 && wb.Turn >= 0 && wb.Wind >= 0)) fail('Decor.Webs');
  colour(wb.Color, 'Decor.Webs');
  const cm = d.CaveMouth;
  if (!ids.has(cm.Area) || !(cm.At > 0 && cm.At < 1 && cm.Radius > 0 && cm.Crystals >= 0 && cm.Spread > 0 && cm.KeepClear >= 0)) fail('Decor.CaveMouth');
  return t;
}

/** Half the side of the core terrain square (m), from the shared tuning. */
export const CORE_HALF = tuning.World.TerrainHalfExtent * UE_TO_M;

export const WORLD: WorldTuning = validateWorldTuning(raw as unknown as WorldTuning, CORE_HALF);
