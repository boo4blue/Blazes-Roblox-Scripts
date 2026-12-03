// Browser-only tuning (rendering budget, saving, layout of the HTML overlay). Gameplay numbers
// stay in src/data/tuning.json, which is the same file the Unreal project uses.

export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualityPreset {
  pixelRatioCap: number; // device pixel ratio is capped to this
  shadows: boolean;
  shadowMapSize: number;
  grassFraction: number; // fraction of World.GrassClumps / SmallFerns / TinyFlowerPatches
  antialias: boolean;
  drawDistance: number; // metres; also the fog/camera far plane
}

export const QUALITY_PRESETS: Record<QualityLevel, QualityPreset> = {
  high: { pixelRatioCap: 1.5, shadows: true, shadowMapSize: 2048, grassFraction: 1, antialias: true, drawDistance: 75 },
  medium: { pixelRatioCap: 1.25, shadows: true, shadowMapSize: 1024, grassFraction: 0.65, antialias: false, drawDistance: 65 },
  low: { pixelRatioCap: 1, shadows: false, shadowMapSize: 512, grassFraction: 0.35, antialias: false, drawDistance: 55 },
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
  nearPlane: 0.05, // metres; the camera sits a few cm from the sapling's leaves
  referenceAspect: 16 / 9, // Unreal FOVs are horizontal at 16:9 (MaintainYFOV); converted to vertical with this
  toneMappingExposure: 1.0,
  shadowRadiusM: 22, // half-size of the sun's shadow box around the sapling
  shadowBias: -0.0004,
  shadowNormalBias: 0.02,
  sunDistanceM: 60,
  luxToIntensity: 0.38, // Atmosphere.SunIntensityLux (Unreal lux) -> three.js light intensity
  skyLightToHemisphere: 0.9, // Atmosphere.SkyLightIntensity -> hemisphere light intensity
  skyTopColor: 0x6fa6d6,
  skyHorizonColor: 0xcfe3d8,
  groundBounceColor: 0x3d4a2a,
  windSpeed: 1.6, // radians per second (same look-dev values as Scripts/setup_project.py)
  windPhaseScale: 0.4, // per metre
  windAmplitudeM: [0.03, 0.0, 0.02] as const,
  depletedTint: [0.42, 0.38, 0.3] as const,
  highlightGlow: 1.6,
  emissiveStrength: 2.2,
  waterOpacity: 0.72,
  moteGlowScale: 3, // a mote point is drawn this many times its Unreal sphere size (soft glow halo)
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
