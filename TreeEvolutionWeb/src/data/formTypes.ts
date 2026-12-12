// Tree form data (formTuning.json, Advanced Tree Evolution part 4, web only): how big the tree is at
// each Tier, how each path shapes and tints it, the add-on meshes species and mutations put on it,
// the storage each size step adds, and the timing of the grow / orbit cinematic. Validated on load.
import raw from './formTuning.json';
import { MUTATIONS } from './mutationTypes';
import { RANK } from './rankTypes';
import { SPECIES } from './speciesTypes';

export const ADDON_KINDS = ['thorns', 'motes', 'buttresses', 'blossoms', 'plates', 'heartglow'] as const;
export type AddonKind = (typeof ADDON_KINDS)[number];

export type Rgb = [number, number, number];

export interface AddonDef {
  Kind: AddonKind;
  /** Pieces at stage 1 (stage 2 multiplies by Stage2.AddonCountScale). */
  Count: number;
  /** Metres at Tier scale 1 (grows with the tree). */
  Size: number;
  /** Linear 0..1. Motes, blossoms and the heart knot are unlit and glow: their colour is multiplied
   *  by the emissive strength (config/webTuning Render.emissiveStrength), so keep it about half. */
  Color: Rgb;
}

/** Shape changes; all optional (scales multiply, adds add, tints multiply). */
export interface FormLook {
  HeightScale?: number;
  GirthScale?: number;
  BranchesAdd?: number;
  RootsAdd?: number;
  BarkTint?: Rgb;
  LeafTint?: Rgb;
  Addons?: AddonDef[];
}

export interface PathForm extends FormLook {
  Path: string;
}

export interface MutationForm extends FormLook {
  Mutation: string;
}

export interface TransitionTuning {
  /** Real seconds the tree takes to grow into its new form. */
  GrowSeconds: number;
  /** Real seconds of the camera orbit (skippable). */
  OrbitSeconds: number;
  /** Turns of the orbit (0.5 = half way round). */
  OrbitTurns: number;
  /** Orbit distance = max(OrbitMinDistance, tree height × this). */
  OrbitDistancePerHeight: number;
  OrbitMinDistance: number;
  /** Camera height above the look-at point, as a fraction of the tree height. */
  OrbitRiseFraction: number;
  LookAtHeightFraction: number;
  /** Time constant (s) of the blend into / out of the cinematic camera. */
  CameraBlendSmoothing: number;
  /** Time constant (s) of the gameplay camera following a size change. */
  CameraSizeSmoothing: number;
  /** 1 = camera distances scale fully with the tree height, 0 = not at all. */
  CameraFollowsSize: number;
  MoteBobMetres: number;
  MoteBobSpeed: number;
}

/** The evolution screen's rotatable 3D preview (part 5). */
export interface PreviewTuning {
  /** Slow turn while nobody touches it. */
  AutoSpinDegPerSecond: number;
  /** Real seconds after a drag before the auto-spin picks up again. */
  SpinResumeSeconds: number;
  /** Degrees of turn per screen pixel dragged. */
  DragDegPerPixel: number;
  PitchMinDeg: number;
  PitchMaxDeg: number;
  StartPitchDeg: number;
  /** Zoom multiplies the framing distance (smaller = closer). */
  ZoomMin: number;
  ZoomMax: number;
  WheelZoomPerNotch: number;
  FieldOfViewDeg: number;
  /** Camera distance = max(FrameMinDistance, tree height × this) × zoom. */
  FrameDistancePerHeight: number;
  FrameMinDistance: number;
  LookAtHeightFraction: number;
  /** Time constant (s) of the framing easing to a new tree height. */
  FrameSmoothingSeconds: number;
  /** Ground disc radius = max(FrameMinDistance, tree height) × this. */
  GroundRadiusPerHeight: number;
  /** Linear 0..1. */
  GroundColor: Rgb;
  AmbientIntensity: number;
  SunIntensity: number;
  RimIntensity: number;
  /** Caps the preview canvas resolution on high-density screens. */
  MaxPixelRatio: number;
}

export interface FormTuning {
  /** Size multiplier per Tier (index = Tier). */
  TierScale: number[];
  /** Flat storage (Capacity) each Tier's size adds. */
  StoragePerTier: number[];
  TierBranchesAdd: number[];
  TierRootsAdd: number[];
  MaxBranches: number;
  MaxRoots: number;
  Stage2: { HeightScale: number; GirthScale: number; AddonCountScale: number };
  Paths: PathForm[];
  Mutations: MutationForm[];
  Transition: TransitionTuning;
  Preview: PreviewTuning;
}

