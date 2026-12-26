// Browser-only tuning (rendering budget, saving, layout of the HTML overlay). Gameplay numbers
// stay in src/data/tuning.json, which is the same file the Unreal project uses.

export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityPreset {
  pixelRatioCap: number; // device pixel ratio is capped to this
  shadows: boolean;
  shadowMapSize: number;
  grassFraction: number; // fraction of World.GrassClumps / SmallFerns / TinyFlowerPatches
  antialias: boolean;
  drawDistance: number; // metres; the fog's far end (camera far plane 1.5×) and how far open-world terrain is drawn
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  high: { pixelRatioCap: 1.5, shadows: true, shadowMapSize: 2048, grassFraction: 1, antialias: true, drawDistance: 700 },
  medium: { pixelRatioCap: 1.25, shadows: true, shadowMapSize: 1024, grassFraction: 0.65, antialias: false, drawDistance: 560 },
  low: { pixelRatioCap: 1, shadows: false, shadowMapSize: 512, grassFraction: 0.35, antialias: false, drawDistance: 420 },
};

/** Galaxy Note 10 class phones start here; the auto step-down lowers it if needed. */
export const DEFAULT_QUALITY: QualityLevel = 'medium';

/** Colour grade after tone mapping (render/colorGrade.ts), part of "Bloom & colour grade" in Settings: the
 *  tutorial's final touch, a little more colour and a little less contrast for a soft, painted look. */
export const ColorGrade = {
  saturation: 1.15, // × colour away from grey (1 = unchanged)
  contrast: 0.92, // × distance from mid grey (1 = unchanged, < 1 = flatter)
  midGrey: 0.5, // display value contrast pivots around
  lift: 0.015, // added to the darkest shadows (fades out by mid grey), so night shade never crushes to black
};

export const AutoQuality = {
  sampleSeconds: 4, // average frame time over this window
  stepDownBelowFps: 26, // average below this -> lower resolution / quality
  warmupSeconds: 3, // ignore the first seconds after load (shader compiles)
  pixelRatioStep: 0.15, // first reduce pixel ratio by this...
  minPixelRatio: 0.75, // ...down to this, then drop shadows
};

export const Render = {
  culledPropUpdateEvery: 4, // props out of view (culled) update every Nth frame with the summed time step
  nearPlane: 0.05, // metres; the camera sits a few cm from the sapling's leaves
  referenceAspect: 16 / 9, // Unreal FOVs are horizontal at 16:9 (MaintainYFOV); converted to vertical with this
  toneMappingExposure: 1.0,
  shadowRadiusM: 34, // half-size of the sun's shadow box around the sapling (was 22; 34 lets the forest edge shade the clearing)
  shadowBias: -0.0004,
  shadowNormalBias: 0.02,
  sunDistanceM: 60,
  luxToIntensity: 0.38, // Atmosphere.SunIntensityLux (Unreal lux) -> three.js light intensity
  skyLightToHemisphere: 1.6, // Atmosphere.SkyLightIntensity -> hemisphere light intensity (shade ~ a quarter of sunlit)
  skyTopColor: 0x6fa6d6, // the sky dome's top only
  skyHorizonColor: 0xcfe3d8,
  skyFillColor: 0xc4d2dc, // the daytime hemisphere (sky fill) colour: soft and pale, so shaded sides are not navy
  groundBounceColor: 0x8a8358, // light bounced up from the mossy ground (lights undersides warm)
  windSpeed: 1.6, // radians per second (same look-dev values as Scripts/setup_project.py)
  windPhaseScale: 0.4, // per metre
  windAmplitudeM: [0.03, 0.0, 0.02] as const,
  depletedTint: [0.42, 0.38, 0.3] as const,
  highlightGlow: 1.6,
  emissiveStrength: 2.2,
  waterOpacity: 0.72,
  moteGlowScale: 3, // a mote point is drawn this many times its Unreal sphere size (soft glow halo)
  fogHaze: 0.45, // open world (render/fogCurve.ts): fog close by rises to this ...
  fogHazeFraction: 0.12, // ... by this fraction of the way to the far end, then to solid at the far end
  occludeRadiusM: 3.2, // scenery trees within this distance of the camera -> followed-body line turn see-through (render/occluder.ts)
  occludeEdgeM: 1.0, // the see-through fades out over this last stretch of the radius
  occludeFocusGapM: 0.8, // ...but not this close to the followed body (its own surroundings stay solid)
  occludeNearM: 6, // ...and every scenery tree part closer than this to the camera (a crown overhead)
  occludeMaxHidden: 0.9, // at most this share of the pixels is dropped (dither), so the tree still reads as there
};

/** Combine picking (limbControl.ts): a tap that misses every limb takes the same-kind limb passing closest on screen
 *  within this share of the screen height. */
export const CombinePick = { screenFraction: 0.12 };

/** Combined limbs (limbBraid.ts): the thick part is drawn as the limbs twisting around a thinner core, not one fat
 *  tube (user 2026-12-12: "they spin around each other and wrap around each other so the branch has depth").
 *  Gameplay radius is unchanged; only the drawing splits it. */
export const BraidLook = {
  coreShare: 0.35, // of the extra radius the core tube keeps (the strands make up the rest)
  strandShare: 0.62, // strand radius = (full radius - core radius) x this
  embed: 0.45, // strand centre sits this many strand radii outside the core surface
  minStrandRadius: 0.025, // m
  maxStrands: 8, // drawn; more combined limbs still count for gameplay
  twistPerMetre: 0.9, // turns per m along the limb
  spinSpeed: 0.55, // rad/s the strands keep turning around each other
  weave: 0.28, // in-and-out of neighbouring strands (over/under), fraction of the orbit
  weaveRate: 2, // in-and-out cycles per turn
  flareLength: 0.7, // m over which the strands come out of the core where combining started
  convergeLength: 0.45, // m before the tip where they meet again
  samplesPerTurn: 14,
  maxSamples: 180, // per strand
  sides: 8,
  shadeJitter: 0.14, // per-strand brightness spread
  innerShade: 0.4, // darkening on the side facing the core (depth between strands)
};

/** Falling leaves / petals / spores around the camera (world/areaFall.ts); each area's own look is in
 *  worldTuning.json `Fall`. */
export const AreaFallLook = {
  count: 900, // particles in the pool (Amount 1 shows all of them on high quality)
  qualityShare: { high: 1, medium: 0.6, low: 0.3 } as Record<QualityLevel, number>,
  boxWidth: 22, // m, the wrapped box around the camera (x and z)
  boxHeight: 12, // m
  sizeScale: 2.4, // × each area's Fall.Size: real-size leaves read as specks on a phone screen
  edgeFade: 0.22, // share of the box near its sides where particles fade out
  swayRate: 0.9, // side-to-side swings per second (each particle ±40%)
  spinRate: 1.7, // tumbles per second (each particle ±60%)
  leafWidth: 0.42, // leaf ellipse's short side vs its long side
  sizeJitter: 0.5, // each particle's size 1 ± this / 2
  maxPointPx: 72, // clamp so a leaf right at the lens does not fill the screen
  litFloor: 0.35, // a lit (Glow 0) leaf is never darker than this × its colour at night
};

/** The sky dome's sun disc, haze and clouds (render/skyDome.ts). */
export const SkyLook = {
  hazeColor: 0xf2dcc0, // warm band just above the horizon
  hazeStrength: 0.35,
  hazeFalloff: 9, // how fast the haze fades going up
  glowPower: 24, // soft glow around the sun (higher = tighter)
  glowStrength: 0.45,
  discInner: 0.99985, // cos of the disc's solid radius
  discEdge: 0.9996, // cos of where the disc's soft edge ends
  discStrength: 2.2,
  cloudCover: 0.42, // 0 clear .. 1 overcast (areas add Grade.Clouds)
  cloudSoftness: 0.22,
  cloudScale: 1.6,
  cloudCurve: 0.18, // flattens the cloud layer near the horizon
  cloudSpeed: 0.006, // drift per second
  cloudOctaves: 4,
  cloudColor: 0xf6f8fa,
  cloudShade: 0xb8c2cc, // thick cloud cores
  cloudSunLit: 0.35, // silver lining towards the sun
  cloudHorizonFade: 0.12,
};

