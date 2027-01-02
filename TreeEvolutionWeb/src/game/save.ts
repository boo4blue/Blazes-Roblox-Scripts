// Phone-local save (localStorage): resources, every object's state (keyed by its layout index),
// creature positions, settings and camera. Versioned; a save made for a different world layout is
// ignored rather than applied to the wrong objects.
import type { GraphicsSettings } from '../config/graphicsSettings';
import type { SceneSave } from './sceneManager';
import type { InventorySave } from './items/inventory';
import type { WorldItemSave } from './items/worldItems';
import type { ResourceId } from '../core/resourceLedger';
import type { HumanHostSave } from './human/humanHost';
import type { RoleSave } from './role';
import type { HumanSave } from './human/humanState';
import type { FruitSave } from './fruit/fruitStore';
import type { SeedSave } from './seedNurture';
import type { FallenSave } from './fallenFriends';
import type { EnergySave } from './creatureEnergy';
import type { SkillTreeSave } from './creatureSkillTree';
import type { LimbSave } from './growth/limb';
import type { UndergroundSave } from '../world/underground/undergroundField';
import type { TunnelSave } from './underground/tunnelNetwork';
import type { DirtSave } from './underground/dirtVolume';
import type { NestSave } from './underground/nests';
import type { GroundDamageSave } from './surface/groundDamage';
import type { CaveSave } from './underground/caves';
import { Save as SaveTuning, type QualityLevel } from '../config/webTuning';
import type { CameraMode } from './cameraRig';
import type { InteractableSave } from './interactable';
import type { CreatureSave } from '../world/creature';
import type { RankSave } from './treeRank';
import type { QuestSave } from './quests';
import type { RebirthSave } from './rebirth';
import type { EssenceSave } from './lifeEssence';
import type { BondSave } from './creatureBond';
import type { PondSave } from './essencePond';
import type { DrinkSave } from './pondDrinking';
import type { BeastSave } from './beastPowers';
import type { OrderSave } from './monsterOrders';
import type { RevealSave } from './skillReveal';
import type { SpeciesSave } from './species';
import type { MutationSave } from './mutations';
import type { MaterialsSave } from './evolutionMaterials';
import type { RecordSave } from './playRecord';
import type { SpiritSave } from './spiritServant';
import type { AreaBossSave } from './areaBosses';
import type { BossRuleSave } from './bossRule';
import type { SpiritEyesSave } from './spiritEyes';
import type { ManaSenseSave } from './manaSense';
import type { RaidSave } from './bossRaids';

export const SAVE_VERSION = 1;

export interface SettingsSave {
  sensitivity: number;
  invertY: boolean;
  quality: QualityLevel;
  /** "Bloom & colour grade" (render/bloom.ts); missing in older saves = on. */
  postFx?: boolean;
  /** Settings "Grass density" 0.25..1 (GrassField.amount); missing in older saves = full. */
  grassDensity?: number;
  /** Settings → Graphics (config/graphicsSettings.ts). Missing in older saves: made from quality / postFx /
   *  grassDensity above, which stay in step with it (quality = graphics.base). */
  graphics?: GraphicsSettings;
  /** DragLook.settingsVersion the invertY choice was made under; an older one is reset to not inverted. */
  lookVersion?: number;
}

