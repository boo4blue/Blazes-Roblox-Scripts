// Area life tuning (web only, open world step C part 4): one kind of animal per named area, the area's
// boss (an evolved, different-looking form of it) and its followers, when bosses spawn and how hard they
// are to tame. Numbers live in areaLifeTuning.json. The object definitions the game looks up (the animal,
// its boss and their remains) are built from the kinds here, so tuning.json (shared with the C++ core)
// stays untouched.
import raw from './areaLifeTuning.json';
import type { ObjectDef } from './types';

export type Rgb = [number, number, number];
export type AreaGait = 'hop' | 'fly';
/** How followers stand round their boss: one tight group, several packs, or each on its own. */
export type GroupPattern = 'cluster' | 'pack' | 'spread';

export interface AreaLifeColors {
  Body: Rgb;
  Belly: Rgb;
  Accent: Rgb; // horns, claws, tusks, crown
  Glow: Rgb; // eyes and markings (emissive)
}

/** Hop gait in cm (like tuning.json's Creatures); fly gait: orbit cm, rad/s, flaps, FlyHeight m. */
export interface AreaMoveTuning {
  HopDistance?: number;
  HopSeconds?: number;
  HopHeight?: number;
  RestMin?: number;
  RestMax?: number;
  WanderRadius?: number;
  FleeHops?: number;
  OrbitRadius?: number;
  OrbitSpeed?: number;
  BobHeight?: number;
  FlapHz?: number;
  FlapDegrees?: number;
  FlyHeight?: number;
}

export interface AreaKindTuning {
  Area: string; // worldTuning.json area id
  Id: string;
  Name: string;
  BossName: string;
  Description: string;
  BossDescription: string;
  Gait: AreaGait;
  Size: number; // model scale (1 = ~1 m long)
  BossSize: number;
  Level: [number, number]; // min, max rolled level of a normal animal
  Health: [number, number]; // base, per level
  Defense: [number, number]; // base, per level
  Speed: [number, number]; // base, per level
  Move: AreaMoveTuning;
  Group: { Pattern: GroupPattern; PackSize: [number, number]; PackSpread: number }; // m between pack members
  Colors: AreaLifeColors;
  BossColors: AreaLifeColors;
  Nutrients: number; // held by its remains (the boss's hold ×BossRemainsFactor)
}