/** Dawn / dusk colours, stars and moonlight (render/twilight.ts, render/skyDome.ts). */
export const Twilight = {
  horizonColor: 0xf09868, // sky horizon and haze at dawn / dusk
  topColor: 0x6a6aa8, // sky top drifts to dusky violet
  sunColor: 0xff9a50, // the low sun
  fogColor: 0xc89078, // warm haze in the fog
  cloudColor: 0xf6a88a, // clouds catch pink-orange light
  horizonMix: 0.75,
  topMix: 0.35,
  fogMix: 0.45,
  sunMix: 0.7,
  nightSideShare: 0.45, // the glow is weaker on the night side of dusk / dawn
  nightCloudColor: 0x1c2234, // clouds at night (dark, faintly moonlit)
  moonBoost: 1.5, // moon light × this (web only)
  moonSkyColor: 0x5a6a96, // night sky light drifts to a softer moon blue-grey...
  moonSkyMix: 0.5,
  nightSkyBoost: 1.6, // ...and is this much brighter, so the forest reads as moonlit
  starScale: 120, // star grid cells across the dome (higher = smaller, denser)
  starDensity: 0.22, // share of cells holding a star
  starSize: 0.09, // radius in cells
  starBrightness: 1.6,
  starTwinkle: 2.2,
};

/** Light shafts from the sun (render/godRays.ts, High quality only, inside the bloom chain). */
export const GodRays = {
  samples: 24, // taps along each ray (cost)
  density: 0.85, // how far towards the sun the taps reach (share of the way)
  decay: 0.95, // each tap counts this much less than the one before
  weight: 1.6,
  threshold: 0.45, // only pixels brighter than this (open sky near the sun) cast shafts
  strength: 0.7,
  reach: 0.55, // shafts fade out this far (screen heights) from the sun
  aspectGuess: 2.0, // screen width / height used for that distance (phones in landscape)
  facingFull: 0.5, // full strength once the view is within ~60° of the sun
  offScreenFade: 0.6, // fades out as the sun moves this far (clip units) beyond the screen edge
};

/** Depth of field (render/depthOfField.ts, High quality only, inside the bloom chain, straight after the scene): the far
 *  distance goes soft. Visual upgrade queue #12. */
export const DepthOfField = {
  start: 45, // m from the camera: sharp until here
  end: 160, // m: full blur from here on (the sky too)
  maxBlur: 0.0035, // blur radius at full, as a share of the screen height (≈ 2.9 px at 820 px)
  taps: 12, // samples in a disc (golden-angle spiral)
};

/** Soft contact shadows (render/ambientOcclusion.ts, High quality only, inside the bloom chain). */
export const AmbientOcclusion = {
  radius: 1.2, // metres around each pixel that can shade it
  distanceExponent: 1.5,
  thickness: 1.5, // metres; deeper gaps than this do not count as occluding
  scale: 1,
  distanceFallOff: 1,
  samples: 12,
  denoiseSamples: 8,
  denoiseRadius: 8,
  intensity: 0.8, // 0 off .. 1 full darkening
  resolutionScale: 0.5, // the AO buffers' size relative to the screen (cost)
};

/** Scenery tree shapes (world/terrain/treeShapes.ts): organic trunks with root flare, canopy clumps on
 *  branches, a few seeded variants per kind. Sizes are fractions of the tree's height (models are 1 m). */
export const TreeShape = {
  variants: 4, // shapes per kind (conifer, broadleaf); dead trees use deadVariants
  deadVariants: 2,
  maxTrianglesNear: 600, // budget checked by the unit test, at leafRefHeight (3-square leaf card clusters)
  maxTrianglesNearTall: 1400, // the same at 17 m, the tallest forest tree (more clusters, same leaf size)
  maxTrianglesFar: 48,
  trunkSides: { near: 6, far: 3 },
  flare: 2.3, // root flare radius × the trunk radius at the ground
  flareFlutes: 0.35, // alternate flare vertices pushed out by this share (roots)
  bend: 0.035, // max sideways wander of the trunk's mid points
  roots: 5, // root buttresses flaring from the trunk's foot (near models)
  rootReach: 0.085, // how far out a root reaches from the trunk axis
  rootDepth: 0.03, // how far below the ground its tip goes (anchors on slopes)
  rootHeight: 0.07, // where on the trunk a root starts
  branches: 3, // primary broadleaf branches, each ending in a clump
  branchAngleDeg: [42, 60] as const, // primary branches lean this far from upright
  branchLength: [0.15, 0.2] as const,
  twigs: 2, // filler puffs between neighbouring side puffs (one cloud of leaves)
  twigAngleDeg: 30, // extra lean of a twig away from its primary
  canopyGap: 1.0, // puff radius × this: lower = more sky through the canopy
  puffSquash: 0.82, // broadleaf puffs' height / width
  coniferSquash: 0.78, // conifer tier puffs' height / width
  clumpJitter: 0.1, // share each puff vertex is pushed in / out (lumpy, not spheres)
  clumpShadeInner: 0.62, // vertex colour × this on the canopy's inner side (cool and dark inside)
  clumpHueJitter: 0.05, // per-clump colour wobble
  coniferTiers: { near: 6, far: 1 }, // near: round puffs stacked up the trunk plus a small tip puff
  farPuff: 0.27, // far trees: one puff this wide (× the height) for the whole canopy
  farConiferSquash: 1.5, // far conifers' one puff is this much taller than wide
  rocks: 2, // small rocks baked at the foot of near trees
  grassBlades: 6, // grass blades baked at the foot of near trees
  rockColor: [0.32, 0.31, 0.29] as const,
  grassColor: [0.16, 0.3, 0.08] as const,
  cardQualities: ['high', 'medium'] as const, // with leaf puffs on: qualities that add the fringe cards (Low: puffs only)
  leafPuffs: false, // false: no green puff meshes, every canopy is made only of leaf cards (user, 2026-12-19)
  cardsPerClump: 6, // leaf cards wrapping each leaf puff (when leafPuffs is on)
  cardsPerClumpFill: 8, // card clusters filling each near clump when there is no puff behind them
  farCards: 6, // card clusters filling a far tree's one canopy clump
  giantCardsPerBlob: 8, // card clusters filling each of an Elder Grove giant's 5 crown blobs (at the reference size)
  // Same leaf size on every tree (user, 2026-12-19: "Bigger trees have bigger leafs fix that instead just add more
  // leaf clusters for them"): near-detail leaf cards are this many metres across in the world (± the 20% jitter);
  // a bigger tree gets more clusters per clump (treeShapes.ts clusterPlan).
  leafCardMetres: 2.0,
  leafRefHeight: 10, // m: the tree height cardsPerClumpFill was tuned at (buildTree's default)
  leafMinClusters: 3, // per clump, however small
  leafMaxClusterScale: 12, // at most this × the base clusters per clump (giant crowns: cards somewhat bigger past it)
  leafSizeBuckets: 3, // forest trees: near models built at this many heights per kind (log-spaced over the kind's range)
  // Baked leaf shade (user, 2026-12-19, "Inner leaves darker"): brightness of a cluster at the clump's inner edge
  // (rising to 1 at its outside), and how much darker a cluster gets on the crown's underside (× how much it faces down).
  aoDeep: 0.7,
  aoUnder: 0.28,
  // Each card is a cluster of 3 squares through one centre (user, 2026-12-19): two upright ones crossing at
  // cardCross radians, and one lying sideways through the middle of both.
  cardCross: Math.PI / 2,
  cardInner: 0.3, // cards sit between this and cardOut × the clump radius from its centre (a full, see-through-free volume)
  cardSize: 1.35, // × the puff radius
  cardOut: 0.95, // cards sit this far out on the puff (× its radius)
  // Leaf picture (user, 2026-12-19): a bunch of small leaves at random spots and angles, with bare gaps all round.
  cardLeaves: 60, // small leaves scattered over the card texture
  cardLeafGap: 0.55, // a new leaf's base must be at least this × its length from every other leaf's base (leaves gaps)
  cardTexturePx: 256, // card texture size (square)
  cardBlurPx: 1, // alpha blur radius (keeps the alpha-cut outline smooth without rounding the tips off)
  cardToneBlurPx: 1, // px box radius (two passes) blurring the leaves' shading too: a slightly soft picture (user 2026-12-20)
  cardLeafLength: [0.09, 0.15] as const, // leaf length range (× the card)
  cardLeafWidth: [0.025, 0.04] as const, // leaf half-width range at its widest (× the card)
  cardLeafTone: [0.8, 1.0] as const, // per-leaf brightness (the texture multiplies the leaf colour)
  cardVein: 0.14, // extra brightness along each leaf's midrib
  cardVeinWidth: 0.12, // midrib half-width (× the leaf's half-width there)
  cardBaseShade: 0.82, // leaf brightness at its stalk end, rising to full by a third of the way out
  cardRimShade: 1, // brightness on each leaf's outer rim; 1 = no outline (user: no lines on the edges)
  cardRim: 0.22, // rim width (× the leaf's half-width there)
};

