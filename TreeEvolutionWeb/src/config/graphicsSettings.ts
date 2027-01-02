// The Graphics tab's settings (user 2026-12-20: "make a whole graphics tab in settings ... very customizable and
// multiple modes and settings with sliders and toggles for everything and some presets then custom"; leaf blur
// "on and leaf blur at 15%" by default). Presets Low / Medium / High / Ultra fill every value; changing any value
// makes it Custom. `base` is the world build quality (antialiasing, draw distance, scenery amounts): changing it
// restarts the game; everything else applies at once. All numbers of the tab live here.
import { DEFAULT_QUALITY, type QualityLevel } from './webTuning';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type GraphicsMode = GraphicsPreset | 'custom';

export interface GraphicsSettings {
  /** World build quality (restart). */
  base: QualityLevel;
  /** Max pixels per CSS pixel (capped by the screen's own). */
  resolution: number;
  shadows: boolean;
  /** Shadow map size, px. */
  shadowSize: number;
  /** The post chain: bloom and everything after it. Off is fastest. */
  postFx: boolean;
  /** × FX.Bloom.Strength. */
  bloomStrength: number;
  colorGrade: boolean;
  ambientOcclusion: boolean;
  godRays: boolean;
  depthOfField: boolean;
  /** × DepthOfField.maxBlur. */
  dofStrength: number;
  /** Grass field amount, GrassField.amount range. */
  grass: number;
  leafBlur: boolean;
  /** 0.01 .. 1 of leafBlurMaxBias mip levels. */
  leafBlurAmount: number;
  /** Lower settings by itself when the frame rate stays low (renderer.ts). */
  autoQuality: boolean;
  /** Frames per second at most (0 = as fast as the screen). Saves battery. */
  fpsCap: number;
  /** Leaf cards cast leaf-shaped shadows (render/leafShadows.ts) instead of squares. */
  leafShadows: boolean;
  /** × the sky's cloud cover (0 = clear sky; the result is capped at overcast). */
  clouds: number;
  /** The named areas' own thick mist (Mistveil Ridge, Old Jaw Mire...; world/areaFog.ts). Off keeps the plain haze. */
  areaMist: boolean;
  /** × the falling leaves, petals and spores in the named areas (world/areaFall.ts); 0 = none. */
  leafFall: number;
  /** Share of the ground flowers and small plants (world/terrain/groundCover.ts); 0 = none. */
  flowers: number;
  /** × the world quality's draw distance (fog end, terrain reach, camera far plane). */
  viewDistance: number;
  /** Share of the fireflies and glow motes in the areas (world/terrain/glowMotes.ts); 0 = none. */
  glowMotes: number;
  /** × the particles in every effect burst (world/fx/particles.ts); bursts always keep at least one. */
  effects: number;
}

export const GraphicsLimits = {
  resolution: { min: 0.5, max: 2, step: 0.05 },
  shadowSizes: [512, 1024, 2048, 4096] as const,
  fpsCaps: [30, 45, 60, 0] as const, // 0 = no cap
  /** A frame is drawn when at least this share of the capped frame time has passed (the screen's own timing jitters). */
  fpsCapSlack: 0.9,
  /** Seconds between leaf-shadow passes over the scene (render/leafShadows.ts). */
  leafShadowSyncSeconds: 1,
  bloomStrength: { min: 0, max: 2, step: 0.05 },
  dofStrength: { min: 0.25, max: 3, step: 0.05 },
  grass: { min: 0.25, max: 1, step: 0.05 }, // same range as GrassField.amount
  leafBlurAmount: { min: 0.01, max: 1, step: 0.01 },
  clouds: { min: 0, max: 2, step: 0.05 },
  leafFall: { min: 0, max: 2, step: 0.05 },
  flowers: { min: 0, max: 1, step: 0.05 },
  viewDistance: { min: 0.6, max: 1.5, step: 0.05 },
  glowMotes: { min: 0, max: 1, step: 0.05 },
  effects: { min: 0.25, max: 1, step: 0.05 },
  /** Camera far plane per metre of draw distance (as app.ts always had). */
  farPerDraw: 1.5,
  /** Mip levels of extra blur on the leaf picture at 100 % (the texture is 256 px: 8 levels in all). */
  leafBlurMaxBias: 2.5, // 4 broke the cards into blobs and thinned the canopies (checked 2026-12-21)
};

const SHARED = { bloomStrength: 1, colorGrade: true, dofStrength: 1, leafBlur: true, leafBlurAmount: 0.15, autoQuality: true, clouds: 1, areaMist: true, leafFall: 1, flowers: 1, viewDistance: 1, glowMotes: 1, effects: 1 };
// Low saves battery at 30 fps and keeps square leaf shadows (it has no shadows by default anyway).

export const GRAPHICS_PRESETS: Record<GraphicsPreset, GraphicsSettings> = {
  low: { ...SHARED, base: 'low', resolution: 1, shadows: false, shadowSize: 512, postFx: true, ambientOcclusion: false, godRays: false, depthOfField: false, grass: 0.5, fpsCap: 30, leafShadows: false },
  medium: { ...SHARED, base: 'medium', resolution: 1.25, shadows: true, shadowSize: 1024, postFx: true, ambientOcclusion: false, godRays: false, depthOfField: false, grass: 1, fpsCap: 60, leafShadows: true },
  high: { ...SHARED, base: 'high', resolution: 1.5, shadows: true, shadowSize: 2048, postFx: true, ambientOcclusion: true, godRays: true, depthOfField: true, grass: 1, fpsCap: 0, leafShadows: true },
  ultra: { ...SHARED, base: 'high', resolution: 2, shadows: true, shadowSize: 4096, postFx: true, ambientOcclusion: true, godRays: true, depthOfField: true, grass: 1, fpsCap: 0, leafShadows: true },
};