export interface AreaLifeTuning {
  SlotBase: number; // save keys: SlotBase + area order × SlotsPerArea + slot
  SlotsPerArea: number;
  BossSlots: number; // tamed bosses keep their slot, so an area holds a few
  FollowerSlots: number; // shared by the reigning boss's followers and earlier ones that became tames
  Wild: { Count: number; RespawnSeconds: number; SpreadFraction: number }; // animals always roaming each area
  Boss: {
    SpawnMinutes: number; // play time between a boss's death / taming and the next one
    Followers: [number, number];
    LevelPerFollower: number;
    HealthPerFollower: number; // ×max health per follower (on top of 1)
    DefensePerFollower: number;
    FloorFraction: number; // its health never drops below this fraction of max
    HomeFraction: number; // its home lies within this fraction of the area's radius from the centre
    LeashFraction: number; // followers stay within this fraction of the area's radius
    MenuReach: number; // m: the Possess / Spare / Kill choice works this close
    BeatenMargin: number; // beaten (the menu opens) at or below FloorFraction × (1 + this) of max health
    SpareHealFraction: number; // Spare: it gets back to this fraction of max health and keeps its reign
    LevelUpMinutes: number; // a reigning boss gains a level every this many minutes of play time…
    /** …up to this many levels above the level it rose with; left out = no cap (user 2026-12-06: no limits). */
    MaxGrowthLevels?: number;
    FollowerSpawnMinutes: number; // a reigning boss (spared ones too) gains a new follower every this many minutes of play time…
    MaxFollowers: number; // …while it has fewer than this many living followers
  };
  Tame: {
    BaseDays: number; // a normal body becomes a servant after the spirit's ServantDays; a boss after this…
    DaysPerLevel: number; // …plus this per level…
    DaysPerFollower: number; // …and this per follower…
    MaxDays: number; // …up to this
    WayStrongerLevels: number; // the spirit (or the tree's level) this many levels above it: tame it untouched
    TreeTierLevels: number[]; // the tree's level for this purpose, per rank tier (Mortal, Awakened, Ascendant)
    SpareTrust: number; // trust a boss gives the tree when spared (then Life Essence / fruit add more)
    TrustPerLevel: number; // a boss needs Bond.TrustToBefriend + round(this × level + TrustPerFollower × followers)…
    TrustPerFollower: number;
    MaxExtraTrust: number; // …extra trust, at most this
  };
  Raid: {
    EveryDays: number; // world days between visits: the weakest boss neither tamed nor trusting raids (or sends a gift)
    ArriveDistance: number; // m from the trunk where the raiders show up
    CampRadius: number; // m: they head for spots this close to the trunk
    AggroRadius: number; // m: a raider goes for any friend (whatever its level) this close
    DurationSeconds: number; // world s the raid lasts; then the survivors go back to their area
  };
  Gift: {
    StrongerLevels: number; // the tree's side (spirit level or tree tier level) this far above that boss: a gift, not a raid
    Essence: number; // Life Essence in a gift…
    Nutrients: number; // …and Nutrients…
    PerBossLevel: number; // …each × (1 + this × the boss's level)
    WaitSeconds: number; // world s the gift bearer waits by the tree before it goes home
    CardReach: number; // m from the trunk: the Accept / Attack card shows once the bearer is this close
  };
  War: {
    EveryDays: number; // attacking a gift bearer: its boss raids at once and then every this many world days until its reign ends
  };
  Kinds: AreaKindTuning[];
}

const BOSS_REMAINS_FACTOR = 4;
const BOSS_LEVEL_SPAN = 5; // a boss rolls from (max level + 1) to this many levels more, before followers

export function animalId(k: AreaKindTuning): string {
  return `area_${k.Id}`;
}
export function bossId(k: AreaKindTuning): string {
  return `area_${k.Id}_boss`;
}