/** Stylised foliage shading for every tree (render/foliageShader.ts): a soft two-tone ramp on half-lambert
 *  with a raised ambient floor, normals blended towards each canopy clump's centre (reads as one soft
 *  volume, not facets), a rim light, and a warm glow through the leaves when the sun is behind them. */
export const FoliageLook = {
  sphereNormals: 0.9, // 0 mesh normals .. 1 fully spherical per clump
  crownNormals: 0.5, // scenery-tree leaves: 0 clump spheres only .. 1 one sphere round the whole crown (user: whole-crown shading)
  // Dappled light (user, 2026-12-19): how far other leaves' shadows push a leaf into the crown's shade (0 none, 1 fully).
  dappleStrength: 0.85,
  rampEdge: 0.5, // half-lambert value where light turns to shade
  rampSoftness: 0.12, // crisp cel step (0.24 = softer)
  shadeLevel: 0.28, // the shaded side keeps this much of the sun
  barkShadeLevel: 0.18,
  ambientBoost: 1.25, // sky light × this (higher floor, no black undersides)
  rimStrength: 0.35,
  rimPower: 3,
  translucency: 0.2, // backlit glow through leaves (0.15–0.25)
  translucencyPower: 4,
  translucencyGain: 3, // the glow's brightness × translucency (it only shows looking towards the sun)
  translucencyTint: [1.0, 0.95, 0.55] as const, // the glow is warmer than the leaf colour
  hueJitter: 0.06, // per-tree hue shift (radians of hue rotation × 1/π), from a world-position hash
  saturationJitter: 0.12,
  valueJitter: 0.14,
  cardAlphaTest: 0.45,
  cardSoftEdges: true, // leaf outlines fade over a pixel where the renderer has antialiasing (alpha to coverage)
  // Picture-leaf cards fade out as they turn edge-on to the camera (|cos| of the view angle: fully gone below
  // the first, fully shown above the second), so side-on cards never show as thin lines.
  cardEdgeFade: [0.12, 0.35] as const,
  // Coloured shade (the canopy-light trick from the stylised-tree tutorial, done in the shader): the
  // shaded side and the sky fill are tinted towards a cool colour instead of only getting darker.
  shadeTintDay: [0.55, 0.85, 1.0] as const, // teal-blue
  shadeTintNight: [0.45, 0.55, 1.0] as const, // moonlit blue
  shadeTintStrength: 0.55, // 0 = plain darker shade .. 1 = fully the tint colour in deep shade
  barkShadeTint: 0.4, // × shadeTintStrength on bark (leaves get the full amount)
  upNormal: 0.45, // leaf normals lean up by this (fluffy, lit from the top) after the clump rounding
};

/** Stylised rocks (world/terrain/rockStyle.ts, render/rockLook.ts): the tree tutorial's rock ideas — flat
 *  lumpy facets, soft colour splotches, lighter painted edges, a darker foot and a grass cap on top. */
export const StoneStyle = {
  splotchScale: 7, // splotch noise frequency (per model metre; models are ~1 m)
  splotch: 0.18, // splotches lighten / darken the colour by up to this share
  edgeGain: 6, // how sharply a corner must bend to count as an edge (higher = more edges)
  edgeLight: 0.6, // edges are this much lighter (the painted cavity highlight)
  footHeight: 0.35, // the bottom share of the rock that darkens towards the ground
  footShade: 0.72, // colour × this at the very bottom
  capFromNy: 0.72, // faces whose normal points up more than this get grass
  capSoftness: 0.18, // the grass fades in over this much of the normal's y
  capRagged: 0.12, // noise on the grass edge
  capColor: [0.26, 0.42, 0.13] as const, // the grass on top (linear rgb)
};

/** Tree wind (render/foliageShader.ts): the whole tree bends from its base with slow world-space gusts
 *  (neighbours move together), leaves add a quick flutter. */
export const FoliageWind = {
  directionDeg: 35, // the way the wind blows, from +x towards +z
  bendM: 0.18, // m the top of a tree leans at an average gust
  gustM: 0.22, // m extra at a full gust
  gustScale: 0.025, // gust noise per metre (smaller = wider gust patches)
  gustSpeed: 0.6, // noise units per second the gust field drifts downwind
  swayHz: 0.35,
  swayM: 0.06, // m of back-and-forth sway on top of the lean
  flutterM: 0.035, // m leaf flutter
  flutterHz: 2.2,
  // Smaller trees bend less (× the bend / gust / sway / flutter above):
  saplingScale: 0.25, // the player's tree
  branchLeafScale: 0.08, // single leaves along the player's grown branches
  helperScale: 0.15, // Seed Nurture helper trees
  groundCoverScale: 0.2, // grass tufts, flowers and ferns (world/terrain/groundCover.ts)
};

/** Grass, flowers and ferns share the stylised foliage look (render/foliageShader.ts): every vertex is a
 *  leaf, and its sphere normal points away from a centre this far below the tuft's foot, so a tuft shades
 *  like a low dome (top-lit, the tutorial's "normals up") instead of flat blades. */
export const GroundCoverLook = {
  domeDepthM: 0.6, // m below the foot (deeper = flatter, more straight-up normals)
  colourScale: 0.7, // × the cover's vertex colours: the foliage light (raised shade floor, rim) is brighter than plain Lambert, so this keeps tufts blending into the ground
};

/** The stylised look on the player's own tree (world/saplingFoliage.ts): the wasm core's leaf pieces are
 *  grouped into clumps (one centre each, for the spherical normals) and graded cool low -> warm high. */
export const SaplingFoliage = {
  clumpCell: 0.3, // × the canopy height: leaf pieces whose centres share a cell of this size form one clump
  gradientLow: [0.72, 0.82, 0.9] as const, // leaf colour × this at the canopy bottom (cooler, darker)
  gradientHigh: [1.12, 1.08, 0.82] as const, // × this at the top (warmer, lighter)
  innerShade: 0.75, // × on the canopy's inner side
  barkBaseShade: 0.6, // bark colour × this at the ground (dirt / occlusion), fading out by barkBaseHeight
  barkBaseHeight: 0.12, // m
  branchLeafClumpOffset: 0.6, // × leaf size: the sphere centre sits this far behind a branch leaf
};