export function validateForm(t: FormTuning): FormTuning {
  const fail = (msg: string): never => {
    throw new Error(`formTuning.json: ${msg}`);
  };
  const tiers = RANK.Tiers.length;
  const pos = (v: number, name: string) => {
    if (!(Number.isFinite(v) && v > 0)) fail(`${name} must be > 0`);
  };
  const nonNeg = (v: number, name: string) => {
    if (!(Number.isFinite(v) && v >= 0)) fail(`${name} must be >= 0`);
  };
  for (const k of ['TierScale', 'StoragePerTier', 'TierBranchesAdd', 'TierRootsAdd'] as const) {
    if (t[k].length !== tiers) fail(`${k} needs one value per Tier (${tiers})`);
    t[k].forEach((v, i) => (k === 'TierScale' ? pos(v, `${k}[${i}]`) : nonNeg(v, `${k}[${i}]`)));
  }
  for (let i = 1; i < tiers; i++) if (t.TierScale[i] < t.TierScale[i - 1]) fail('TierScale must not shrink');
  if (!(Number.isInteger(t.MaxBranches) && t.MaxBranches >= 2)) fail('MaxBranches must be an integer >= 2');
  if (!(Number.isInteger(t.MaxRoots) && t.MaxRoots >= 2)) fail('MaxRoots must be an integer >= 2');
  pos(t.Stage2.HeightScale, 'Stage2.HeightScale');
  pos(t.Stage2.GirthScale, 'Stage2.GirthScale');
  pos(t.Stage2.AddonCountScale, 'Stage2.AddonCountScale');
  const look = (l: FormLook, where: string) => {
    if (l.HeightScale !== undefined) pos(l.HeightScale, `${where}.HeightScale`);
    if (l.GirthScale !== undefined) pos(l.GirthScale, `${where}.GirthScale`);
    for (const k of ['BranchesAdd', 'RootsAdd'] as const) if (l[k] !== undefined && !Number.isInteger(l[k])) fail(`${where}.${k} must be an integer`);
    for (const k of ['BarkTint', 'LeafTint'] as const) {
      const c = l[k];
      if (c !== undefined && !(c.length === 3 && c.every((v) => Number.isFinite(v) && v >= 0))) fail(`${where}.${k} must be three numbers >= 0`);
    }
    for (const a of l.Addons ?? []) {
      if (!ADDON_KINDS.includes(a.Kind)) fail(`${where}: unknown add-on ${a.Kind}`);
      if (!(Number.isInteger(a.Count) && a.Count > 0)) fail(`${where}.${a.Kind}.Count must be an integer > 0`);
      pos(a.Size, `${where}.${a.Kind}.Size`);
      if (!(a.Color.length === 3 && a.Color.every((v) => v >= 0 && v <= 1))) fail(`${where}.${a.Kind}.Color must be three numbers 0..1`);
    }
  };
  const paths = new Set<string>();
  for (const p of t.Paths) {
    if (!SPECIES.Paths.some((x) => x.Id === p.Path)) fail(`unknown path ${p.Path}`);
    if (paths.has(p.Path)) fail(`path ${p.Path} listed twice`);
    paths.add(p.Path);
    look(p, p.Path);
  }
  for (const p of SPECIES.Paths) if (p.Enabled && !paths.has(p.Id)) fail(`enabled path ${p.Id} needs a form`);
  const muts = new Set<string>();
  for (const m of t.Mutations) {
    if (!MUTATIONS.Mutations.some((x) => x.Id === m.Mutation)) fail(`unknown mutation ${m.Mutation}`);
    if (muts.has(m.Mutation)) fail(`mutation ${m.Mutation} listed twice`);
    muts.add(m.Mutation);
    look(m, m.Mutation);
  }
  const tr = t.Transition;
  for (const k of ['GrowSeconds', 'OrbitSeconds', 'OrbitDistancePerHeight', 'OrbitMinDistance'] as const) pos(tr[k], `Transition.${k}`);
  for (const k of ['OrbitTurns', 'OrbitRiseFraction', 'LookAtHeightFraction', 'CameraBlendSmoothing', 'CameraSizeSmoothing', 'CameraFollowsSize', 'MoteBobMetres', 'MoteBobSpeed'] as const) nonNeg(tr[k], `Transition.${k}`);
  const pv = t.Preview;
  for (const k of ['DragDegPerPixel', 'ZoomMin', 'ZoomMax', 'WheelZoomPerNotch', 'FieldOfViewDeg', 'FrameDistancePerHeight', 'FrameMinDistance', 'MaxPixelRatio'] as const) pos(pv[k], `Preview.${k}`);
  for (const k of ['AutoSpinDegPerSecond', 'SpinResumeSeconds', 'LookAtHeightFraction', 'FrameSmoothingSeconds', 'GroundRadiusPerHeight', 'AmbientIntensity', 'SunIntensity', 'RimIntensity'] as const) nonNeg(pv[k], `Preview.${k}`);
  if (!(pv.GroundColor.length === 3 && pv.GroundColor.every((v) => v >= 0 && v <= 1))) fail('Preview.GroundColor must be three numbers 0..1');
  if (pv.ZoomMin > pv.ZoomMax) fail('Preview.ZoomMin must be <= ZoomMax');
  if (!(pv.PitchMinDeg <= pv.StartPitchDeg && pv.StartPitchDeg <= pv.PitchMaxDeg && pv.PitchMaxDeg < 90 && pv.PitchMinDeg > -90)) fail('Preview pitch must be -90 < Min <= Start <= Max < 90');
  return t;
}

export const FORM: FormTuning = validateForm(raw as FormTuning);