export const GRAPHICS_MODES: [GraphicsMode, string][] = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['ultra', 'Ultra'],
  ['custom', 'Custom'],
];

const KEYS = Object.keys(GRAPHICS_PRESETS.low) as (keyof GraphicsSettings)[];

/** The preset these settings equal, or 'custom'. */
export function graphicsMode(g: GraphicsSettings): GraphicsMode {
  for (const [p, v] of Object.entries(GRAPHICS_PRESETS) as [GraphicsPreset, GraphicsSettings][]) {
    if (KEYS.every((k) => v[k] === g[k])) return p;
  }
  return 'custom';
}

const clamp = (v: unknown, r: { min: number; max: number }, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : d;
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

/** Saved settings made whole and valid. An older save without them starts from its old quality's preset, keeping
 *  its old "Bloom & colour grade" switch and grass density. */
export function resolveGraphics(
  saved: Partial<GraphicsSettings> | undefined,
  legacy: { quality?: QualityLevel; postFx?: boolean; grassDensity?: number } = {},
): GraphicsSettings {
  const q = legacy.quality && legacy.quality in GRAPHICS_PRESETS ? legacy.quality : DEFAULT_QUALITY;
  const d: GraphicsSettings = { ...GRAPHICS_PRESETS[q] };
  if (!saved) {
    if (legacy.postFx === false) d.postFx = false;
    if (typeof legacy.grassDensity === 'number') d.grass = clamp(legacy.grassDensity, GraphicsLimits.grass, d.grass);
    return d;
  }
  const L = GraphicsLimits;
  const base = saved.base && ['low', 'medium', 'high'].includes(saved.base) ? saved.base : d.base;
  const size = (L.shadowSizes as readonly number[]).includes(saved.shadowSize as number) ? (saved.shadowSize as number) : d.shadowSize;
  return {
    base,
    resolution: clamp(saved.resolution, L.resolution, d.resolution),
    shadows: bool(saved.shadows, d.shadows),
    shadowSize: size,
    postFx: bool(saved.postFx, d.postFx),
    bloomStrength: clamp(saved.bloomStrength, L.bloomStrength, d.bloomStrength),
    colorGrade: bool(saved.colorGrade, d.colorGrade),
    ambientOcclusion: bool(saved.ambientOcclusion, d.ambientOcclusion),
    godRays: bool(saved.godRays, d.godRays),
    depthOfField: bool(saved.depthOfField, d.depthOfField),
    dofStrength: clamp(saved.dofStrength, L.dofStrength, d.dofStrength),
    grass: clamp(saved.grass, L.grass, d.grass),
    leafBlur: bool(saved.leafBlur, d.leafBlur),
    leafBlurAmount: clamp(saved.leafBlurAmount, L.leafBlurAmount, d.leafBlurAmount),
    autoQuality: bool(saved.autoQuality, d.autoQuality),
    fpsCap: (L.fpsCaps as readonly number[]).includes(saved.fpsCap as number) ? (saved.fpsCap as number) : d.fpsCap,
    leafShadows: bool(saved.leafShadows, d.leafShadows),
    clouds: clamp(saved.clouds, L.clouds, d.clouds),
    areaMist: bool(saved.areaMist, d.areaMist),
    leafFall: clamp(saved.leafFall, L.leafFall, d.leafFall),
    flowers: clamp(saved.flowers, L.flowers, d.flowers),
    viewDistance: clamp(saved.viewDistance, L.viewDistance, d.viewDistance),
    glowMotes: clamp(saved.glowMotes, L.glowMotes, d.glowMotes),
    effects: clamp(saved.effects, L.effects, d.effects),
  };
}

/** Texture LOD bias for the leaf picture (0 when leaf blur is off). */
export function leafBlurBias(g: Pick<GraphicsSettings, 'leafBlur' | 'leafBlurAmount'>): number {
  return g.leafBlur ? g.leafBlurAmount * GraphicsLimits.leafBlurMaxBias : 0;
}

/** Whether the post chain needs the scene's depth (ambient occlusion, god rays or depth of field). */
export function needsFullChain(g: GraphicsSettings): boolean {
  return g.ambientOcclusion || g.godRays || g.depthOfField;
}

/** Whether a frame is due `elapsedMs` after the last drawn one under this cap (0 = always). */
export function frameDue(elapsedMs: number, fpsCap: number): boolean {
  return fpsCap <= 0 || elapsedMs >= (1000 / fpsCap) * GraphicsLimits.fpsCapSlack;
}

/** The sky's cloud cover with the Clouds setting applied, 0 .. 1. */
export function cloudCoverWith(cover: number, clouds: number): number {
  return Math.min(1, Math.max(0, cover * clouds));
}

/** Draw distance in metres for a world quality's base distance and the View distance setting. */
export function viewDistanceMetres(base: number, g: Pick<GraphicsSettings, 'viewDistance'>): number {
  return Math.round(base * g.viewDistance);
}