/** The mini world map's tiny forest (world/worldMapScene.ts): the forest's own trees, in metres. */
export const WorldMapTrees = {
  height: 5.2, // a ring tree's height (× jitter)
  jitter: [0.8, 1.2] as const, // height range, × height
  bigHeight: 10, // the big tree in the middle
};

/** The leaves along grown branches as small sprigs of leaf-picture cards (world/growth/leafSprig.ts). */
export const BranchLeafCards = {
  cardScale: 2.6, // one card is this × the branch LeafSize across
  radiusScale: 0.9, // the sprig's cluster radius = this × LeafSize
  clusters: 1, // base clusters per sprig
  lift: 0.5, // the sprig's centre sits this × LeafSize out along the leaf direction
};

/** The player's tree in the leaf-picture style (world/saplingLeafCards.ts, user 2026-12-20: "all the trees ... fix with
 *  the new leaf style"): every leaf clump of the core's tree is drawn as clusters of leaf cards, like the forest. */
export const SaplingLeafCards = {
  cardMetres: 0.42, // m across, one leaf card (the forest's are TreeShape.leafCardMetres; a sapling is small)
  clustersPerClump: 6, // base clusters per clump (more on bigger clumps, as the forest's clusterPlan)
  radiusPad: 1.1, // a clump's radius = its farthest leaf vertex from the clump centre × this
  minRadius: 0.1, // m: a clump is at least this round
  windPower: 1.5, // wind weight = (height / tree height)^this (the forest's finish() uses 1.5)
  // m from the camera: leaf cards are gone nearer than [0] and whole beyond [1]. The eye view sits in the crown;
  // without this the cards fill the screen (other views are farther than [1]).
  nearFade: [0.6, 1.4] as const,
};

export const Save = {
  storageKey: 'tree-evolution.save.v1',
  intervalSeconds: 5,
};

export const Ui = {
  unitsShortSide: 1080, // same DPI rule as the Unreal HUD
  panelRefreshSeconds: 0.25,
  fadeSeconds: 0.15,
  toastFadeSeconds: 0.4,
  deltaLabelSeconds: 1.4,
  valueCountSpeed: 8, // displayed bar values approach the real ones at this rate (1/s)
  sensitivityStep: 0.05,
  maxAnchorEdgeOffset: 320,
};

/** Vertical look direction shared by every player-controlled camera. A drag upward looks upward
 *  by default; the Settings toggle reverses that behavior when explicitly enabled. */
export const DragLook = {
  dragUpLooksDown: false,
  /** Bumped when the look rule changes: a saved "Invert vertical look" from an older rule is reset to off, so an old
   *  toggle never flips the camera (user 2026-12-12: drag down looks down, up up, right right, left left). */
  settingsVersion: 2,
};

/** Effective invert flag for dragToLookDegrees, shared by tree, limb, and possession cameras. */
export const lookInvertY = (settingInvert: boolean): boolean => (DragLook.dragUpLooksDown ? !settingInvert : settingInvert);

/** Tapping a root / branch / vine in the tree view (game/growth/limbPick.ts). */
export const LimbPick = {
  pad: 0.06, // m added to a limb's radius (thin tips stay tappable)
  padPerMetre: 0.012, // more pad the farther the limb is (about 0.7° of the view), so far sub-branches stay tappable
  maxDistance: 30, // m along the tap ray
  childWithin: 0.5, // m: a live sub-limb hit this much behind the nearest hit still wins over its parent / a split limb
};

/** Step 2 look (colours are sRGB hex). Gameplay numbers for growth live in data/growthTuning.json. */
/** Rims around usable underground things (world/underground/buriedOutline.ts). */
export const BuriedOutlineLook = {
  thickness: 0.018, // m pushed out along the normals
  opacity: 0.8,
  water: 0x7cc8ff,
  nutrients: 0xffbf66,
  mana: 0xc9adff,
  living: 0xa8e878,
  cracked: 0xf2e2b8,
};

export const GrowthLook = {
  tubeSides: 7,
  rootBase: 0x7a5a3c,
  rootTip: 0xe6d8b8,
  branchBase: 0x5b4331,
  branchTip: 0x86b85a,
  vineBase: 0x3f6b2a, // Creeping Vines: green all along
  vineTip: 0x9ad66a,
  vineLeafScale: 0.6, // vine leaves are this size of a branch leaf
  // Underground sources under ponds, trees and plants (user 2026-12-06)
  aquiferSand: 0x8a7a5a,
  aquiferGold: 0xe8c860,
  treeRoot: 0x6b4a2e,
  plantRoot: 0xc8b48a,
  // Dirt mounds where a root breaks through the ground (user 2026-12-06)
  /** Off (user 2026-12-12: with X-ray / underground view the mound where a root breaks the surface floats). */
  rootMounds: false,
  moundTop: 0xa07a52,
  moundRim: 0x6a4a30,
  moundWidth: 8, // mound radius = root radius x this
  moundMinRadius: 0.16, // m
  moundHeightRatio: 0.5, // height / radius
  maxMounds: 64,
  moundTrunkKeepOut: 0.35, // m beyond the trunk radius: no mound at the trunk flare
  withered: 0x3f3a34,
  youngLength: 0.45, // m of pale new growth behind a tip
  tipPointLength: 2.6, // pointed cap, multiple of the tip radius
  wiggleAmplitude: 0.012, // m, searching tip
  wiggleSpeed: 5, // rad/s
  wiggleRings: 6,
  selectedPulseSpeed: 3,
  leafColor: 0x58a843,
  thornColor: 0x3a2618,
  fruitUnripe: 0x7cc24e,
  fruitRipe: 0xe0472c,
  fruitGlow: 0.6,
  spiritUnripe: 0xb9d9a0, // Step 5: spirit fruit (Life Essence) - pale green to glowing gold
  spiritRipe: 0xffc93a,
  spiritGlow: 1.4,
  barrierThorns: 14, // cones in one thorn barrier ring
  barrierThornHeight: 0.28,
  maxLeaves: 700,
  maxThorns: 700,
  maxFruit: 24,
  maxBarriers: 12,
  // Underground
  soilCeiling: 0x3b2a1c,
  soilCeilingLight: 0x5a452c,
  bedrock: 0x2a2622,
  bedrockLight: 0x46403a, // the bedrock bed's facets vary between bedrock and this
  bedrockRoughness: 0.3, // m the bed dips between vertices
  wall: 0x2e2116,
  rock: 0x6b6660,
  rockCrack: 0xc9b48a,
  rockStrata: 0x857d71, // lighter stone bands (user 2026-12-06 underground rework)
  dampSoil: 0x2a1d13, // the wet bed under a water pocket
  seam: 0x5e5650, // grey host stone of a mineral vein
  crystalBase: 0x3d3648, // dark stone a crystal cluster grows from
  seedCap: 0x6a4a28,
  sprout: 0xd2e6a4,
  boneShade: 0xb8ad94,
  water: 0x3f8fd8,
  waterOpacity: 0.55,
  mineral: 0xd09a48,
  crystal: 0x9b7bff,
  seed: 0xc59a52,
  seedGlow: 0x4a3010,
  bone: 0xe8e2d0,
  deadRoot: 0x4a3423,
  pebble: 0x5d5046,
  pebbleClay: 0x7a5038,
  pebbleDeep: 0x6e6b67,
  grub: 0xefe3c4,
  beetle: 0x22313a,
  senseMarkerColor: '#c9b8ff',
  creatureMarkerColor: '#ffc773',
};