export function validateAreaLife(t: AreaLifeTuning): AreaLifeTuning {
  const fail = (msg: string) => {
    throw new Error(`areaLifeTuning.json: ${msg}`);
  };
  const pos = (v: number, what: string) => {
    if (!(v > 0)) fail(`${what} must be > 0`);
  };
  pos(t.SlotsPerArea, 'SlotsPerArea');
  if (!(t.SlotBase >= 0)) fail('SlotBase must be >= 0');
  if (!(t.Wild.Count >= 0) || !Number.isInteger(t.Wild.Count)) fail('Wild.Count must be a whole number >= 0');
  pos(t.Wild.RespawnSeconds, 'Wild.RespawnSeconds');
  const b = t.Boss;
  pos(b.SpawnMinutes, 'Boss.SpawnMinutes');
  if (!(b.Followers[0] >= 0 && b.Followers[1] >= b.Followers[0])) fail('Boss.Followers must be [min, max], 0 <= min <= max');
  if (!(t.BossSlots >= 1 && Number.isInteger(t.BossSlots))) fail('BossSlots must be a whole number >= 1');
  if (!(t.FollowerSlots >= b.Followers[1] && Number.isInteger(t.FollowerSlots))) fail('FollowerSlots must be a whole number >= Boss.Followers max');
  if (t.BossSlots + t.Wild.Count + t.FollowerSlots > t.SlotsPerArea) fail('SlotsPerArea too small for the bosses, the wild animals and the followers');
  if (!(b.FloorFraction > 0 && b.FloorFraction < 1)) fail('Boss.FloorFraction must be in (0, 1)');
  for (const [v, w] of [[b.HomeFraction, 'HomeFraction'], [b.LeashFraction, 'LeashFraction'], [t.Wild.SpreadFraction, 'Wild.SpreadFraction']] as const)
    if (!(v > 0 && v <= 1)) fail(`${w} must be in (0, 1]`);
  pos(b.MenuReach, 'Boss.MenuReach');
  const r = t.Raid;
  pos(r.EveryDays, 'Raid.EveryDays');
  pos(r.ArriveDistance, 'Raid.ArriveDistance');
  pos(r.CampRadius, 'Raid.CampRadius');
  pos(r.AggroRadius, 'Raid.AggroRadius');
  pos(r.DurationSeconds, 'Raid.DurationSeconds');
  if (!(r.CampRadius < r.ArriveDistance)) fail('Raid.CampRadius must be below Raid.ArriveDistance');
  const gf = t.Gift;
  pos(gf.StrongerLevels, 'Gift.StrongerLevels');
  pos(gf.WaitSeconds, 'Gift.WaitSeconds');
  pos(gf.CardReach, 'Gift.CardReach');
  if (!(gf.CardReach > r.CampRadius)) fail('Gift.CardReach must be above Raid.CampRadius (the bearer camps within CampRadius)');
  if (!(gf.Essence >= 0 && gf.Nutrients >= 0 && gf.PerBossLevel >= 0)) fail('Gift: Essence, Nutrients, PerBossLevel must be >= 0');
  pos(t.War.EveryDays, 'War.EveryDays');
  if (!(b.BeatenMargin >= 0)) fail('Boss.BeatenMargin must be >= 0');
  pos(b.LevelUpMinutes, 'Boss.LevelUpMinutes');
  if (b.MaxGrowthLevels !== undefined && !(Number.isInteger(b.MaxGrowthLevels) && b.MaxGrowthLevels >= 0)) fail('Boss.MaxGrowthLevels must be a whole number >= 0 (or left out for no cap)');
  pos(b.FollowerSpawnMinutes, 'Boss.FollowerSpawnMinutes');
  if (!(Number.isInteger(b.MaxFollowers) && b.MaxFollowers >= b.Followers[1])) fail('Boss.MaxFollowers must be a whole number >= Boss.Followers max');
  if (!(t.FollowerSlots >= b.MaxFollowers)) fail('FollowerSlots must be >= Boss.MaxFollowers');
  if (!(b.SpareHealFraction > b.FloorFraction && b.SpareHealFraction <= 1)) fail('Boss.SpareHealFraction must be in (FloorFraction, 1]');
  const m = t.Tame;
  if (!(m.BaseDays > 0 && m.MaxDays >= m.BaseDays)) fail('Tame: BaseDays > 0 and MaxDays >= BaseDays');
  if (!(m.TreeTierLevels.length > 0 && m.TreeTierLevels.every((v, i, a) => v >= 0 && (i === 0 || v >= a[i - 1])))) fail('Tame.TreeTierLevels must be non-decreasing numbers >= 0');
  if (!(m.SpareTrust >= 0 && m.TrustPerLevel >= 0 && m.TrustPerFollower >= 0 && m.MaxExtraTrust >= 0)) fail('Tame: SpareTrust, TrustPerLevel, TrustPerFollower, MaxExtraTrust must be >= 0');
  if (!(m.DaysPerLevel >= 0 && m.DaysPerFollower >= 0 && m.WayStrongerLevels > 0)) fail('Tame: per-level / per-follower days >= 0, WayStrongerLevels > 0');
  const seen = new Set<string>();
  for (const k of t.Kinds) {
    if (seen.has(k.Id)) fail(`duplicate kind ${k.Id}`);
    seen.add(k.Id);
    if (k.Gait !== 'hop' && k.Gait !== 'fly') fail(`${k.Id}: Gait must be hop or fly`);
    pos(k.Size, `${k.Id}.Size`);
    if (!(k.BossSize > k.Size)) fail(`${k.Id}: BossSize must be bigger than Size`);
    if (!(k.Level[0] >= 1 && k.Level[1] >= k.Level[0])) fail(`${k.Id}: bad Level range`);
    if (!(k.Group.PackSize[0] >= 1 && k.Group.PackSize[1] >= k.Group.PackSize[0])) fail(`${k.Id}: bad Group.PackSize`);
    pos(k.Group.PackSpread, `${k.Id}.Group.PackSpread`);
    if (!['cluster', 'pack', 'spread'].includes(k.Group.Pattern)) fail(`${k.Id}: bad Group.Pattern`);
    const need = k.Gait === 'hop' ? (['HopDistance', 'HopSeconds', 'HopHeight', 'RestMin', 'RestMax', 'WanderRadius', 'FleeHops'] as const) : (['OrbitRadius', 'OrbitSpeed', 'BobHeight', 'FlapHz', 'FlapDegrees', 'FlyHeight'] as const);
    for (const key of need) if (typeof k.Move[key] !== 'number') fail(`${k.Id}: Move.${key} missing`);
  }
  return t;
}