export interface GameSave {
  version: number;
  layout: string; // seed + prop count; objects are keyed by layout index
  savedAt: number; // ms since epoch
  resources: Partial<Record<ResourceId, number>>;
  abilities: string[];
  objects: Record<string, InteractableSave>;
  creatures: Record<string, CreatureSave>;
  camera: { yaw: number; pitch: number; mode: CameraMode };
  evolution?: number; // Evolution points
  daySeconds?: number; // in-game seconds since dawn of day 1
  upgrades?: Record<string, number>; // upgrade id -> level
  growth?: { limbs: LimbSave[]; underground: UndergroundSave; taproot?: number | null; tunnels?: TunnelSave; dirt?: DirtSave; nests?: NestSave; caves?: CaveSave; ground?: GroundDamageSave; scenery?: string[] }; // Step 2: roots / branches + buried world
  rank?: RankSave; // Step 3: Tier, learned skills, open skill choice
  quests?: QuestSave; // Step 4: main quest index / progress, today's dailies
  rebirth?: RebirthSave; // Step 4: rebirth count, Legacy level, when this life began
  essence?: EssenceSave; // Step 5: Life Essence, healed years, spirit fruit gifts (this life)
  bonds?: BondSave; // Step 5: trust / friendly per creature (layout index)
  ponds?: PondSave; // Step 5b: essence in each pond (no limit)
  drinking?: DrinkSave; // Step 5b: creature XP and drink orders (layout index)
  beast?: BeastSave; // Step 6: beast powers learned / unlocked
  orders?: OrderSave;
  autoFight?: number[]; // friends with Auto Fight on (monster screen)
  reveal?: RevealSave; // which skills have shown up and the counts toward hidden ones // Step 6: orders of friendly creatures (layout index)
  fruit?: FruitSave; // fruit stock, fruit on the ground, Spirit Blooms
  seeds?: SeedSave; // Seed Nurture: seed stock and helper trees
  energy?: EnergySave; // Step 6c: creatures' Stamina / Mana (layout index)
  skills?: SkillTreeSave; // friend skill tree: each creature's spends, in order (layout index)
  fallen?: FallenSave; // mortal friends: bodies waiting to be revived, weakened friends (layout index)
  species?: SpeciesSave; // Advanced Tree Evolution: picked species (this life)
  materials?: MaterialsSave; // Advanced Tree Evolution: rare materials (this life)
  record?: RecordSave; // Advanced Tree Evolution: play counters that reveal paths (this life)
  mutations?: MutationSave; // Advanced Tree Evolution: mutations bought (this life)
  areaLife?: AreaBossSave; // open world: area bosses, their followers, homes of the areas' animals
  bossRaids?: RaidSave; // open world: raid clocks and raids under way
  bossRule?: BossRuleSave; // tamed bosses ruling areas: crews, focus, stock, couriers
  spiritEyes?: SpiritEyesSave; // her Spirit Eyes toggle
  manaSense?: ManaSenseSave; // the tree's Mana Sense: quest progress, learned, range level, on
  spirit?: SpiritSave; // Spirit Servant: level, XP, body she is in, servants (kept through rebirth)
  human?: HumanHostSave; // the lost villager: arrival schedule, trust, and the villager's body
  role?: RoleSave; // playing as the tree or a human (main menu), and the human's gender
  player?: HumanSave; // the player's own human (playing as a human)
  playerItems?: { inv: InventorySave; world: WorldItemSave[] }; // phase B: their hand slots, bag, worn item; items they dropped
  worldScene?: SceneSave; // phase C: the player's human is in the forest or on the world map
}

const SETTINGS_KEY = `${SaveTuning.storageKey}.settings`;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // private mode / disabled storage: the game still runs, it just does not save
  }
}

export function loadGame(layout: string): GameSave | null {
  const raw = storage()?.getItem(SaveTuning.storageKey);
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as GameSave;
    if (s.version !== SAVE_VERSION || s.layout !== layout || typeof s.objects !== 'object') return null;
    return s;
  } catch {
    return null;
  }
}

export function writeGame(s: GameSave): boolean {
  try {
    storage()?.setItem(SaveTuning.storageKey, JSON.stringify(s));
    return true;
  } catch {
    return false; // quota exceeded etc.
  }
}

export function loadSettings(): Partial<SettingsSave> {
  try {
    return JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') as Partial<SettingsSave>;
  } catch {
    return {};
  }
}

export function writeSettings(s: SettingsSave): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Deletes progress; settings are kept. */
export function clearGame(): void {
  storage()?.removeItem(SaveTuning.storageKey);
}