/** Underground backdrop (world/underground/strataShell.ts): soil bands painted where the fog is complete, so the
 *  far earth reads as layered soil, not murky water (user 2026-12-06). Band colours are the soil layer's fog colour
 *  (growthTuning.json Atmosphere) × these gains. */
export const SoilStrata = {
  wallDistance: 9, // m: bands are drawn as if on a wall this far away (sets how fast they move as you dive)
  gain: 1.35, // band brightness × the fog colour (near 1, so things fading into the fog do not stand out as silhouettes)
  sedimentLines: 7, // thin darker lines per metre of depth
  sedimentDepth: 0.45, // 0..1 how dark those lines are
  waviness: 0.25, // m the band edges wander
  speckles: 0.5, // 0..1 strength of light / dark grains
  layerSharpness: 0.35, // m over which one layer's band turns into the next
};

/** Underground rocks (world/underground/buriedModels.ts, "dirty water" overhaul phase B): crisp low-poly facets, dark
 *  crack veins, darker towards the base, and a skirt of dark soil they sit in. */
export const RockLook = {
  detail: 1, // icosahedron detail of the boulder (1 = 80 facets)
  veinColor: 0x1e1915,
  veins: 3, // dark crack veins across each rock
  veinWidth: 0.05, // × radius
  baseShade: 0.5, // colour × this at the bottom of the rock, × 1 above its middle
  skirtColor: 0x120c08,
  skirtRadius: 0.8, // × radius (with its depth, stays inside the collision radius)
  skirtHeight: 0.22, // × radius
};

/** Water pockets and aquifers (world/underground/waterPocketShader.ts): see-through aqua with a bright rim where you
 *  see the surface edge-on, slow ripples and soft caustic light pulsing through. Colours sRGB hex. */
export const WaterPocketLook = {
  color: 0x2fa8c8,
  deepColor: 0x0b3a52,
  rimColor: 0xa8f4ff,
  goldColor: 0xe8c860, // an aquifer under a pond holding Life Essence
  goldRim: 0xffc24a,
  opacity: 0.6,
  rimPower: 2.5,
  rimStrength: 1.6,
  glow: 0.35, // self-lit share (reads in the dark soil)
  rippleM: 0.012, // surface displacement
  rippleScale: 9, // waves per metre
  rippleHz: 0.4,
  causticScale: 6,
  causticSpeed: 0.5,
  causticStrength: 0.45,
};

/** Mineral veins and mana crystals underground (world/underground/nodeSparkles.ts): a soft pulsing halo and a few
 *  sparkles orbiting each one, in one Points draw. Sizes in metres. */
export const NodeSparkleLook = {
  sparklesPerNode: 6,
  orbit: 1.15, // × the node's radius
  orbitSpeed: 0.5, // rad/s
  sparkleSize: 0.05,
  sparkleAlpha: 0.95,
  haloSize: 2.6, // × the node's radius
  haloAlpha: 0.5,
  pulseHz: 0.45,
  fadeStart: 7, // m: sparkles fade into the dark between these distances
  fadeEnd: 14,
  mineralColor: 0xffb84a,
  crystalColor: 0xb08cff,
};

/** Floating soil around the camera underground (world/underground/soilMotes.ts): fine specks, small pebbles and
 *  mineral glints, tinted by soil layer. Total count: growthTuning.json Underground.DustParticles. */
export const SoilMotes = {
  box: 6, // m: motes fill a box this size around the camera (wrapping)
  drift: 0.05, // m/s
  speckSize: 0.03, // m
  speckColor: 0xc8a878,
  speckAlpha: 0.5,
  pebbleFraction: 0.3,
  pebbleSize: 0.075, // m
  pebbleColor: 0x3a2a1e,
  pebbleAlpha: 0.9,
  glintFraction: 0.12,
  glintSize: 0.022, // m
  glintColor: 0xffe2a8,
  glintAlpha: 0.95,
  glintTwinkleHz: 0.6,
  layerTint: 0.45, // 0..1 how much specks / pebbles take the soil layer's colour
};

/** Root bark ("dirty water" overhaul phase C, world/growth/limbMesh.ts): every other ring a little thicker (ridges)
 *  and dark stripes spiralling along the root. The young growth behind the tip stays smooth and pale. */
export const RootBarkLook = {
  ringDepth: 0.16, // ridges: every other ring this fraction thicker
  stripes: 1, // dark stripes around the root (the tube has only GrowthLook.tubeSides sides: more than 2 blur away)
  creaseDark: 0.22, // the rings between ridges are this much darker
  stripeDark: 0.4, // 0..1 how much darker a stripe is
  stripeTwist: 5, // rad per m along the root (spiral)
  smoothLength: 0.6, // m behind the tip: ridges / stripes fade in over this
};

/** Dark dirt rim around roots underground, as if each sits in its own tunnel (world/growth/tunnelTrail.ts).
 *  Drawn only while the camera is under the soil. */
export const TunnelTrailLook = {
  /** Off (user 2026-12-12: "my root doesnt leave behind a little dirt tunnel when it already digs a big tunnel"): every
   *  root carves a real tunnel (TunnelView), so the thin dark rim around the root is not drawn. */
  enabled: false,
  color: 0x120a06,
  radiusScale: 0.3, // rim width = root radius × this + minWidth (m)
  minWidth: 0.004,
};

/** X-ray (connected underground phase 4, world/underground/xrayView.ts): every dug part near the camera seen faintly
 *  through the ground while the toggle is on. */
export const XrayLook = {
  color: 0xffb35c, // warm glow, added on top of the picture
  fill: 0.05, // brightness of a wall seen face-on
  rim: 0.55, // + this × (1 − facing)²: walls seen edge-on (the outlines of tunnels and chambers)
  radius: 30, // m from the camera (horizontal) where it has faded out
  fadeStart: 0.6, // × radius: full brightness inside this
  deepDim: 0.35, // brightness at dimDepth under the ground and deeper
  dimDepth: 12, // m
  renderOrder: 10, // after the scene, over the ground
  lidDepth: 0.45, // m: dirt faces this close under the terrain and facing up (normal.y > lidFacing) are the soil's lid, left out
  lidFacing: 0.5,
};

/** Open tunnels roots leave in the soil (underground system phase 1, world/underground/tunnelView.ts): the inside of
 *  each tunnel is drawn (its far wall), dark in the middle and lighter / crumbly towards the rim, so it reads as a
 *  hollow in the dirt. Gameplay sizes: growthTuning.json Tunnels. */
export const TunnelLook = {
  sides: 7,
  wall: 0x3a2717, // the far wall where you look straight at it
  deep: 0x0d0805, // towards the edges (into the tunnel)
  speckle: 0.35, // 0..1 crumbly light specks on the wall
  speckleScale: 22, // per m
  jitter: 0.18, // ± fraction of the radius: crumbly, uneven walls
};

/** Bug nest details (world/underground/nestView.ts, underground system phase 3). The anthill profile is
 *  [radius, height] as fractions of anthillRadius / anthillHeight, from the hole down inside to the outer foot. */
/** Cave mouths (underground system phase 4; world/underground/caveView.ts, render/groundHoles.ts, dirtView.ts). */
export const CaveLook = {
  holeShrink: 0.94, // terrain hole radius × the mouth radius (the rim of rocks hides the edge)
  holeTopAbove: 0.6, // m above the mouth's ground still cut out (grass, lumpy terrain triangles)
  rocks: 11, // per mouth
  rockSizeMin: 0.18, // m
  rockSizeMax: 0.42,
  rockRing: 1.02, // × mouth radius
  rockSink: 0.35, // × rock size pushed into the ground
  rock: 0x6b6358,
  rockDark: 0x3d3830,
  deepDark: 0.7, // cave dirt brightness at fadeDepth and deeper (seen from the surface it fades into the dark)
  fadeDepth: 3.2, // m under the ground
  polygonOffset: 4, // the cave's dirt ceiling (just under the terrain) loses depth ties to the terrain
  daylight: 1.2, // light falling in at the mouth: dirt within daylightReach of the entry shaft glows its own colour × this
  daylightReach: 7, // m from the entry shaft where it has faded out
  fogScale: 3, // with the camera in a cave's open air the underground fog starts / ends this many times further out
  fogEaseSeconds: 0.6, // time constant of that change
};