/** True for the areas' flying animals (their possessed bodies hover like a glowmoth). */
export function isAreaFlyer(definitionId: string, t: AreaLifeTuning = AREA_LIFE): boolean {
  return t.Kinds.some((k) => k.Gait === 'fly' && (definitionId === animalId(k) || definitionId === bossId(k)));
}

export const AREA_LIFE: AreaLifeTuning = validateAreaLife(raw as AreaLifeTuning);

const ACTIONS = ['inspect', 'analyze', 'attack', 'protect', 'influence'];

function remains(id: string, name: string, nutrients: number, timeout: number): ObjectDef {
  return {
    Id: id,
    DisplayName: `${name} Remains`,
    Category: 'Remains',
    CategoryIcon: 'Animal',
    Description: `What is left of the ${name.toLowerCase()}.`,
    InspectText: 'It will feed the soil, and you.',
    Actions: ['inspect', 'absorb_nutrients'],
    Holds: [{ Resource: 'Nutrients', Capacity: nutrients, StartFraction: 1, RegenPerSecond: 0 }],
    RemainsTimeoutSeconds: timeout,
  };
}

/** The objects (animal, boss, remains of each) for the DataStore. Respawning is managed by areaLife, so none respawn by themselves. */
export function areaLifeObjects(t: AreaLifeTuning = AREA_LIFE): ObjectDef[] {
  const out: ObjectDef[] = [];
  const timeout = 300;
  for (const k of t.Kinds) {
    const level = (min: number, max: number) => ({
      MinLevel: min,
      MaxLevel: max,
      HealthBase: k.Health[0],
      HealthPerLevel: k.Health[1],
      DefenseBase: k.Defense[0],
      DefensePerLevel: k.Defense[1],
      MaxDefense: 0.75,
      SpeedBase: k.Speed[0],
      SpeedPerLevel: k.Speed[1],
      KillPointsPerLevel: 0.1,
      RemainsPointsPerLevel: 0.1,
    });
    out.push({
      Id: animalId(k),
      DisplayName: k.Name,
      Category: 'Animal',
      CategoryIcon: 'Animal',
      Description: k.Description,
      InspectText: 'It belongs to this land.',
      Actions: ACTIONS,
      MaxHealth: k.Health[0],
      RemainsId: `${animalId(k)}_remains`,
      Level: level(k.Level[0], k.Level[1]),
    });
    out.push(remains(`${animalId(k)}_remains`, k.Name, k.Nutrients, timeout));
    out.push({
      Id: bossId(k),
      DisplayName: k.BossName,
      Category: 'Animal',
      CategoryIcon: 'Animal',
      Description: k.BossDescription,
      InspectText: 'The lord of this land. It cannot be brought below 1% life: then choose its fate.',
      Actions: ACTIONS,
      MaxHealth: k.Health[0] * 4,
      RemainsId: `${bossId(k)}_remains`,
      Level: { ...level(k.Level[1] + 1, k.Level[1] + BOSS_LEVEL_SPAN), HealthBase: k.Health[0] * 4, HealthPerLevel: k.Health[1] * 2 },
    });
    out.push(remains(`${bossId(k)}_remains`, k.BossName, k.Nutrients * BOSS_REMAINS_FACTOR, timeout));
  }
  return out;
}
