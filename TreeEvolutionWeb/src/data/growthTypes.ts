// Step 2 tuning (web only): physical roots and branches, the underground under the clearing, soil
// creatures, branch types and the control camera. Distances are metres, times seconds. The
// numbers live in growthTuning.json; the shared tuning.json / Unreal data are untouched.
import raw from './growthTuning.json';

export type Rgb = [number, number, number];

export interface LimbKindTuning {
  StartCount: number;
  StartLength: number;
  StartRadius: number;
  MinRadius: number;
  TipTaper: number; // radius at the tip = base * (1 - TipTaper)
  MinLength: number; // cannot retract below this
  SegmentLength: number; // a path point is added every this many metres
  MaxPoints: number;
  GrowSpeed: number; // m/s at full joystick
  RetractSpeed: number;
  TurnRateDeg: number; // deg/s
  PitchRateDeg: number;
  MaxPitchDeg: number;
  EnergyPerMetre: number; // Nature Energy per metre at StartRadius
  ThicknessCostExponent: number;
  MaxLength: number;
  MaxTips: number;
  MaxHealth: number;
  HealthRegenPerSecond: number;
  HealPerRetractMetre: number;
  DamagedSpeedFactor: number; // speed at 0 health (relative)
  SplitCount: number;
  SplitRadiusFactor: number;
  SplitAngleDeg: number;
  MinSplitLength: number;
  MinSplitRadius: number;
  SplitEnergy: number;
  ChildStartLength: number;
  AbsorbEfficiency: number;
  ReachRadius: number; // tip reach for actions
  DeliverRadius: number; // a held object is collected within this of the trunk
}

export interface RootTuning extends LimbKindTuning {
  StartDepth: number;
  StartPitchDeg: number;
  FlareHeight: number;
  /** Roots may break out of the soil and grow up to this many metres above the ground (user 2026-12-06). */
  SurfaceMaxHeight: number;
}

export interface BranchTuning extends LimbKindTuning {
  AttachHeights: number[];
  StartPitchDeg: number;
  MinGroundClearance: number;
  MaxHeight: number; // above the ground
  LeafSpacing: number;
  LeafRegenPerLeaf: number;
  LeafSize: number;
  ThornSpacing: number;
  ThornLength: number;
}

/** Vines (user 2026-12-06): thin creeping limbs from the trunk base; how many is the Creeping Vines upgrade. */
export interface VineTuning extends LimbKindTuning {
  StartPitchDeg: number; // a new vine heads this far down, so it creeps along the ground
  BaseHeight: number; // above the ground at the trunk
  MinGroundClearance: number;
  MaxHeight: number; // above the ground
  LeafSpacing: number; // drawn leaves only (vine leaves give no Nature Energy)
}

export interface UndergroundLayerTuning {
  /** Bumped whenever the generated layout changes (older saves then start the underground fresh). */
  LayoutVersion: number;
  TopsoilDepth: number;
  SubsoilDepth: number;
  WaterTop: number;
  BoneTop: number;
  WaterLowGroundSamples: number;
  MineralOnRockChance: number;
  CrystalOnRockChance: number;
  /** Share of a vein / crystal sunk into its host rock. */
  EmbedFraction: number;
  DeadRootPitchMax: number;
}

export interface UndergroundTuning {
  Seed: number;
  AreaHalfExtent: number; // where buried objects are generated (the clearing)
  /** Where roots may grow: wider than the clearing so they reach the map's trees (user 2026-12-06). */
  RootAreaHalfExtent: number;
  MinDepth: number;
  MaxDepth: number;
  TrunkKeepOut: number;
  GridCellSize: number;
  Rocks: number;
  RockRadiusMin: number;
  RockRadiusMax: number;
  CrackedFraction: number;
  WaterPockets: number;
  WaterRadiusMin: number;
  WaterRadiusMax: number;
  WaterAmount: number;
  Minerals: number;
  MineralRadius: number;
  MineralAmount: number;
  ManaCrystals: number;
  CrystalRadius: number;
  CrystalAmount: number;
  DeadRoots: number;
  DeadRootLength: number;
  DeadRootRadius: number;
  DeadRootNutrients: number;
  BuriedSeeds: number;
  SeedRadius: number;
  SeedEvolution: number;
  Bones: number;
  BoneRadius: number;
  BoneNutrients: number;
  AbsorbChunk: number;
  ConnectRatePerSecond: number;
  BreakMinRadius: number;
  BreakEnergy: number;
  BreakNutrients: number;
  SenseRadius: number;
  SenseSeconds: number;
  SenseManaCost: number;
  /** Soil layers and where each kind lies (world/underground/undergroundPlacement.ts). Depths: m under the root ceiling. */
  Layers: UndergroundLayerTuning;
  DecorStones: number;
  DustParticles: number;
}