export const NestLook = {
  anthill: 0x5e4630,
  hole: 0x080503,
  anthillRadius: 1.1, // m
  anthillHeight: 0.55, // m
  anthillSegments: 28,
  anthillLumps: 0.09, // ± fraction, smooth noise of the position
  lumpScale: 3.2, // per m
  anthillProfile: [
    [0.08, -0.5],
    [0.12, 0.8],
    [0.2, 0.97],
    [0.32, 1],
    [0.45, 0.92],
    [0.6, 0.74],
    [0.75, 0.5],
    [0.88, 0.26],
    [0.97, 0.08],
    [1.04, -0.1],
  ] as [number, number][],
  holeFraction: 0.15, // hole radius / anthillRadius
  holeDrop: 0.05, // m below the crater rim
  sink: 0.06, // m the mound sits into the ground
  egg: 0xf3ead2,
  eggGlow: 0x2a2418,
  eggSize: 0.035, // m
  eggs: 14, // per breeding nest
  // Bugs (undergroundObjects.ts)
  ant: 0x3a1a10,
  queenScale: 2.2, // a queen is drawn this many times bigger
};

/** Dug-out dirt walls inside nest / cave chambers (world/underground/dirtView.ts, underground system phase 2). Lit by
 *  the underground ambient + tip light (Lambert), coloured per vertex: two dirt tones mixed by noise, darker with
 *  depth inside the chamber box, light crumbly specks. */
export const DirtLook = {
  light: 0x4a3320, // dry packed dirt
  dark: 0x1c120a, // damp dirt
  mixScale: 1.6, // per m, tone patches
  floorDark: 0.35, // 0..1 darker towards the bottom of the chamber
  speckle: 0.55, // 0..1 strength of light / dark specks
  speckleScale: 16, // per m
  bump: 0.06, // m, crumbly lumps pushed along the normal (seeded by position, so chunks still meet)
  bumpScale: 7, // per m
};

/** Ground damage drawn in the terrain / grass shaders (render/groundDamageMask.ts, digging overhaul phase D). */
/** Dirt round root holes in the ground (world/growth/holeCollars.ts, user 2026-12-12). */
export const HoleCollarLook = {
  wallDepth: 0.65, // m the soil wall goes down from the ground (below GroundDamage.HoleDepth, so it meets the tunnel)
  lipHeight: 0.045, // m the loose dirt rises above the ground at the hole's edge
  lipJitter: 0.035, // ± m, lumpy
  lipWidth: 0.2, // m out onto the ground (×0.75..1.25 per edge)
  sink: 0.01, // m the outer edge sits under the ground so it blends in
  shadeJitter: 0.18,
  wallTop: 0x3e2816,
  wallBottom: 0x120a05,
  lipInner: 0x4a3220,
  lipOuter: 0x86603c, // GroundDamageLook.dirt, so the lip fades into the scar
};

export const GroundDamageLook = {
  dirt: 0x86603c, // bare torn-up dirt
  scarStrength: 0.9, // 0..1 how fully a scar paints the ground dirt
  scarDark: 0.2, // 0..1 darker at a scar's middle
  edgeNoise: 0.45, // ragged edges: ± this much noise on the mask
  edgeNoiseScale: 3.5, // per m
  scarTop: 0.5, // m above the ground: surface pixels higher than this keep their colour (rocks, trunks)
  grassTop: 0.8, // m: ground cover lower than this is torn away on a scar
  holeTop: 0.6, // m: everything lower than this is cut away over a hole
  heightCell: 2, // m between samples of the coarse ground height
  uploadSeconds: 0.25, // the damage texture is uploaded at most this often
};

/** Falling dirt when a cut-off lump collapses (world/underground/collapseView.ts, digging overhaul phase C). */
export const CollapseLook = {
  pool: 240, // pieces flying at once at most (the oldest is reused)
  seed: 8821,
  chunksPerPoint: 0.25, // chunks per fallen sample point (0.25 m apart)
  chunksMin: 4,
  chunksMax: 40,
  dustPerPoint: 0.35,
  dustMin: 6,
  dustMax: 50,
  chunkSizeMin: 0.05, // m
  chunkSizeMax: 0.14,
  dustSizeMin: 0.012,
  dustSizeMax: 0.03,
  chunkSpeed: 0.9, // m/s outwards from the lump's middle
  dustSpeed: 0.6,
  pop: 1.2, // upward kick (times speed)
  spin: 6, // rad/s
  gravity: 7, // m/s²
  drag: 0.8, // per second
  chunkLife: 1.4, // s
  dustLife: 1.9,
  shrinkFrom: 0.55, // 0..1 of its life before it starts shrinking away
  dustBright: 1.5, // dust is paler than the chunks
  glow: 0.6, // emissive, times DirtLook.light
};

/** Broken trees and rocks (world/fx/sceneryBreakView.ts, digging overhaul phase E): a tree tips over away from the
 *  blow and bursts into wood chunks and leaves when it lands; a rock shatters into chunks and dust at once. One
 *  pooled InstancedMesh; pieces bounce on the ground. Sizes in m (rock pieces: share of the rock's scale). */
export const SceneryBreakLook = {
  pool: 320, // pieces at once at most (the oldest is reused)
  seed: 9137,
  fallSeconds: 1.3, // a tree's topple (speeds up like a real fall)
  fallAngleDeg: 86,
  giantHeight: 1.0, // a giant tree's height, share of its scale
  woodChunks: 26,
  leafBits: 34,
  rockChunks: 22,
  rockDust: 16,
  woodSize: [0.1, 0.28] as const,
  leafSize: [0.06, 0.14] as const,
  rockSize: [0.04, 0.11] as const, // share of the rock's scale
  rockShade: [1.0, 1.35] as const, // chunk colour × this (fresh broken faces are paler)
  dustSize: [0.04, 0.1] as const,
  woodShape: [0.45, 1.9, 0.45] as const, // splinters: long and thin (× size)
  leafShape: [1, 0.2, 1] as const, // leaves: flat
  sizeGrow: 0.08, // pieces of big things are bigger: × (1 + size × sizeGrow), size a tree's height in m
  chunkSpeed: 3.0, // m/s
  leafSpeed: 1.6,
  dustSpeed: 1.2,
  pop: 1.4, // upward kick (times speed)
  spin: 7, // rad/s
  gravity: 9, // m/s²
  leafGravity: 2.2,
  drag: 0.6, // per second
  leafDrag: 2.2,
  bounce: 0.3, // vertical speed kept after hitting the ground
  slide: 0.55, // sideways speed kept after hitting the ground
  chunkLife: 2.2, // s
  leafLife: 2.8,
  dustLife: 1.6,
  shrinkFrom: 0.6, // 0..1 of its life before it starts shrinking away
  wood: 0x6b4a2f,
  woodDark: 0x3a2717,
  leaf: 0x4f7d2a,
  leafDry: 0x8a7a40,
  dustBright: 1.35, // rock dust is paler than the chunks
};

/** Fine glowing root hairs near every growing root tip (world/growth/rootHairs.ts). They are fixed along the root,
 *  so new ones appear as the tip moves on and the old ones disappear past `zone`. Sizes in metres. */
