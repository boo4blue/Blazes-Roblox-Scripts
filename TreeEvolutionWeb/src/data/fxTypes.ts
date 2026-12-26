// Visual effects tuning (web only): particle recipes, creature body motions, hit flashes, floating
// numbers and bloom. Every number lives in fxTuning.json; code only reads it.
import raw from './fxTuning.json';
import type { QualityLevel } from '../config/webTuning';

/** Cells of the generated sprite atlas (world/fx/fxSprites.ts). */
export const SPRITES = ['soft', 'spark', 'leaf', 'ring', 'z', 'heart', 'dust', 'star', 'thorn', 'shard', 'mist', 'spore'] as const;
export type SpriteName = (typeof SPRITES)[number];

/** Where particles start and which way they fly. */
export const SHAPES = ['sphere', 'up', 'ring', 'disc', 'forward', 'orbit'] as const;
export type ShapeName = (typeof SHAPES)[number];

export type Rgb = [number, number, number];

export interface ParticleRecipe {
  Sprite: SpriteName;
  Additive: boolean; // glow (adds light) or plain (dust, dirt)
  Count: number; // per play, before the quality CountScale
  Shape: ShapeName;
  Radius: number; // m: spawn radius around the point
  Speed: [number, number]; // m/s, random in range
  Life: [number, number]; // s, random in range
  Size: [number, number]; // m: at birth, at death
  ColorStart: Rgb;
  ColorEnd: Rgb;
  Intensity: number; // colour multiplier; above 1 blooms on High quality
  Gravity: number; // m/s², negative falls
  Drag: number; // per second
  Spin: number; // rad/s, random sign (leaves, stars)
  Orbit: number; // rad/s around the spawn point's vertical axis (stun stars)
  Up: number; // m/s added upward to every particle
  Upright: boolean; // no random rotation: the sprite stands up (thorns)
  Spread: number; // 'forward' only: sideways scatter of the direction (0 = a straight line)
}

export interface MotionDef {
  Seconds: number;
  Lunge: number; // m toward the facing direction (out and back)
  Lift: number; // m up (out and back)
  Pitch: number; // degrees nose down (negative = nose up)
  Roll: number; // degrees of side wobble amplitude
  WobbleHz: number;
  Stretch: number; // + longer and thinner, − squashed
  Spin: number; // turns around the vertical axis
  Pop: number; // grows from (1 − Pop) with an overshoot (coming out of the ground)
}

export interface AbilityFxDef {
  /** Played at the ability's point when it is used. */
  Burst: string[];
  /** Played at the user's feet when it is used. */
  User: string[];
  /** Body motion of the user. */
  Motion: string;
  /** Played on the user every TrailSeconds while the ability lasts. */
  Trail: string[];
  TrailSeconds: number;
}

/** A tree skill (Razor Leaves, Morning Mist, Drowse Spores) when it is used. */
export interface SkillFxDef {
  /** Played where it is cast from (the canopy, or a controlled tip). */
  Burst: string[];
  /** Fly from the caster to the target (empty = none). */
  Projectile: string[];
  FlightSeconds: number;
  /** Played at the target when the projectile arrives. */
  Impact: string[];
}

/** A lasting area (Morning Mist around the trunk, the Drowse Spores cloud): Recipes every Seconds. */
export interface ZoneFxDef {
  Recipes: string[];
  Seconds: number;
  Radius: number; // m: used when the skill itself has no radius
  Lift: number; // m above the ground
}