export interface SoilCreatureTuning {
  Grubs: number;
  Beetles: number;
  GrubHealth: number;
  BeetleHealth: number;
  GrubSpeed: number;
  BeetleSpeed: number;
  SenseRootRadius: number;
  BiteRange: number;
  BiteDamage: number;
  BiteInterval: number;
  RespawnSeconds: number;
  ImpaleDamage: number;
  ImpaleEnergy: number;
  WrapDrainPerSecond: number;
  WrapEnergy: number;
  NutrientsPerHealth: number;
  GrubEvolution: number;
  BeetleEvolution: number;
  CheckInterval: number;
}

export interface BranchTypeTuning {
  Thorn: { UnlockUpgrade: string; StrikeRange: number; BarrierRadius: number; BarrierDamagePerSecond: number; BarrierEnergy: number; BarrierSeconds: number };
  Fruit: { GrowSeconds: number; LureRadius: number; FruitNutrients: number; FruitEnergy: number; FruitRadius: number };
  Mana: { MoteRadius: number; BaseManaPerSecond: number; ManaPerMote: number; TransferManaCost: number; TransferBoostSeconds: number; TransferSpeedFactor: number };
  Sensory: { Range: number; NoticeCooldownSeconds: number };
  GrabRange: number;
}

export interface ControlCameraTuning {
  GlideSeconds: number;
  FollowDistance: number;
  FollowHeight: number;
  BranchFollowDistance: number;
  BranchFollowHeight: number;
  LookPitchRangeDeg: number;
  LookSmoothing: number;
  FollowSmoothing: number;
  ControlFieldOfView: number; // vertical, degrees
  DiveFadePeak: number;
  RootCameraBelowSurface: number; // root camera never rises above ground - this
  BranchCameraAboveGround: number;
  LookAhead: number; // m ahead of the tip the camera looks at
}

export interface UndergroundAtmosphereTuning {
  /** Linear RGB (three.js reads these arrays as linear): topsoil #1a120d, clay #22130d, stone #181614 in sRGB. */
  FogColor: Rgb; // topsoil
  /** The fog turns to these in the clay subsoil and the deep stony layer (Underground.Layers depths). */
  FogColorSubsoil: Rgb;
  FogColorDeep: Rgb;
  /** Metres over which one layer's fog colour turns into the next. */
  LayerBlend: number;
  FogNear: number;
  FogFar: number;
  AmbientSky: Rgb;
  AmbientGround: Rgb;
  AmbientIntensity: number;
  TipLightColor: Rgb;
  TipLightIntensity: number;
  TipLightDistance: number;
  BlendDepth: number; // metres below the surface where the underground look is complete
}

export interface GrowthTuning {
  Roots: RootTuning;
  Branches: BranchTuning;
  Vines: VineTuning;
  Underground: UndergroundTuning;
  SoilCreatures: SoilCreatureTuning;
  BranchTypes: BranchTypeTuning;
  Camera: ControlCameraTuning;
  Atmosphere: UndergroundAtmosphereTuning;
  Input: { JoystickDeadzone: number; JoystickRadius: number };
  AutoGrow: AutoGrowTuning;
  RootSurface: RootSurfaceTuning;
  LinkedSources: LinkedSourceTuning;
  Lunge: LungeTuning;
  Tunnels: TunnelTuning;
  Dirt: DirtTuning;
  GroundDamage: GroundDamageTuning;
  SceneryBreak: SceneryBreakTuning;
  WalkSpace: WalkSpaceTuning;
  CreatureUnder: CreatureUnderTuning;
  Nests: NestTuning;
  Caves: CaveTuning;
  Combine: CombineTuning;
  Path: PathTuning;
}