export const RootHairLook = {
  zone: 0.55, // m behind the tip that carries hairs
  tipGap: 0.05, // no hairs on the pointed cap
  spacing: 0.018, // m between hairs along the root
  length: [0.035, 0.11] as [number, number], // short near the tip, long further back
  color: 0xfff0c8,
  glow: 1.3, // self-lit brightness
  alpha: 0.8,
  swayM: 0.006,
  swayHz: 0.7,
  maxTips: 24, // growing roots that get hairs
};

/** Glow and falling dirt crumbs at the controlled root's tip while it grows, taps a source, or after Sense / Absorb
 *  (world/growth/tipAura.ts). Sizes in metres. */
export const TipAuraLook = {
  color: 0xffd48a,
  haloSize: 0.42, // diameter
  haloAlpha: 0.5,
  pulseHz: 1.1,
  fadeIn: 4, // per second
  fadeOut: 1.5, // per second
  actionSeconds: 1.6, // Sense / Absorb / Connect keep the aura on this long
  crumbs: 48, // pool size
  crumbRate: 16, // per second while active
  crumbLife: [0.7, 1.3] as [number, number], // s
  crumbSize: [0.018, 0.04] as [number, number],
  crumbSpeed: 0.3, // m/s outwards
  crumbGravity: 1.4, // m/s²
  crumbColor: 0x5a3e28,
  crumbLight: 0x9c7650, // crumbs vary between these
};

/** Step 5b look: the glow of an essence pond (colours are sRGB hex). Gameplay numbers: essenceTuning.json Pond. */
/** Fruit off the branch: ground fruit and Spirit Blooms (fruit colours / glow come from GrowthLook). */
/** Seed Nurture helper trees and falling seeds (world/helperTrees.ts). */
export const HelperTreeLook = {
  height: 1.0, // m, grown: a small stylised pine (world/terrain/treeShapes.ts)
  variants: 2,
  trunkColor: 0x6b4a2f,
  crownColor: 0x4f9a3c,
  grownCrownColor: 0x6cc24a, // brighter once it gives regen
  sproutScale: 0.2, // size just after landing (grows to 1)
  seedRadius: 0.06,
  seedColor: 0x8a6a3a,
  swayHz: 0.3,
  swayDeg: 2,
};

/** Verdant Aura ring around the trunk (world/spiritFieldRing.ts). */
export const SpiritFieldLook = {
  segments: 96,
  bandWidth: 0.18, // m, the glowing band at the edge
  lift: 0.04, // m above the ground
  color: 0x9cf07a,
  opacity: 0.45,
  innerOpacity: 0.07, // faint fill inside the ring
  pulseHz: 0.35,
  pulseDepth: 0.25,
};

export const GroundFruitLook = {
  maxFruit: 48,
  maxBlooms: 12,
  stemColor: 0x5d8a3a,
  stemHeight: 0.42, // m, grown bloom
  stemRadius: 0.025,
  bulbRadius: 0.13, // m, grown bloom
  bulbEmptyGlow: 0.15, // extra brightness at 0 essence ...
  bulbFullGlow: 1.6, // ... and when full
  sproutScale: 0.25, // size of a just-planted bloom (grows to 1)
  pulseHz: 0.5,
  pulseDepth: 0.15,
};

/** Rippling, reflective water with shoreline foam (visual upgrade 7, render/waterLook.ts): the Mire lake, the Glowdeep
 *  stream (world/water/waterView.ts) and the core's ponds (the 'water' material). Every quality. */
export const WaterLook = {
  /** Ripples: [wavelength m, height, direction deg, speed m/s]; the gradients tilt the surface normal. */
  waves: [
    [2.6, 0.05, 20, 0.55],
    [1.5, 0.035, 115, 0.4],
    [0.9, 0.022, 250, 0.32],
    [0.55, 0.012, 330, 0.25],
  ] as const,
  normalStrength: 1.0, // × the wave gradients
  waveFadeNear: 6, // × a wave's length: it starts to flatten this far from the camera ...
  waveFadeFar: 18, // ... and is gone here (far ripples would shimmer into stripes)
  fresnelF0: 0.04, // reflection seen straight down ...
  reflect: 0.7, // ... up to this much of the sky colour at a grazing angle
  skyBrightness: 0.95, // × the sky's horizon / top colour in the reflection
  edgeAlpha: 0.25, // extra opacity at a grazing angle (reflections hide the bed)
  foamColor: 0xf2f6f0,
  foamStart: 0.62, // waterEdge (0 open water .. 1 the shore) where foam begins ...
  foamFull: 0.93, // ... and is solid
  foamBreakup: 0.45, // how much moving noise breaks the foam band into patches
  foamScale: 0.9, // per m: noise frequency of the foam patches
  foamSpeed: 0.12, // m/s the foam pattern drifts
  foamAlpha: 0.85,
  foamLightFloor: 0.18, // foam brightness never drops below this × at night
  pondShininess: 600, // the core ponds' (Phong) sun glints: sharp, small sparkles on the ripples ...
  pondSpecular: 0.35, // ... this bright (was 90 / 0.5: each ripple crest became a white blob)
  glintMax: 0.7, // the sun's specular on water is capped at this (a bright sun saturated whole ripple patches) ...
  glintBase: 0.2, // ... and kept only this much outside the sparkles ...
  glintScale: 3.2, // ... a moving noise of this frequency (per m) ...
  glintSpeed: 0.8, // ... drifting this fast (m/s) ...
  glintThreshold: [0.55, 0.85] as const, // ... where the noise is above this range (twinkling points of sun)
  pondFoamInner: 0.7, // a pond's foam scale starts this fraction of the way out from its centre (waterDisc)
  lakeCell: 2, // m between lake grid points (foam follows the real shore at this detail)
  lakeFoamDepth: 0.6, // m of water depth over which the lake's foam fades out from the shore
  streamFlow: 0.9, // m/s the stream's ripples move downstream
  streamBankBand: 0.2, // fraction of the stream's half width next to each bank ...
  streamBankEdge: 0.35, // ... over which waterEdge falls from 1 (the bank) to this (then to 0 at the middle)
};

export const PondGlowLook = {
  color: 0xffd36b,
  discOpacity: 0.42, // at full glow
  discLift: 0.03, // m above the water
  motes: 36, // rising light motes per pond
  moteSize: 0.09, // m
  moteRise: 1.6, // m they rise before fading
  moteSpeed: 0.35, // m/s
  pulseHz: 0.35,
  pulseDepth: 0.18,
};

/** The coil of a wrapping root (user 2026-12-06, world/growth/wrapCoils.ts). */
export const WrapCoilLook = {
  turns: 3,
  windSeconds: 0.25, // real s to wind all the loops on
  radiusScale: 1.15, // of the creature's radius
  heightScale: 1.3,
  minThickness: 0.012, // m
  thicknessScale: 1.2, // of the wrapping tip's radius
  soilRadius: 0.07, // m, a grub / beetle body
  surfaceMaxRadius: 0.35, // m: big animals' select radii are wider than their bodies
  surfaceFit: 0.75, // of the (capped) select radius
};

/** Evolution glow (visual queue item 11, hourly session 2026-12-13, world/fx/evolutionGlow.ts): when the tree
 *  transforms (Tier / species / mutation cinematic) or picks a species, a ring of light climbs the tree from the
 *  roots to the crown with a spiral of sparks trailing below it, then bursts outward at the top. Real time. */
