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
  shadowRadiusM: 22, // half-size of the sun's shadow box around the sapling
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
  dust: 0xc8a878,
  dustSize: 0.03, // m
  dustBox: 6, // m, dust fills a box this size around the camera
  senseMarkerColor: '#c9b8ff',
  creatureMarkerColor: '#ffc773',
};

/** Step 5b look: the glow of an essence pond (colours are sRGB hex). Gameplay numbers: essenceTuning.json Pond. */
/** Fruit off the branch: ground fruit and Spirit Blooms (fruit colours / glow come from GrowthLook). */
/** Seed Nurture helper trees and falling seeds (world/helperTrees.ts). */
export const HelperTreeLook = {
  trunkHeight: 0.6, // m, grown (about the sapling's size)
  trunkRadius: 0.04,
  trunkColor: 0x6b4a2f,
  crownColor: 0x4f9a3c,
  grownCrownColor: 0x6cc24a, // brighter once it gives regen
  crownRadius: 0.26,
  crownHeight: 0.55,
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