/** Limb path upkeep (limb.ts): loops cut out, thinning at MaxPoints, the stub a steered limb keeps. */
export interface PathTuning {
  LoopCutFraction: number;
  LoopMinBack: number;
  LoopWindow: number;
  SteeredStubLength: number;
  ThinKeepFraction: number;
}

/** Combined limbs (game/growth/limbGroup.ts, user 2026-12-12): each limb added to the one you steer makes the part grown
 *  while combined ThicknessPerLimb m thicker (diameter) and uses ExtraLengthPerLimb m more of the length budget per metre
 *  grown; MaxLimbs in one group (the lead included). */
export interface CombineTuning {
  ExtraLengthPerLimb: number;
  ThicknessPerLimb: number;
  MaxLimbs: number;
  /** Taproot (user 2026-12-12): its bonuses (health, deeper-absorb, Digging Roots depth) × 1 + this per extra root
   *  combined into it (its combined part's strands, or the live group while steering). */
  TaprootBonusPerLimb: number;
  /** Digging Roots (RootDepth upgrade): the Taproot digs this many times the extra depth. */
  TaprootDepthScale: number;
  /** Real strands (game/growth/pileFollow.ts, user 2026-12-12): every other member grows from its own tip over to the
   *  limb you steer, then coils along it and follows its tip, paying its own length and Energy. It grows this many
   *  times its normal speed (so it can catch up). */
  FollowSpeedScale: number;
  /** Radians the coil turns per metre along the steered limb. */
  CoilTwistPerMetre: number;
  /** m the coil target moves along the steered limb each time the member reaches it. */
  CoilStep: number;
  /** m: the member counts as at its target within this. */
  AttachDistance: number;
  /** The coil sits this many of the member's radius outside the steered limb's surface (0 = touching, < 0 sunk in). */
  CoilGap: number;
}

/**
 * Bug nests (underground system phase 3, user 2026-12-06; game/underground/nests.ts). An ant nest (anthill + exit
 * shaft to the surface), a beetle burrow and a grub warren, each a dirt chamber (Dirt) placed DistanceMin..Max m from
 * the trunk at its kind's Depth (hall floors stay above the roots' bedrock so roots can dig all of them), Spacing m between
 * chamber boxes. Each has a
 * queen (QueenHealth × health, QueenSpeed × speed, QueenEvolution × reward) and up to <Kind>Members bugs, one more
 * every SpawnSeconds while the queen lives. Bugs hunt roots within HuntRadius m of their nest, running through open
 * space (tunnels, halls) and digging through dirt at DigSpeed × speed. A nest is destroyed when ClearDigM3 m³ of its
 * dirt is dug out and every bug (queen too) is dead; it never comes back, and RegrowDays in-game days later a new
 * nest of that kind starts somewhere else (if there is no room, it tries again every SpawnSeconds).
 * Ants: AntHealth, AntSpeed, AntEvolution, bites at AntBite × BiteDamage.
 */
/** Natural caves with surface mouths (underground system phase 4, game/underground/caves.ts). Distances in m. */
export interface CaveTuning {
  Count: number;
  Seed: number;
  /** Mouth distance from the trunk. */
  DistanceMin: number;
  DistanceMax: number;
  /** The ramp heads away from the trunk, turned at most this much either way. */
  OutwardSpreadDeg: number;
  /** Gap kept to other chambers (nests, caves) and their boxes. */
  Spacing: number;
  /** Radius of the round mouth / entry shaft. */
  MouthRadius: number;
  /** Most the ground may rise or fall across the mouth. */
  MouthMaxRise: number;
  /** The entry shaft goes straight down this far, then a ramp slopes down to the main hall. */
  EntryDepth: number;
  RampSlopeDeg: number;
  RampRadius: number;
  /** Main hall centre this far under the mouth (kept above bedrock). */
  HallDepth: number;
  HallRadius: number;
  /** A smaller side hall off the main one, joined by a tunnel. */
  SideHallRadius: number;
  SideHallOffset: number;
  SideTurnDeg: number;
  TunnelRadius: number;
  /** Dirt kept round the air shapes inside the chamber box. */
  Pad: number;
  /** The chamber's air starts this far under the ground (its dirt ceiling hides under the terrain, no flicker). */
  SkySink: number;
  /** Mouth kept this far from props and ponds (plus their own radius). */
  PropClearance: number;
  PondClearance: number;
}