export interface FxTuning {
  Particles: {
    MaxParticles: Record<QualityLevel, number>; // per layer (glow / plain)
    CountScale: Record<QualityLevel, number>;
    FadeIn: number; // fraction of life
    FadeOutFrom: number; // fraction of life where fading out starts
    MaxSizePx: number; // point size cap
    NearFade: [number, number]; // m from the camera: invisible closer than [0], full from [1]
  };
  Bloom: { Strength: number; Radius: number; Threshold: number };
  HitFlash: { Seconds: number; Strength: number; Damage: Rgb; Heal: Rgb };
  Numbers: {
    RiseUnits: number; // HUD units a number floats up
    Seconds: number;
    MergeSeconds: number; // hits / heals on one creature within this are summed into one number
    MinHeal: number; // smaller heal totals are not shown
    MaxDistance: number; // m from the camera
    DamageColor: string;
    HealColor: string;
    InfoColor: string;
    FontUnits: number;
  };
  Recipes: Record<string, ParticleRecipe>;
  Motions: Record<string, MotionDef>;
  Abilities: Record<string, AbilityFxDef>;
  /** Ongoing states shown on a creature: recipe and how often. */
  States: Record<'drowsy' | 'stunned' | 'asleep' | 'underground' | 'soaring', { Recipe: string; Seconds: number }>;
  /** One-off events. */
  Events: Record<'hit' | 'kill' | 'heal' | 'emerge', string[]>;
  Skills: Record<string, SkillFxDef>;
  Zones: Record<string, ZoneFxDef>;
  /** Root / branch tip actions (impale, wrap, break…): recipes at the tip when it succeeds. */
  Actions: Record<string, string[]>;
  /** Glow travelling down a root connected to water / a crystal, tip to base. */
  Pulse: { Recipe: string; Seconds: number; Speed: number };
  /** Vines coiling around a creature a root has wrapped. */
  Wrap: { Recipe: string; Seconds: number };
  /** Object-card actions (analyze, protect…): recipes at the object when it succeeds. */
  Cards: Record<string, string[]>;
  /** Leaves and a faint bubble around a creature while the tree protects it. */
  Shield: { Recipes: string[]; Seconds: number };
  /** Where Brew plays: Ahead m in front of the camera and Lift m up the screen (Brew is tapped on a
   *  card, the camera sits at the crown and may look anywhere, so the swirl is placed in view). */
  Brew: { Ahead: number; Lift: number };
  /** One-off moments (level_up, befriend, revive, brew, skill_spend): recipes where they happen. */
  Moments: Record<string, string[]>;
  /** Column of light where a fallen friend is revived (a mesh, not particles). */
  Pillar: PillarDef;
}

export interface PillarDef {
  Seconds: number;
  /** Fraction of Seconds spent growing in / at full brightness; the rest fades out. */
  GrowFraction: number;
  Height: number;
  Radius: number;
  Color: [number, number, number];
  Opacity: number;
}