export const EvolutionGlowLook = {
  riseSeconds: 2.6, // the front climbs from the ground to the crown (the grow animation is 2 s)
  burstSeconds: 0.9, // then the ring bursts outward at the crown and fades
  ringPoints: 28,
  motes: 40, // sparks spiralling up behind the front
  trail: 0.35, // of the rise: the last spark is this far behind the front
  trailFade: 1.15, // sparks dim with lag; the last one keeps 1 - 1/trailFade of its brightness
  moteRadius: [0.55, 0.35], // × the ring radius: inner, plus up to this much more (5 lanes)
  ringRadius: [0.06, 0.24], // × tree height: at the roots, extra at mid height (sine bulge)
  burstRadius: 0.55, // × tree height the ring reaches when it bursts
  spiralTurns: 2.5, // turns a spark makes on the way up
  spinHz: 0.4, // ring spin
  ringSize: [0.05, 0.6], // m point size: × tree height (0.05), never above 0.6 m
  moteSize: [0.03, 0.35],
  minSize: 0.04, // m
  ringAlpha: 0.9,
  moteAlpha: 0.75,
  color: 0x9dffb4, // pale green life-light
  burstColor: 0xfff0a0, // warm gold at the top
};

/** Soft dark patches on the ground under trees (world/terrain/treeGroundShadow.ts; user, 2026-12-19). */
export const TreeGroundShadow = {
  radius: { conifer: 0.2, broadleaf: 0.3, dead: 0.12 } as const, // × the tree's height
  giantRadius: 0.32, // Elder Grove giants: × their size
  opacity: 0.5, // darkest, under the trunk
  opacityWithShadows: 0.25, // while the trees cast real shadows (Medium / High out in the open world)
  color: [0.04, 0.08, 0.06] as const, // a cool dark green, like the leaf shade
  falloff: 1.6, // alpha = (1 - r²)^falloff from the middle to the rim
  lift: 0.06, // m above the ground (plus a depth offset)
  texturePx: 64,
};

/** A few shade trees inside the clearing, around (never over) the sapling (world/terrain/clearingShadeTrees.ts; user,
 *  2026-12-19: 3–4 trees, 6–14 m away, mostly broadleaf). Drawn as Greenwood trees. */
export const ClearingShadeTrees = {
  count: 4,
  conifers: 1, // of count; the rest are broadleaf
  radius: [6, 14] as const, // m from the sapling
  spacing: 7, // m, at least, between two of them
  minAngle: 55, // degrees, at least, between two of them as seen from the sapling (spread all round)
  keepAway: 1.2, // m beyond a pond's or a prop's own radius (room for the trunk; pickups may sit under a crown)
  height: { broadleaf: [8, 11], conifer: [9.5, 12.5] } as const, // m (inside the forest's ranges)
  seed: 31,
  tries: 600, // random spots tried before giving up on the rest
};

/** Breath-of-the-Wild-style grass field (world/terrain/grassField.ts + render/grassFieldShader.ts; user, 2026-12-20:
 *  ground-lit + ground colour, rolling wind gusts, bends around characters, tip shimmer, dense blades that thin out
 *  with distance; High + Medium, everywhere including the clearing). Low keeps the grass tufts. */
export const GrassField = {
  // Every quality (user 2026-12-20: "fill up the entire ground with all grass"); Low has short, light rings.
  qualities: ['high', 'medium', 'low'] as const,
  patchM: 2, // m: blades are laid out per square patch of ground
  blades: { high: 80, medium: 48, low: 32 } as const, // per patch at full density
  // m from the camera: full density until [0], half by [1], a quarter by [2], an eighth by [3], none by [4]
  rings: { high: [12, 22, 36, 52, 70], medium: [9, 16, 26, 38, 50], low: [5, 9, 14, 19, 24] } as const,
  farWiden: 1.2, // blades grow this much wider (× their width) towards the last ring, so far grass still covers the ground
  minDensity: 0.7, // every area's grass is at least this dense (areas' Cover.Grass 0..1 fills the rest)
  // Settings "Grass density" (shown as %): scales every ring's density and how many blades each mesh draws; live.
  amount: { min: 0.25, max: 1, step: 0.05, default: 1 },
  // Auto quality (render/renderer.ts) thins the grass first when the frame rate is low: −step each time, down to
  // min; a cap for this session only (the saved setting is kept).
  auto: { step: 0.15, min: 0.4 },
  fadeRank: 0.1, // blades shrink away over this much of the density before they are dropped (no popping)
  rebuildStep: 1.5, // m the camera moves before the patches are gathered again
  height: [0.22, 0.5] as const, // m, per blade (× the patch's own height factor)
  width: [0.03, 0.05] as const, // m at the foot
  ownLean: [0.05, 0.3] as const, // each blade's own lean at the tip (× its height); the top half leans this much more:
  topLean: 0.6,
  minNy: 0.6, // no grass on ground steeper than this (about 53°: only cliffs stay bare)
  // Colours (linear): the foot is the ground colour × footShade; the tip is the area's grass colour pulled
  // towards the ground colour by groundTint; far blades turn to the ground colour so the field ends unseen.
  footShade: 0.72,
  tipShade: 1.0,
  groundTint: 0.35,
  farToGround: 0.8, // how far towards the ground colour at the last ring
  wind: {
    waveLean: 0.32, // tip lean (× height) at a full gust; the gust field is the trees' (FoliageWind gustScale / gustSpeed)
    baseLean: 0.1, // always leaning a little downwind
    rippleScale: 0.22, // a faster, smaller wave on top (noise per metre)
    rippleSpeed: 2.4, // noise units per second
    rippleLean: 0.1,
    swayLean: 0.06, // each blade's own sway
    swayHz: 1.1,
  },
  push: {
    max: 8, // characters that bend the grass at once
    radius: 0.9, // m around a character (creatures: × their own select radius, at least this)
    lean: 1.4, // tip lean (× height) right against a character
    maxLean: 0.85, // never quite flat (total lean, wind + push, is capped here)
    feet: 0.8, // m: characters higher than this above the ground (flying) do not bend it
    reach: 30, // m: creatures farther than this from the camera are not looked at
  },
  glint: {
    strength: 0.55, // looking towards the sun, the top part of each blade shines
    power: 5, // how narrow around the sun's direction
    tipFrom: 0.45, // shine starts this far up the blade
    flicker: 0.7, // the shine breaks into strokes that flicker with the blade's sway
  },
  sky: { strength: 0.22, power: 4 }, // grazing views pick up the pale air colour
};

// The ground under and past the grass field looks like grass too (render/groundGrassLook.ts; user 2026-12-20: "every
// little piece was grass"): on green ground no steeper than GrassField.minNy, clumps of lighter tips and darker
// roots plus fine grass strokes, faded where the strokes would shimmer. Rock, sand and mud (not green) are left.
export const GroundGrass = {
  strength: 0.6, // how far the ground colour moves to the painted grass
  greenSoft: 0.04, // ground counts as grassy by how much its green beats red and blue (linear colour), over this much
  clumpScale: 0.8, // noise per metre: clumps of lighter / darker grass
  strokeScale: [9, 2.4] as const, // noise per metre across / along the strokes (long thin marks)
  strokeShare: 0.45, // strokes' share of the pattern (the rest is clumps)
  tipLift: [1.2, 1.24, 1.0] as const, // lit tips: ground colour × this
  rootShade: 0.72, // dark roots: ground colour × this
};

/** Possession follow camera vs tree crowns (game/canopyAvoid.ts): each scenery tree's crown is a sphere at
 *  centre = foot + height × centre, radius = height × radius (per kind); the behind camera is pulled in toward the
 *  creature until it is outside every crown it would have been inside. Dead trees have no crown. */
export const CanopyCamera = {
  conifer: { centre: 0.55, radius: 0.2 },
  broadleaf: { centre: 0.66, radius: 0.3 },
  /** Metres kept between the camera and the crown's edge. */
  margin: 0.4,
  /** Samples along the creature → camera line. */
  steps: 24,
  /** Closest the camera comes to the creature's look point (m), so it never sits inside the body. */
  minDistance: 0.5,
  /** Metres added around the camera line when looking up trees (≥ the widest crown radius). */
  reach: 9,
};