export interface NestTuning {
  Seed: number;
  DistanceMin: number;
  DistanceMax: number;
  Spacing: number;
  Margin: number;
  AntMembers: number;
  BeetleMembers: number;
  GrubMembers: number;
  AntDepth: number;
  BeetleDepth: number;
  GrubDepth: number;
  SpawnSeconds: number;
  HuntRadius: number;
  ClearDigM3: number;
  RegrowDays: number;
  QueenHealth: number;
  QueenSpeed: number;
  QueenEvolution: number;
  DigSpeed: number;
  AntHealth: number;
  AntSpeed: number;
  AntEvolution: number;
  AntBite: number;
  WanderMin: number;
  WanderMax: number;
}

/**
 * Tunnels roots leave in the soil (underground system phase 1, user 2026-12-06; game/underground/tunnelNetwork.ts):
 * every root point below the ground becomes a tunnel node, radius = root radius × Widen (at least MinRadius). They
 * stay open after the root is pulled back. A regrowing root reuses the old tunnel while its points are within
 * MatchDistance of it. MinDepth: points less than this under the ground are not tunnel (the crossing has a mound).
 * MaxNodes caps the total; past it the oldest tunnels no root is using are filled in.
 */
export interface TunnelTuning {
  Widen: number;
  MinRadius: number;
  MatchDistance: number;
  MinDepth: number;
  MaxNodes: number;
}

/**
 * Diggable voxel dirt inside nests and caves (underground system phase 2, user 2026-12-06; game/underground/
 * dirtVolume.ts). A chamber is a box of dirt sampled every CellSize m (signed distance, negative = air) with its halls
 * hollowed out and walls made lumpy by NoiseAmp m of noise (features about NoiseScale m apart). A root tip inside a
 * chamber digs a DigRadius m ball every time it has moved DigStep m. Distances are clamped to ±Range m (and saved
 * quantized to that). The view meshes ChunkCells³ cells at a time (only the chunks a dig touched are remeshed).
 */
export interface DirtTuning {
  CellSize: number;
  DigRadius: number;
  DigStep: number;
  NoiseAmp: number;
  NoiseScale: number;
  Range: number;
  ChunkCells: number;
  /** Plain soil blocks (digging overhaul phase B): grid size, m. */
  SoilChunk: number;
  /** A root tip digs this big a ball in plain soil, m. */
  SoilDigRadius: number;
  /** Soil dirt starts this far under the ground (its surface hides just under the terrain); tips dig below it, m. */
  SoilSkySink: number;
  SoilSeed: number;
  /** Phase C: a cut-off lump bigger than this many sample points stays (counts as held). */
  CollapseMaxPoints: number;
}

/** Damage to the ground's surface (game/surface/groundDamage.ts, digging overhaul phase D). */
export interface GroundDamageTuning {
  /** Grid cell, m. */
  Cell: number;
  /** A tip marks again after moving this far, m. */
  ScarStep: number;
  /** Tips within this of the ground (above or below) scar it, m. */
  ScarHeight: number;
  ScarRadius: number;
  /** A root tip shallower than this breaks through (its soil tunnel reaches the surface), m. */
  HoleDepth: number;
  HoleRadius: number;
  /** Torn ring round a hole, m beyond its edge. */
  HoleRimRadius: number;
  /** No holes this close to the trunk, m. */
  TrunkKeepOut: number;
  /** Scar where a skill hit lands, m. */
  SkillScarRadius: number;
}

/** Where bodies (the spirit, creatures) can stand and move, over the ground and down in the dug spaces under it
 *  (game/underground/walkSpace.ts, connected underground phase 1). Distances in m. */
export interface WalkSpaceTuning {
  /** The terrain is a solid lid this thick, except at openings (holes, trenches, cave mouths). */
  Lid: number;
  /** Feet this far under the ground still count as on the surface. */
  SurfaceSlack: number;
  /** Highest step a body climbs at once (more is a wall). */
  StepUp: number;
  /** Under an opening, a body climbs out from this deep at most. */
  ClimbOut: number;
  /** Floor search step. */
  ScanStep: number;
  /** Deepest a floor is searched for under a body. */
  MaxDrop: number;
  /** Points round a body's middle checked for room. */
  SideSamples: number;
}