export function validateFxTuning(f: FxTuning): FxTuning {
  const fail = (m: string): never => {
    throw new Error(`fxTuning.json: ${m}`);
  };
  const range = (r: [number, number], what: string) => {
    if (!(Array.isArray(r) && r.length === 2 && r[0] >= 0 && r[1] >= r[0])) fail(`${what}: bad range`);
  };
  for (const [id, r] of Object.entries(f.Recipes)) {
    if (!SPRITES.includes(r.Sprite)) fail(`recipe ${id}: unknown sprite ${r.Sprite}`);
    if (!SHAPES.includes(r.Shape)) fail(`recipe ${id}: unknown shape ${r.Shape}`);
    if (!(r.Count >= 1 && r.Radius >= 0 && r.Intensity > 0 && r.Drag >= 0)) fail(`recipe ${id}: bad numbers`);
    range(r.Speed, `recipe ${id} Speed`);
    range(r.Life, `recipe ${id} Life`);
    if (!(r.Life[0] > 0 && r.Size[0] >= 0 && r.Size[1] >= 0)) fail(`recipe ${id}: bad life / size`);
    for (const c of [r.ColorStart, r.ColorEnd]) if (!(c.length === 3 && c.every((v) => v >= 0 && v <= 1))) fail(`recipe ${id}: colours are 0..1`);
  }
  const recipe = (id: string, where: string) => {
    if (id && !f.Recipes[id]) fail(`${where}: unknown recipe ${id}`);
  };
  for (const [id, m] of Object.entries(f.Motions)) if (!(m.Seconds > 0 && m.Pop >= 0 && m.Pop < 1)) fail(`motion ${id}: bad numbers`);
  for (const [id, a] of Object.entries(f.Abilities)) {
    [...a.Burst, ...a.User, ...a.Trail].forEach((r) => recipe(r, `ability ${id}`));
    if (a.Motion && !f.Motions[a.Motion]) fail(`ability ${id}: unknown motion ${a.Motion}`);
    if (a.Trail.length && !(a.TrailSeconds > 0)) fail(`ability ${id}: TrailSeconds`);
  }
  for (const [id, s] of Object.entries(f.States)) {
    recipe(s.Recipe, `state ${id}`);
    if (!(s.Seconds > 0)) fail(`state ${id}: Seconds`);
  }
  for (const [id, list] of Object.entries(f.Events)) list.forEach((r) => recipe(r, `event ${id}`));
  for (const [id, r] of Object.entries(f.Recipes)) if (!(r.Spread >= 0 && typeof r.Upright === 'boolean')) fail(`recipe ${id}: Spread / Upright`);
  for (const [id, k] of Object.entries(f.Skills)) {
    [...k.Burst, ...k.Impact, ...k.Projectile].forEach((r) => recipe(r, `skill ${id}`));
    if (k.Projectile.length && !(k.FlightSeconds > 0)) fail(`skill ${id}: FlightSeconds`);
  }
  for (const [id, z] of Object.entries(f.Zones)) {
    z.Recipes.forEach((r) => recipe(r, `zone ${id}`));
    if (!z.Recipes.length || !(z.Seconds > 0 && z.Radius > 0)) fail(`zone ${id}: bad numbers`);
  }
  for (const [id, list] of Object.entries(f.Actions)) list.forEach((r) => recipe(r, `action ${id}`));
  recipe(f.Pulse.Recipe, 'Pulse');
  recipe(f.Wrap.Recipe, 'Wrap');
  if (!(f.Pulse.Seconds > 0 && f.Pulse.Speed > 0 && f.Wrap.Seconds > 0)) fail('Pulse / Wrap: bad numbers');
  for (const [id, list] of Object.entries(f.Cards)) list.forEach((r) => recipe(r, `card ${id}`));
  for (const [id, list] of Object.entries(f.Moments)) list.forEach((r) => recipe(r, `moment ${id}`));
  f.Shield.Recipes.forEach((r) => recipe(r, 'Shield'));
  if (!(f.Shield.Recipes.length && f.Shield.Seconds > 0)) fail('Shield: bad numbers');
  if (!(f.Brew.Ahead > 0)) fail('Brew: bad numbers');
  const pl = f.Pillar;
  if (!(pl.Seconds > 0 && pl.GrowFraction > 0 && pl.GrowFraction < 1 && pl.Height > 0 && pl.Radius > 0 && pl.Opacity > 0 && pl.Opacity <= 1)) fail('Pillar: bad numbers');
  if (!(pl.Color.length === 3 && pl.Color.every((v) => v >= 0 && v <= 1))) fail('Pillar: colour is 0..1');
  if (!(f.Particles.NearFade[0] >= 0 && f.Particles.NearFade[1] > f.Particles.NearFade[0])) fail('Particles: NearFade');
  if (!(f.Particles.FadeIn >= 0 && f.Particles.FadeOutFrom > f.Particles.FadeIn && f.Particles.FadeOutFrom <= 1)) fail('Particles: fades');
  if (!(f.Numbers.Seconds > 0 && f.Numbers.MergeSeconds >= 0 && f.HitFlash.Seconds > 0)) fail('Numbers / HitFlash: bad numbers');
  return f;
}

export const FX: FxTuning = validateFxTuning(raw as unknown as FxTuning);