/** Creatures underground (connected underground phase 3; world/creatureUnder.ts). Seconds are world seconds. */
export interface CreatureUnderTuning {
  /** Body radius = this × half its model's narrower footprint side; height = HeightShare × its model's height. */
  RadiusShare: number;
  HeightShare: number;
  /** A wild walker's wander picks a nearby opening it fits with this chance (it is curious about holes and caves). */
  EnterChance: number;
  /** m: how far it looks for an opening. */
  SeekRadius: number;
  /** Underground this long, a wild walker heads back out (climbing out where it can, else toward where it came in). */
  StaySeconds: number;
  /** Underground this long, it scrambles out where it came in (QUIRK: a hop up to that spot). */
  MaxSeconds: number;
  /** Wild flyers: every VisitCheckSeconds, VisitChance to visit a cave mouth within SeekRadius of home, for VisitSeconds,
   *  hovering inside it on an orbit of VisitOrbit m. */
  VisitCheckSeconds: number;
  VisitChance: number;
  VisitSeconds: number;
  VisitOrbit: number;
}

/** Breaking the world's trees and rocks (game/surface/sceneryBreaks.ts, digging overhaul phase E). Shares are of the
 *  item's size: a tree's height, a giant's or rock's scale. */
export interface SceneryBreakTuning {
  /** A tip checks again after moving this far, m. */
  ScanStep: number;
  /** A tip this close to a trunk or rock's surface hits it, m. */
  TipReach: number;
  /** Tree trunk radius, share of its height (at least TrunkMin m). */
  TrunkShare: number;
  TrunkMin: number;
  /** Trunk hit up to this share of the height (the crown above does not count). */
  TrunkTop: number;
  /** A root tip this far under a tree's foot undermines it, m. */
  UndermineDepth: number;
  GiantTrunkShare: number;
  GiantTrunkTop: number;
  /** Rock centre height and radius, shares of its scale. */
  RockCentre: number;
  RockShare: number;
  /** A skill hit breaks every trunk / rock within this, m. */
  StrikeRadius: number;
  /** Search box margin round a tip (at least the biggest item's radius), m. */
  QueryPad: number;
}

/** Root skills on surface things (user 2026-12-06, game/growth/rootSurfaceActions.ts). */
/**
 * Underground sources tied to things on the surface (user 2026-12-06): an aquifer under each pond (unlimited water;
 * under an essence pond it gives Life Essence instead, one per EssenceSecondsPerUnit, taken from the pond), the roots of
 * every map tree (an unlimited slow mix through Connect) and the roots of plants and mushrooms (the plant's own stock).
 */
/**
 * Action motion (user 2026-12-06, game/growth/limbLunge.ts): before an action on a thing runs, the tip snaps toward it
 * and grows SpeedFactor times faster until it stabs into it (Impale / Strike / Break: StabInto of its radius) or
 * touches it (TouchGap), or MaxSeconds pass, or growth is blocked. The limb keeps the length.
 */
export interface LungeTuning {
  SpeedFactor: number;
  MaxSeconds: number;
  StabInto: number;
  TouchGap: number;
  ExtraRange: number; // m past the limb's reach a target may be looked for
  /** A surface thing's body: min(select radius, SurfaceBodyMax) * SurfaceBodyFit (select radii are generous). */
  SurfaceBodyMax: number;
  SurfaceBodyFit: number;
}

export interface LinkedSourceTuning {
  AquiferDepth: number; // m of soil between the pond floor and the aquifer's top
  AquiferRadiusScale: number; // of the pond's radius
  AquiferMaxRadius: number;
  AquiferThickness: number; // m, vertical half size of the water lens
  AquiferAbsorbChunk: number;
  AquiferConnectPerSecond: number;
  EssenceSecondsPerUnit: number;
  TreeRootDepth: number;
  TreeRootSpread: number; // m the root clump spreads out from under the trunk
  TreeRootRadius: number; // reach sphere of the clump
  TreeWaterPerSecond: number;
  TreeNutrientsPerSecond: number;
  TreeEnergyPerSecond: number;
  PlantRootDepth: number;
  PlantRootRadius: number;
  PlantConnectPerSecond: number;
}

export interface RootSurfaceTuning {
  /** m added to the root's reach for surface things (measured to their select radius). */
  ExtraReach: number;
  /** m past reach before a wrapped creature / tapped source is let go. */
  HoldSlack: number;
  WrapEnergy: number;
  WrapHitSeconds: number;
  /** Damage per squeeze, before the Attack bonus / tier factor of a normal hit. */
  WrapDamage: number;
  NutrientsPerHit: number; // Nutrients per point of squeeze damage
  ConnectRatePerSecond: number; // of each resource the source holds
}

/** Tap-to-act in control mode: picking what was tapped and growing the tip to it. */
export interface AutoGrowTuning {
  /** Stops this fraction of the action's reach away from the target (so it is surely in reach). */
  ArriveFraction: number;
  /** Cap on reach * (1 - ArriveFraction), so long reaches (skills) do not over-grow. */
  ArriveMarginMaxMetres: number;
  /** The stuck timer only runs while the tip heads within this angle of the target (not while turning). */
  AlignDegrees: number;
  /** Gives up when the tip has not got closer for this long, even while still turning. */
  TurnGraceSeconds: number;
  /** Gives up when the tip got less than StuckProgressMetres closer in this many world seconds. */
  StuckSeconds: number;
  StuckProgressMetres: number;
  /** Tap hit sphere: max(PickRadiusMin, object radius x PickRadiusScale). */
  PickRadiusMin: number;
  PickRadiusScale: number;
  /** m from the camera: underground (fog) / above ground. */
  PickMaxDistance: number;
  SurfacePickMaxDistance: number;
}

/** Throws with the offending key if a number is missing or not finite / not positive where needed. */
export function validateGrowthTuning(g: GrowthTuning): GrowthTuning {
  const check = (section: string, obj: object, positive: string[]) => {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`growthTuning ${section}.${k} is not a number`);
    }
    for (const k of positive) {
      const v = (obj as Record<string, unknown>)[k];
      if (typeof v !== 'number' || !(v > 0)) throw new Error(`growthTuning ${section}.${k} must be > 0`);
    }
  };
  const limbPositive = ['StartLength', 'StartRadius', 'MinRadius', 'MinLength', 'SegmentLength', 'MaxPoints', 'GrowSpeed', 'RetractSpeed', 'MaxLength', 'MaxTips', 'MaxHealth', 'SplitCount', 'ChildStartLength', 'ReachRadius'];
  check('Combine', g.Combine, ['MaxLimbs']);
  if (!(g.Path && g.Path.LoopCutFraction > 0 && g.Path.LoopMinBack >= 2 && g.Path.LoopWindow >= g.Path.LoopMinBack && g.Path.SteeredStubLength >= 0 && g.Path.ThinKeepFraction > 0.2 && g.Path.ThinKeepFraction < 0.95)) throw new Error('growthTuning Path: LoopCutFraction > 0, LoopMinBack ≥ 2, LoopWindow ≥ LoopMinBack, SteeredStubLength ≥ 0, 0.2 < ThinKeepFraction < 0.95');
  if (!(g.Combine.MaxLimbs >= 2)) throw new Error('growthTuning Combine.MaxLimbs must be ≥ 2');
  if (!(g.Combine.TaprootBonusPerLimb >= 0 && g.Combine.TaprootDepthScale >= 1)) throw new Error('growthTuning Combine: TaprootBonusPerLimb ≥ 0, TaprootDepthScale ≥ 1');
  if (!(g.Combine.FollowSpeedScale >= 1 && g.Combine.CoilStep > 0 && g.Combine.AttachDistance > 0 && g.Combine.CoilTwistPerMetre >= 0)) throw new Error('growthTuning Combine: FollowSpeedScale ≥ 1, CoilStep > 0, AttachDistance > 0, CoilTwistPerMetre ≥ 0');
  check('Roots', g.Roots, limbPositive);
  check('Branches', g.Branches, limbPositive);
  check('Vines', g.Vines, [...limbPositive, 'MaxHeight', 'LeafSpacing']);
  for (const kind of [g.Roots, g.Branches, g.Vines]) {
    if (kind.MinLength > kind.StartLength) throw new Error('growthTuning MinLength must be <= StartLength');
    if (kind.MaxLength / kind.SegmentLength + 4 > kind.MaxPoints) throw new Error('growthTuning MaxPoints too small for MaxLength');
  }
  if (g.Branches.AttachHeights.length < g.Branches.StartCount) throw new Error('growthTuning Branches.AttachHeights needs one height per branch');
  check('Underground', g.Underground, ['AreaHalfExtent', 'MaxDepth', 'GridCellSize', 'AbsorbChunk']);
  if (g.Underground.MinDepth >= g.Underground.MaxDepth) throw new Error('growthTuning Underground.MinDepth must be < MaxDepth');
  const ly = g.Underground.Layers;
  if (!ly || !(ly.TopsoilDepth > 0 && ly.SubsoilDepth > ly.TopsoilDepth && ly.SubsoilDepth < g.Underground.MaxDepth)) throw new Error('growthTuning Underground.Layers: need 0 < TopsoilDepth < SubsoilDepth < MaxDepth');
  check('SoilCreatures', g.SoilCreatures, ['GrubHealth', 'BeetleHealth', 'BiteInterval', 'CheckInterval']);
  check('Camera', g.Camera, ['GlideSeconds', 'ControlFieldOfView']);
  check('Atmosphere', g.Atmosphere, ['FogFar', 'BlendDepth']);
  check('AutoGrow', g.AutoGrow, ['ArriveFraction', 'ArriveMarginMaxMetres', 'AlignDegrees', 'TurnGraceSeconds', 'StuckSeconds', 'StuckProgressMetres', 'PickRadiusMin', 'PickRadiusScale', 'PickMaxDistance', 'SurfacePickMaxDistance']);
  check('RootSurface', g.RootSurface, ['WrapHitSeconds', 'ConnectRatePerSecond']);
  check('Lunge', g.Lunge, ['SpeedFactor', 'MaxSeconds']);
  check('Tunnels', g.Tunnels, ['Widen', 'MinRadius', 'MatchDistance', 'MaxNodes']);
  check('GroundDamage', g.GroundDamage, ['Cell', 'ScarStep', 'ScarHeight', 'ScarRadius', 'HoleDepth', 'HoleRadius', 'HoleRimRadius', 'TrunkKeepOut', 'SkillScarRadius']);
  check('WalkSpace', g.WalkSpace, ['Lid', 'SurfaceSlack', 'StepUp', 'ClimbOut', 'ScanStep', 'MaxDrop', 'SideSamples']);
  check('CreatureUnder', g.CreatureUnder, ['RadiusShare', 'HeightShare', 'SeekRadius', 'StaySeconds', 'MaxSeconds', 'VisitCheckSeconds', 'VisitSeconds', 'VisitOrbit']);
  if (!(g.CreatureUnder.EnterChance >= 0 && g.CreatureUnder.EnterChance <= 1 && g.CreatureUnder.VisitChance >= 0 && g.CreatureUnder.VisitChance <= 1 && g.CreatureUnder.MaxSeconds > g.CreatureUnder.StaySeconds))
    throw new Error('growthTuning CreatureUnder: chances in [0, 1], MaxSeconds > StaySeconds');
  check('SceneryBreak', g.SceneryBreak, ['ScanStep', 'TipReach', 'TrunkShare', 'TrunkMin', 'TrunkTop', 'UndermineDepth', 'GiantTrunkShare', 'GiantTrunkTop', 'RockCentre', 'RockShare', 'StrikeRadius', 'QueryPad']);
  check('Dirt', g.Dirt, ['CellSize', 'DigRadius', 'DigStep', 'Range', 'ChunkCells', 'SoilChunk', 'SoilDigRadius', 'SoilSkySink']);
  check('Caves', g.Caves, ['Count', 'DistanceMax', 'MouthRadius', 'HallDepth', 'HallRadius', 'RampSlopeDeg']);
  check('Nests', g.Nests, ['DistanceMax', 'SpawnSeconds', 'ClearDigM3', 'QueenHealth', 'AntHealth', 'AntSpeed', 'WanderMax']);
  check('LinkedSources', g.LinkedSources, ['EssenceSecondsPerUnit', 'TreeRootRadius', 'PlantRootRadius', 'AquiferMaxRadius']);
  if (g.AutoGrow.ArriveFraction > 1) throw new Error('growthTuning AutoGrow.ArriveFraction must be <= 1');
  return g;
}

export const GROWTH: GrowthTuning = validateGrowthTuning(raw as unknown as GrowthTuning);
