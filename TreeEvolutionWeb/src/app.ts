// Wires the systems together and runs the frame loop (the web counterpart of ATreeGameMode +
// ATreePlayerController + ATreePawn). Each system lives in its own file; this one only connects them.
import * as THREE from 'three';
import { glowMoteAmount } from './world/terrain/glowMotes';
import { crownOf, type Crown } from './game/canopyAvoid';
import { DEFAULT_QUALITY, QUALITY_PRESETS, Render, Save as SaveTuning, type QualityLevel } from './config/webTuning';
import { RESOURCE_IDS } from './core/resourceLedger';
import { linearToCss, type DataStore } from './data/dataStore';
import type { TreeContext } from './game/actionEvaluator';
import { CameraRig } from './game/cameraRig';
import { GameClock } from './game/clock';
import { InteractionController } from './game/interaction';
import { formatPoints, killPoints, statsFor } from './game/creatureStats';
import { DayNightClock } from './game/dayNight';
import { Evolution } from './game/evolution';
import { TreeUpgrades } from './game/upgrades';
import { TreeProgress } from './game/progress';
import { clearGame, loadGame, loadSettings, writeGame, writeSettings, type GameSave, type SettingsSave } from './game/save';
import { pickAtScreen } from './game/selection';
import { TouchInput } from './game/touchInput';
import { TreeResources } from './game/treeResources';
import { createAtmosphere, shadowCentre, type Atmosphere } from './render/atmosphere';
import { installFogCurve } from './render/fogCurve';
import { WORLD } from './data/worldTypes';
import { DayNightLighting } from './render/dayNightLighting';
import { TwilightLook } from './render/twilight';
import { AreaFog } from './world/areaFog';
import { AreaSky } from './world/areaSky';
import { AreaGrade } from './world/areaGrade';
import { AreaFall } from './world/areaFall';
import { AreaBannerWatch } from './game/areaBanner';
import { AreaBosses } from './game/areaBosses';
import { BossRule, stockText } from './game/bossRule';
import { SpiritEyes, type EyesMark } from './game/spiritEyes';
import { SPIRIT_EYES } from './data/spiritEyesTypes';
import { SpiritEyesLabels } from './ui/spiritEyesLabels';
import { ManaSense, type SenseMark } from './game/manaSense';
import { MANA_SENSE } from './data/manaSenseTypes';
import { ManaSenseLabels } from './ui/manaSenseLabels';
import { TreeWaypoint } from './ui/treeWaypoint';
import type { BossTabHost } from './ui/bossTab';
import { BossCrewAi } from './game/bossCrewAi';
import { BOSS_RULE } from './data/bossRuleTypes';
import { BossMenu } from './ui/bossMenu';
import { GiftCard } from './ui/giftCard';
import { treePowerLevel } from './game/bossChoice';
import { BossRaids } from './game/bossRaids';
import { AREA_LIFE } from './data/areaLifeTypes';
import { AreaBanner } from './ui/areaBanner';
import { BulletTimeBadge } from './ui/bulletTimeBadge';
import { BulletTime } from './game/bulletTime';
import { TIME } from './data/timeTypes';
import { ClockPanel } from './ui/clockPanel';
import { StatusPanel } from './ui/statusPanel';
import { sharedUniforms } from './render/materials';
import { GameRenderer } from './render/renderer';
import { HudRoot } from './ui/hud';
import { HudMetrics } from './core/hudLayout';
import { InteractionPanel } from './ui/interactionPanel';
import { ResourcePanel } from './ui/resourcePanel';
import { SpiritHud, HUD_COLORS, type HudBar, type SpiritHudModel } from './ui/spiritHud';
import { SettingsPanel } from './ui/settingsPanel';
import { cloudCoverWith, frameDue, GraphicsLimits, leafBlurBias, resolveGraphics, viewDistanceMetres } from './config/graphicsSettings';
import { syncLeafShadows } from './render/leafShadows';
import { leafCardTexture } from './world/terrain/treeShapes';
import { leafPictureBias } from './render/materials';
import { Toast } from './ui/toast';
import { DragLook, GrassField, Ui, XrayLook } from './config/webTuning';
import type { TreeCoreWasm } from './wasm/coreBridge';
import { Creature } from './world/creature';
import { Forest } from './world/forestDirector';
import { WispSystem } from './world/wisp';
import { LimbControl } from './game/limbControl';
import { RANK, type SkillId } from './data/rankTypes';
import { monsterTier } from './game/treeRank';
import { TreeRank } from './game/treeRank';
import { ActiveSkills } from './game/activeSkills';
import { SkillReveal } from './game/skillReveal';
import { ageYears, formatLife, lifeState, type LifeState } from './game/lifespan';
import { SkillBar, type BarSkill } from './ui/skillBar';
import { QUESTS } from './data/questTypes';
import { QuestLog } from './game/quests';
import { questBus } from './game/questEvents';
import { paralysis } from './game/paralysis';
import { SpiritField } from './game/spiritField';
import { SeedNurture } from './game/seedNurture';
import { HelperTreesView } from './world/helperTrees';
import { SpiritFieldRing } from './world/spiritFieldRing';
import { controlSkillPlans, razorPlan, tipOrigin } from './game/controlSkills';
import { Rebirths, rebornSave, type RebirthChoice } from './game/rebirth';
import { QuestPopup } from './ui/questPopup';
import { RebirthDialog } from './ui/rebirthDialog';
import { ESSENCE } from './data/essenceTypes';
import { LifeEssence } from './game/lifeEssence';
import { CreatureBonds } from './game/creatureBond';
import { EssencePanel } from './ui/essencePanel';
import { formatAmounts, rootReachM, type ActionView } from './game/actionEvaluator';
import type { Interactable } from './game/interactable';
import { EssencePonds, pondEssenceText } from './game/essencePond';
import { PondDrinking } from './game/pondDrinking';
import { PondGlow } from './world/pondGlow';
import { BEAST, type PowerId } from './data/beastTypes';
import { BeastPowers } from './game/beastPowers';
import { MonsterOrders } from './game/monsterOrders';
import { PlayerFocus } from './game/playerFocus';
import { CreatureCombat } from './game/creatureCombat';
import { FallenFriends } from './game/fallenFriends';
import { CreatureEnergy } from './game/creatureEnergy';
import { CreatureSkillTree } from './game/creatureSkillTree';
import { CreatureSkillMenu } from './ui/creatureSkillMenu';
import { CreatureAbilities } from './game/creatureAbilities';
import { AbilityFx } from './world/abilityFx';
import { FX } from './data/fxTypes';
import { Particles } from './world/fx/particles';
import { FxDirector } from './world/fx/fxDirector';
import { TreeFx, type FxZone, type Point3 } from './world/fx/treeFx';
import { MomentFx } from './world/fx/momentFx';
import { EvolutionGlow } from './world/fx/evolutionGlow';
import { LightPillars } from './world/fx/lightPillar';
import { FloatingNumbers } from './ui/floatingNumbers';
import type { AbilityId } from './data/beastTypes';
import { CommandController } from './game/commandController';
import { CommandMenu } from './ui/commandMenu';
import { groundAtScreen } from './game/groundPick';
import { FruitController } from './game/fruit/fruitController';
import { SEED_NURTURE, SPIRIT_FIELD, UPGRADES } from './data/upgradeTypes';
import { GROWTH } from './data/growthTypes';
import { SPECIES, type PerkId } from './data/speciesTypes';
import { EvolutionMaterials } from './game/evolutionMaterials';
import { PlayRecord } from './game/playRecord';
import { TreeSpecies } from './game/species';
import { SpeciesSkills } from './game/speciesSkills';
import { TreeMutations } from './game/mutations';
import { MUTATIONS } from './data/mutationTypes';
import { FORM } from './data/formTypes';
import { computeForm, formBonus, formWith, type FormCandidate, type TreeForm } from './game/treeForm';
import { EvolutionScreen } from './ui/evolutionScreen';
import type { PreviewRequest } from './ui/evolutionTab';
import { TreePreview } from './world/treePreview';
import { TreeFormView, type FormChangeInfo } from './world/treeFormView';
import { CinematicBar } from './ui/cinematicBar';
import { PossessionMode } from './game/possessionMode';
import { creatureName, type LinkKind, type PossessAction } from './game/possession';
import { SPIRIT } from './data/spiritTypes';
import { servantSeconds } from './game/spiritHost';
import { DEV, devSections, pickSpawn, type DevHost, type SpawnCandidate } from './game/devTools';
import { DevPanel } from './ui/devPanel';
import { SpiritServant, nameOf as spiritBodyName } from './game/spiritServant';
import { SpiritBrain } from './game/spiritBrain';
import { DROP_OFF_VERB, SpiritLink, formatWorld } from './game/spiritControl';
import { SpiritBody, type SpiritLook } from './world/spiritBody';
import { HumanHost } from './game/human/humanHost';
import { HUMAN } from './data/humanTypes';
import { SpiritMenu } from './ui/spiritMenu';
import { SpiritCard } from './ui/spiritCard';
import { HumanCard } from './ui/humanCard';
import { RoleState, type Role, type RoleSave } from './game/role';
import { PLAYER, type Gender } from './data/playerTypes';
import { PlayerLink } from './game/player/playerLink';
import { PlayerItems } from './game/player/playerItems';
import { PlayerVision } from './game/player/playerVision';
import { ITEMS, itemDef } from './data/itemTypes';
import { itemButtons, useItemButton, type ItemPlace } from './game/items/itemActions';
import { HandSlots, HAND_SLOT } from './ui/handSlots';
import { InventoryPanel } from './ui/inventoryPanel';
import { ItemMenu } from './ui/itemMenu';
import { ItemDrag, type SlotKey } from './ui/itemDrag';
import { VisionMenu } from './ui/visionMenu';
import { WorldItemView } from './world/worldItemView';
import { WORLD_MAP } from './data/worldMapTypes';
import { SceneManager, cityLink, type SceneStep } from './game/sceneManager';
import { WorldMapScene } from './world/worldMapScene';
import { CITY } from './data/cityTypes';
import { buildCityLayout, cityCollide } from './world/city/cityLayout';
import { CityScene } from './world/city/cityScene';
import { RoomScene } from './world/city/interiors/roomScene';
import type { MainBuildingId } from './data/cityTypes';
import { RoadGate } from './world/roadGate';
import { HumanCharacter, type HumanApi } from './game/human/humanState';
import { HumanBody } from './world/humanBody';
import { HumanGifts } from './game/human/humanGifts';
import { SpiritCare } from './game/spiritCare';
import { MonsterScreen } from './ui/monsterScreen';
import { roster, type RosterHost } from './game/monsterRoster';
import { CreaturePortraits } from './world/creaturePortraits';
import { SpiritAutoMove, type AutoJob } from './game/spiritAutoMove';
import { collectInto, collectOptions, type SpiritCarry } from './game/spiritCarry';
import { spiritTapOptions, targetName, type SpiritTapHost, type TapOption } from './game/spiritTapActs';
import { TapActionCard } from './ui/tapActionCard';
import type { FruitTarget } from './game/fruit/fruitActions';

const FEED_ACTION = 'feed_essence'; // Step 5: extra button on creature cards
const DRINK_ACTION = 'drink_order'; // Step 5b: friendly creature: Drink / Stop drinking
const AUTO_DRINK_ACTION = 'drink_auto'; // Step 5b: friendly creature: drinks on its own On / Off
const COMMAND_ACTION = 'beast_command'; // Step 6a: friendly creature: open the command sheet
const ABILITY_PREFIX = 'ability_'; // Step 6c: a friend's ability buttons on its card
const SKILL_TREE_ACTION = 'skill_tree'; // friend skill tree: opens the friend's own menu
const REVIVE_ACTION = 'revive_friend'; // mortal friends: a fallen friend's body
const SPIRIT_SEND_ACTION = 'spirit_send'; // Spirit Servant: send her to take this creature
const SPIRIT_RELEASE_ACTION = 'spirit_release'; // Spirit Servant: leave the body she is in
const SPIRIT_CONTROL_ACTION = 'spirit_control'; // Spirit Servant: take control of her (in this body)
const SPIRIT_STRIKE = { nextStrike: 0 }; // her body's Attack button cooldown (one body at a time)

/** An object's focus point as a Point3 (visual effects). */
function at(it: Interactable): Point3 {
  const [x, y, z] = it.focusPoint();
  return { x, y, z };
}
const LINK_ACTIONS: Record<string, LinkKind> = { beast_possess: 'possess', beast_sight: 'sight' }; // Step 6b
const NET_BUTTON_H = 76; // UI units: #net-open height (style.css)

export function resolveSettings(data: DataStore): SettingsSave {
  const s = loadSettings();
  const cam = data.tuning.Camera;
  const quality: QualityLevel = s.quality && s.quality in QUALITY_PRESETS ? s.quality : DEFAULT_QUALITY;
  const sens = typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : cam.DefaultSensitivity;
  const invertY = s.lookVersion === DragLook.settingsVersion ? !!s.invertY : false; // an older rule's toggle is reset
  const graphics = resolveGraphics(s.graphics, { quality, postFx: s.postFx, grassDensity: s.grassDensity });
  return {
    quality: graphics.base,
    invertY,
    postFx: graphics.postFx,
    grassDensity: graphics.grass,
    graphics,
    sensitivity: Math.min(Math.max(sens, cam.MinSensitivity), cam.MaxSensitivity),
    lookVersion: DragLook.settingsVersion,
  };
}

export class TreeGame {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly clock: GameClock;
  readonly forest: Forest;
  readonly rig: CameraRig;
  readonly interaction: InteractionController;
  readonly resources = new TreeResources();
  readonly progress = new TreeProgress();
  readonly evolution = new Evolution();
  readonly upgrades: TreeUpgrades;
  /** Step 3: Tier rank, lifespan and active skills. */
  readonly rank = new TreeRank(RANK);
  /** Advanced Tree Evolution: rare materials, play counters and the species built on them. */
  readonly materials = new EvolutionMaterials(SPECIES.Drops, RANK);
  readonly record = new PlayRecord(RANK);
  readonly species = new TreeSpecies(SPECIES, this.evolution, this.materials, this.record);
  /** Paths already announced as revealed (so each is announced once). */
  private revealedPaths = new Set<string>();
  /** Mutations (Advanced Tree Evolution part 3). */
  readonly mutations = new TreeMutations(MUTATIONS, this.evolution, this.materials, this.record, this.species, () => this.rank.tier);
  readonly skills = new ActiveSkills(RANK, this.rank);
  /** Species skills (Advanced Tree Evolution part 2); built once the forest and limbs exist. */
  speciesSkills!: SpeciesSkills;
  /** Which skills have shown up (hidden ones are invisible until revealed). */
  readonly reveal = new SkillReveal(RANK, () => this.rank.tier, (id) => this.rank.has(id));
  private restoring = false;
  private withered = false;
  /** Step 4: quests and rebirth. */
  readonly rebirths = new Rebirths(RANK);
  readonly quests: QuestLog;
  private questPopup: QuestPopup;
  private areaBanner!: AreaBanner;
  /** Fight slow-mo (game/bulletTime.ts) and its readout. */
  private bullet!: BulletTime;
  private bulletBadge!: BulletTimeBadge;
  private playerHealthSeen = -1;
  private playerBodySeen: unknown = null;
  private areaWatch = new AreaBannerWatch(WORLD.Banner);
  /** Open world step C part 4: the areas' animals, bosses and followers. */
  private areaBosses!: AreaBosses;
  private bossRule!: BossRule;
  private crewAi!: BossCrewAi;
  private bossMenu!: BossMenu;
  private giftCard!: GiftCard;
  private bossRaids!: BossRaids;
  private bossMenuTimer = 0;
  private rebirthDialog: RebirthDialog;
  private grown = { root: 0, branch: 0 };
  private grownPending = { root: 0, branch: 0 };
  private dead = false;
  /** Step 5: Life Essence, creature bonds and spirit fruit. */
  readonly essence = new LifeEssence(ESSENCE);
  readonly bonds = new CreatureBonds(ESSENCE);
  private essencePanel!: EssencePanel;
  /** Spirit Servant (bought in Tree Status › Skills). */
  private spirit!: SpiritServant;
  private spiritBrain!: SpiritBrain;
  private spiritLink!: SpiritLink;
  private spiritEyes!: SpiritEyes;
  private spiritEyesLabels!: SpiritEyesLabels;
  private treeWaypoint!: TreeWaypoint;
  private eyesMarks: EyesMark[] = [];
  private eyesScanIn = 0;
  /** Mana Sense (game/manaSense.ts): the tree's reading of monsters it looks at or feels through its limbs. */
  private manaSense = new ManaSense(MANA_SENSE);
  private manaSenseLabels!: ManaSenseLabels;
  private senseMarks: SenseMark[] = [];
  private senseScanIn = 0;
  private spiritBody!: SpiritBody;
  human!: HumanHost;
  private spiritCard!: SpiritCard;
  private humanCard!: HumanCard;
  private humanGifts!: HumanGifts;
  private humanSlow = -1;
  /** Who the player is: the tree or their own human (main menu / Settings; GameSave.role). */
  readonly role = new RoleState();
  private player!: HumanCharacter;
  private playerBody!: HumanBody;
  /** Phase C: forest or world map for the player's human (game/sceneManager.ts). */
  private scenes!: SceneManager;
  private worldMap!: WorldMapScene;
  /** Phase D: New Hope City, its own scene (world/city/). */
  private cityScene!: CityScene;
  /** Phase D step 2: main building rooms, each its own scene, built the first time you go in. */
  private rooms = new Map<MainBuildingId, RoomScene>();
  private roadGate!: RoadGate;
  private playerLink!: PlayerLink;
  private playerEye: () => boolean = () => false;
  // Phase B: the player human's items (hand slots, bag, worn glasses, dropped items) and HUD Vision.
  private playerItems!: PlayerItems;
  private playerVision!: PlayerVision;
  private handSlots!: HandSlots;
  private bagPanel!: InventoryPanel;
  private itemMenu!: ItemMenu;
  private itemMenuPlace: ItemPlace | null = null;
  private visionMenu!: VisionMenu;
  private worldItemView!: WorldItemView;
  private visionPoint = new THREE.Vector3();
  private spiritMenu!: SpiritMenu;
  private spiritMenuSlow = -1;
  spiritCare!: SpiritCare;
  private spiritSlow = -1;
  private monsterScreen!: MonsterScreen;
  private monsterSlow = -1;
  private monsterRefresh = 0;
  private portraits: CreaturePortraits | null = null;
  private rosterHost!: RosterHost;
  /** Tap-to-act while steering her: the trip, what she carries, the card and what it is for. */
  private spiritAuto!: SpiritAutoMove;
  private spiritCarry!: SpiritCarry;
  private spiritTapCard!: TapActionCard;
  private spiritTapHost!: SpiritTapHost;
  private spiritTapTarget: { it: Interactable } | { fruit: FruitTarget } | null = null;
  private spiritReady = false; // after the save is loaded: buying the power summons her
  private essenceSlow = -1;
  /** Step 5b: essence ponds and the creatures drinking from them. */
  ponds!: EssencePonds;
  drinking!: PondDrinking;
  private pondGlow!: PondGlow;
  private fruit!: FruitController;
  /** Verdant Aura (upgrade): slows wild creatures, heals friends, +Mana / Energy regen. */
  private aura!: SpiritField;
  private auraRing!: SpiritFieldRing;
  /** Seed Nurture (upgrade): seed stock, helper trees. */
  private seeds!: SeedNurture;
  private helperView!: HelperTreesView;
  /** Step 6: beast powers and orders for friendly creatures. */
  readonly beast = new BeastPowers(BEAST);
  orders!: MonsterOrders;
  playerFocus!: PlayerFocus;
  /** Mortal friends: fights between creatures, fallen friends and reviving them. */
  combat!: CreatureCombat;
  fallen!: FallenFriends;
  /** Step 6c: creature Stamina / Mana and abilities. */
  energy!: CreatureEnergy;
  skillTree!: CreatureSkillTree;
  private skillMenu!: CreatureSkillMenu;
  private skillSlow = -1;
  abilities!: CreatureAbilities;
  abilityFx!: AbilityFx;
  particles!: Particles;
  fx!: FxDirector;
  treeFx!: TreeFx;
  momentFx!: MomentFx;
  /** Energy rising through the tree when it transforms or evolves (visual queue item 11). */
  evoGlow = new EvolutionGlow();
  pillars!: LightPillars;
  private numbers!: FloatingNumbers;
  private commands!: CommandController;
  private commandMenu!: CommandMenu;
  private commandSlow = -1;
  /** Step 6b: Possession / Shared Sight. */
  possession!: PossessionMode;
  private skillBar!: SkillBar;
  private skillBarX = 0;
  private skillBarBottom = 0;
  private readonly statusPanel: StatusPanel;
  private statusSlow = -1;
  readonly dayClock: DayNightClock;
  private readonly lighting: DayNightLighting;
  private readonly twilight: TwilightLook;
  private readonly clockPanel: ClockPanel;
  readonly gfx: GameRenderer;
  private readonly hud: HudRoot;
  private readonly resourcePanel: ResourcePanel;
  /** Her panel in place of the resource panel while the player steers the Spirit Servant. */
  private readonly spiritHud: SpiritHud;
  private readonly panel: InteractionPanel;
  private readonly settingsPanel: SettingsPanel;
  private readonly toast: Toast;
  private readonly wisps: WispSystem;
  private readonly touch: TouchInput;
  /** Step 2: roots, branches and the world under the clearing. */
  readonly limbs: LimbControl;
  /** Advanced Tree Evolution part 4: the tree's physical form and its transformation cinematic. */
  private formView: TreeFormView;
  private cinematicBar: CinematicBar;
  private evoScreen!: EvolutionScreen;
  private evoSlow = -1;
  private settings: SettingsSave;
  private atmosphere!: Atmosphere;
  private areaFog!: AreaFog;
  private areaSky!: AreaSky;
  private areaGrade!: AreaGrade;
  private areaFall!: AreaFall;
  private settingsSlow = -1;
  private panelAlpha = 0;
  private panelRefresh = 0;
  private saveTimer = 0;
  private saveDisabled = false;
  private lastFrame = 0;
  private leafShadowWait = 0;
  private running = false;

  constructor(private canvas: HTMLCanvasElement, uiParent: HTMLElement, private core: TreeCoreWasm, private data: DataStore) {
    const t = data.tuning;
    this.settings = resolveSettings(data);
    const preset = QUALITY_PRESETS[this.settings.quality];
    this.clock = new GameClock(t.Time.RestoreEaseSeconds);
    paralysis.now = () => this.clock.worldTime;

    installFogCurve(); // before any material compiles
    this.gfx = new GameRenderer(canvas, this.settings.quality, this.settings.graphics!);
    leafPictureBias.value = leafBlurBias(this.settings.graphics!); // Graphics tab "Leaf blur"
    const draw = viewDistanceMetres(preset.drawDistance, this.settings.graphics!); // Graphics tab "View distance"
    this.camera = new THREE.PerspectiveCamera(60, 16 / 9, Render.nearPlane, draw * GraphicsLimits.farPerDraw);
    const atmosphere = (this.atmosphere = createAtmosphere(this.scene, t.Atmosphere, draw));
    atmosphere.setShadows(this.settings.graphics!.shadows, this.settings.graphics!.shadowSize);
    this.dayClock = new DayNightClock(t.DayNight);
    this.lighting = new DayNightLighting(this.scene, atmosphere, t.Atmosphere, t.DayNight);
    this.twilight = new TwilightLook(this.scene, atmosphere);
    this.gfx.onShadowsChanged = (enabled, size) => {
      atmosphere.setShadows(enabled, size);
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
      });
    };

    this.forest = new Forest(core, data, this.clock, { ...preset, drawDistance: draw }, this.settings.quality);
    this.forest.grass.setAmount(this.settings.graphics!.grass); // Graphics tab "Grass density"
    this.forest.cover.setAmount(this.settings.graphics!.flowers); // Graphics tab "Flowers & plants"
    glowMoteAmount.value = this.settings.graphics!.glowMotes; // Graphics tab "Fireflies & glow"
    // Low frame rate: auto quality thins the grass first (this session only; the setting is kept).
    this.gfx.onLowFrameRate = () => (this.forest.grass.thinForSpeed() ? `grass -> ${Math.round(this.forest.grass.effectiveAmount * 100)}%` : null);
    this.scene.add(this.forest.root);
    this.areaFog = new AreaFog(this.scene, atmosphere, this.forest.areas, t.Atmosphere.FogColor);
    this.areaSky = new AreaSky(atmosphere, this.forest.areas);
    this.areaGrade = new AreaGrade(this.gfx.renderer, atmosphere, this.forest.areas, Render.toneMappingExposure);
    this.areaFall = new AreaFall(this.scene, atmosphere, this.forest.areas, () => this.settings.quality);
    this.gfx.setSunSource(() => (atmosphere.skyDome.visible ? { dir: atmosphere.sky.sunDir.value, color: atmosphere.sky.sunColor.value } : null));

    this.resources.configure(t.Resources);
    this.upgrades = new TreeUpgrades(UPGRADES);
    const tr = this.forest.sapling.trunk;
    this.aura = new SpiritField(SPIRIT_FIELD, { level: () => this.upgrades.bonus('SpiritField'), trunk: () => ({ x: tr[0], z: tr[2] }), isFriendly: (it) => this.bonds.isFriendly(it), healBonus: () => this.perk('FriendHeal') });
    // Species-only perks (Advanced Tree Evolution part 2).
    this.materials.beastBonus = () => this.perk('BeastCores');
    this.bonds.extraTrust = () => this.perk('BondTrust');
    this.speciesSkills = new SpeciesSkills(SPECIES, this.species, {
      creatures: () => this.forest.interactables,
      isFriendly: (it) => this.bonds.isFriendly(it),
      limbs: () => this.limbs?.network.limbs ?? [],
      tree: () => this.treeContext(),
    });
    this.upgrades.onChange(() => {
      const extra = this.aura.regenBonus() + (this.seeds?.regenBonus() ?? 0); // Verdant Aura + helper trees
      this.resources.applyBonuses(this.upgrades.bonus('Capacity'), 1 + this.upgrades.bonus('EnergyRegen') + extra, Math.max(0, 1 + this.upgrades.bonus('ManaRegen') + extra));
    });
    // Tier bonuses and withering ride on the upgrade bonuses, so every system that reads them sees them.
    this.upgrades.addSource((e) => this.rank.bonus(e) + this.rebirths.bonus(e) + this.essence.bonus(e) + this.species.bonus(e) + this.mutations.bonus(e) + formBonus(FORM, this.rank.tier, e) + (e === 'EnergyRegen' && this.withered ? RANK.Lifespan.WitherEnergyRegenBonus : 0));
    this.rank.isRevealed = (id) => this.reveal.isRevealed(id);
    this.rank.onChange(() => {
      this.upgrades.notifyChanged();
      if (!this.restoring) this.announceReveals(this.reveal.update());
    });
    this.essence.onChange(() => this.upgrades.notifyChanged());
    this.species.onChange(() => this.upgrades.notifyChanged());
    this.mutations.onChange(() => this.upgrades.notifyChanged());
    this.rank.extraBlock = () => this.species.pending(this.rank.tier);
    this.progress.setUnlocked(t.StartingAbilities);
    const sapling = this.forest.sapling;
    this.resources.onChange((id, _v, delta) => {
      const c = data.resource(id).Color;
      if (delta > 0) sapling.playGainPulse(new THREE.Color(c.R, c.G, c.B));
    });
    const hl = t.Interaction.HighlightColor;
    this.evolution.onGain(() => sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B)));

    this.rig = new CameraRig(this.camera, t.Camera, sapling.group.position.clone(), sapling.crownTop.clone());
    this.rig.setSensitivity(this.settings.sensitivity);
    this.rig.invertY = this.settings.invertY;

    this.wisps = new WispSystem(this.scene, () => sapling.crownWorld());

    // ---- HUD
    this.hud = new HudRoot(uiParent, () => this.toggleView(), () => this.openSettings(), () => this.toggleXray());
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyX' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      this.toggleXray();
    });
    this.resourcePanel = new ResourcePanel(this.hud.element, data, this.resources);
    this.spiritHud = new SpiritHud(this.hud.element);
    this.clockPanel = new ClockPanel(this.hud.element, this.dayClock, this.evolution, () => this.openStatus());
    this.toast = new Toast(this.hud.element);
    this.skillBar = new SkillBar(this.hud.element, (id) => this.useSkill(id));
    this.quests = new QuestLog(QUESTS, {
      reward: (def) => {
        this.evolution.add(def.Reward.Evolution, 'quest');
        for (const r of def.Reward.Resources) this.resources.add(r.Resource, r.Amount);
        const power = def.Reward.Power;
        if (power) {
          const d = this.beast.def(power);
          // Already known: its price in Evolution instead.
          if (this.beast.grant(power)) this.toast.show(`New beast power: ${d.Name} — see a friendly creature's card`, t.Interaction.ToastSeconds * 1.5);
          else this.evolution.add(d.EvolutionCost, 'quest');
        }
      },
      notice: (kind, q) => this.questPopup.push(kind, q),
      hasSkill: () => this.rank.skills.length > 0,
      tier: () => this.rank.tier,
    });
    this.questPopup = new QuestPopup(this.hud.element, data, QUESTS, () => this.openStatus('quests'));
    this.areaBanner = new AreaBanner(this.hud.element, WORLD.Banner);
    this.bulletBadge = new BulletTimeBadge(this.hud.element);
    questBus.on((e) => {
      if (e.type === 'absorb' && e.resource === 'Mana' && this.manaSense.noteMana(e.amount) && !this.restoring) {
        this.toast.show(`Quest complete: ${MANA_SENSE.Quest.Title} — Mana Sense revealed (Skills tab)`, t.Interaction.ToastSeconds * 1.5);
        this.saveNow();
      }
      if (e.type === 'hit') this.announceReveals(this.reveal.note('hit'));
      this.record.note(e);
      const gains = this.materials.note(e);
      if (gains.length && !this.restoring) this.toast.show(gains.map((g) => `+${g.amount} ${SPECIES.Materials.find((m) => m.Id === g.id)!.Name}`).join(' · '), t.Interaction.ToastSeconds);
      this.announcePaths();
      this.announceMutations();
      this.quests.handle(e);
      if (this.statusPanel?.isOpen) this.statusPanel.refresh();
    });
    this.panel = new InteractionPanel(this.hud.element, data, (id) => this.extraAction(id) || this.interaction.execute(id), () => this.interaction.deselect());
    this.settingsPanel = new SettingsPanel(this.hud.element, t.Camera, {
      role: () => this.role.toSave(),
      playAs: (role, gender) => {
        const why = this.playAs(role, gender);
        if (why) this.toast.show(why, t.Interaction.ToastSeconds);
      },
      sensitivity: (v) => {
        this.rig.setSensitivity(v);
        this.settings.sensitivity = this.rig.sensitivity;
      },
      invertY: (v) => {
        this.rig.invertY = v;
        this.settings.invertY = v;
      },
      graphics: (g) => {
        this.settings.graphics = g;
        this.settings.postFx = g.postFx;
        this.settings.grassDensity = g.grass;
        if (g.base !== this.settings.quality) {
          this.settings.quality = g.base;
          writeSettings(this.settings);
          this.saveNow();
          location.reload(); // antialiasing, draw distance and scenery amounts are fixed when the world is built
          return;
        }
        this.gfx.apply(g);
        this.forest.grass.setAmount(g.grass);
        this.forest.cover.setAmount(g.flowers);
        glowMoteAmount.value = g.glowMotes;
        this.particles.amount = g.effects;
        const draw = viewDistanceMetres(QUALITY_PRESETS[g.base].drawDistance, g); // Graphics tab "View distance", live
        this.camera.far = draw * GraphicsLimits.farPerDraw;
        this.camera.updateProjectionMatrix();
        this.atmosphere.setDrawDistance(draw);
        this.forest.terrain.setView(draw);
        this.limbs.visuals.atmosphere.setSurfaceFogFar(draw);
        leafPictureBias.value = leafBlurBias(g);
        this.leafShadowWait = 0; // re-sync at once
        writeSettings(this.settings);
      },
      resetSave: () => {
        this.saveDisabled = true;
        clearGame();
        location.reload();
      },
      closed: () => this.closeSettings(),
    }, (body) => new DevPanel(body, devSections(this.devHost()), (m) => this.toast.show(m, t.Interaction.ToastSeconds)));

    this.interaction = new InteractionController(data, this.clock, this.rig, () => this.treeContext(), {
      selectionChanged: (target) => {
        if (target) this.limbs?.deselect();
        this.panel.element.classList.toggle('open', !!target);
        this.panelAlpha = 0;
        this.panelRefresh = 0;
        if (target) this.refreshPanel();
      },
      refresh: () => this.refreshPanel(),
      message: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      launchWisp: (from, amount, delay) => {
        const c = data.resource(amount.Resource).Color;
        this.wisps.launch(from, new THREE.Color(c.R, c.G, c.B), t.Interaction.WispFlightSeconds, delay);
      },
      acted: (id, at) => this.momentFx?.card(id, { x: at[0], y: at[1], z: at[2] }),
    });

    const statusSource = {
      tree: () => this.treeContext(),
      rank: this.rank,
      rebirths: this.rebirths,
      quests: this.quests,
      life: () => this.life(),
      limbCounts: () => ({ roots: this.limbs?.network.ofKind('root').length ?? 0, branches: this.limbs?.network.ofKind('branch').length ?? 0 }),
      beast: this.beast,
      species: this.species,
      materials: this.materials,
      record: this.record,
      mutations: this.mutations,
      form: () => this.currentForm(),
      manaSense: this.manaSense,
    };
    this.statusPanel = new StatusPanel(this.hud.element, data, this.dayClock, statusSource, {
      buy: (id) => {
        const def = this.upgrades.defs.find((u) => u.Id === id);
        if (!def) return;
        const cost = this.upgrades.nextCost(id);
        if (this.upgrades.buy(id, this.evolution)) {
          this.toast.show(`${def.DisplayName} Lv ${this.upgrades.level(id)} · Evolution -${formatPoints(cost)}`, t.Interaction.ToastSeconds);
          sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
          questBus.emit({ type: 'upgrade' });
          this.saveNow();
        } else if (this.upgrades.isMaxed(id)) this.toast.show(`${def.DisplayName} is at max level`, t.Interaction.ToastSeconds);
        else this.toast.show(`Needs ${formatPoints(cost)} Evolution (you have ${formatPoints(this.evolution.points)})`, t.Interaction.ToastSeconds);
        this.statusPanel.refresh();
      },
      learnSense: () => {
        const r = this.manaSense.learn(this.evolution.points, (n) => this.evolution.spend(n));
        if (r === 'ok') {
          this.toast.show(`Learned Mana Sense · Evolution -${formatPoints(MANA_SENSE.EvolutionCost)} · toggle it from its button`, t.Interaction.ToastSeconds);
          sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
          this.saveNow();
        } else if (r === 'points') this.toast.show(`Needs ${formatPoints(MANA_SENSE.EvolutionCost)} Evolution (you have ${formatPoints(this.evolution.points)})`, t.Interaction.ToastSeconds);
        this.statusPanel.refresh();
      },
      upgradeSense: () => {
        const cost = this.manaSense.upgradeCost();
        if (this.manaSense.upgrade((n) => this.evolution.spend(n))) {
          this.toast.show(`Mana Sense Lv ${this.manaSense.level} · sees ${this.manaSense.range().toFixed(0)} m · Evolution -${formatPoints(cost)}`, t.Interaction.ToastSeconds);
          this.saveNow();
        } else this.toast.show(`Needs ${formatPoints(cost)} Evolution (you have ${formatPoints(this.evolution.points)})`, t.Interaction.ToastSeconds);
        this.statusPanel.refresh();
      },
      breakthrough: () => {
        const cost = this.rank.nextCost;
        const r = this.rank.breakthrough(this.evolution);
        if (r === 'ok') {
          const d = this.rank.def;
          this.toast.show(`Breakthrough! Tier ${this.rank.tier} · ${d.Name} · lifespan ${d.LifespanYears} yrs · Evolution -${formatPoints(cost)}`, t.Interaction.ToastSeconds * 1.5);
          sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
          if (this.species.pending(this.rank.tier)) this.switchToEvolution();
          else if (this.rank.choosing) this.statusPanel.show('skills');
          questBus.emit({ type: 'tier', tier: this.rank.tier });
          this.updateForm();
          this.saveNow();
        } else if (r === 'max') this.toast.show('You are at the highest tier', t.Interaction.ToastSeconds);
        else if (r === 'choosing') this.toast.show('Choose your new skill first', t.Interaction.ToastSeconds);
        else if (r === 'species') {
          this.toast.show('Choose your species in the Evolution screen first', t.Interaction.ToastSeconds);
          this.switchToEvolution();
        }
        else this.toast.show(`Needs ${formatPoints(cost)} Evolution (you have ${formatPoints(this.evolution.points)})`, t.Interaction.ToastSeconds);
        this.statusPanel.refresh();
      },
      choose: (id) => {
        if (this.rank.choose(id)) {
          this.toast.show(`Learned ${this.skills.def(id).Name} — use it from the bottom-left buttons`, t.Interaction.ToastSeconds);
          this.saveNow();
        }
        this.statusPanel.refresh();
      },
      learnPower: (id) => this.learnPower(id),
      learnSkill: (id) => this.learnSkill(id),
      pickPower: (id) => {
        if (!this.rank.choosing || this.beast.unlearned()[0] !== id) return;
        if (this.beast.grant(id) && this.rank.closeChoice()) {
          this.toast.show(`Learned ${this.beast.def(id).Name} — use it from a friendly creature's card`, t.Interaction.ToastSeconds);
          this.saveNow();
        }
        this.statusPanel.refresh();
      },
      rebirth: () => {
        if (!this.rebirths.canChoose(this.rank.tier)) {
          this.toast.show(`Rebirth unlocks at Tier ${RANK.Rebirth.MinTier}`, t.Interaction.ToastSeconds);
          return;
        }
        this.statusPanel.close();
        this.openRebirth(false);
      },
      accept: (id) => {
        if (this.quests.accept(id)) {
          const q = this.quests.dailyViews().find((v) => v.def.Id === id);
          if (q) this.toast.show(`Accepted: ${q.def.Title}`, t.Interaction.ToastSeconds);
          this.saveNow();
        }
        this.statusPanel.refresh();
      },
      openEvolution: () => this.switchToEvolution(),
      closed: () => this.closeStatus(),
    });
    this.evoScreen = new EvolutionScreen(
      this.hud.element,
      { species: this.species, materials: this.materials, record: this.record, mutations: this.mutations, tier: () => this.rank.tier, points: () => this.evolution.points },
      {
        choose: (id) => {
          if (this.chooseSpecies(id)) this.evoScreen.close(); // the transformation plays on the world tree
        },
        take: (id) => this.takeMutation(id),
        formFor: (r) => this.previewForm(r),
        nameOf: (r) => ('species' in r ? `${SPECIES.Species.find((x) => x.Id === r.species)?.Name ?? r.species} (species)` : `${this.mutations.def(r.mutation)?.Name ?? r.mutation} (mutation)`),
        storage: (f) => formBonus(FORM, f.tier, 'Capacity'),
        makePreview: (host) => new TreePreview(host, this.core, t.World, FORM.Preview, FORM.Transition),
        closed: () => this.closeEvolution(),
      },
    );
    this.rebirthDialog = new RebirthDialog(this.hud.element, {
      confirm: (choice) => this.rebirth(choice),
      cancel: () => this.closeStatus(),
    });

    this.limbs = new LimbControl({
      data,
      scene: this.scene,
      sceneAtmosphere: atmosphere,
      camera: this.camera,
      clock: this.clock,
      rig: this.rig,
      forest: this.forest,
      hud: this.hud,
      tree: () => this.treeContext(),
      toast: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      wisp: (from, gained) => {
        const c = data.resource(gained.Resource).Color;
        this.wisps.launch(from, new THREE.Color(c.R, c.G, c.B), t.Interaction.WispFlightSeconds, 0);
      },
      deselectObject: () => this.interaction.deselect(),
      modeChanged: (controlling) => {
        this.touch.reset();
        this.interaction.deselect();
        this.hud.topButtons.style.display = controlling ? 'none' : 'flex'; // the row is a flex box (hud.ts)
      },
      save: () => this.saveNow(),
      skillPlans: (limb, target) => controlSkillPlans(this.rank, this.skills, this.treeContext(), limb, target),
      runSkill: (id, target, origin) => this.fireSkill(id as SkillId, target.kind === 'surface' ? target.it : null, origin),
      actionFx: (id, at) => this.treeFx?.action(id, at),
      openMenu: (label) => this.openLimbMenu(label),
      closeMenu: () => this.closeLimbMenu(),
      treeLevel: () => treePowerLevel(AREA_LIFE.Tame, this.rank.tier),
    });
    this.statusPanel.attachLimbPage(this.limbs.cardElement);

    const trunk = this.forest.sapling.trunk;
    this.forest.creatureWorld.calm = () => this.skills.calm();
    this.forest.creatureWorld.held = (x) => this.areaBosses?.beaten(x) ?? false; // created later (open world part 4c)
    this.forest.creatureWorld.speedFactor = (x, z, it) => this.skills.speedFactor(x, z) * this.aura.speedFactor(x, z, it) * (it && this.abilities ? this.abilities.speed(it) : 1) * (it && this.spirit ? this.spirit.speedFactor(it) : 1);
    this.forest.creatureWorld.aura = (it, x, z, dt) => this.aura.tend(it, x, z, dt);

    // ---- Step 5: Life Essence
    this.fallen = new FallenFriends(BEAST.Fallen, {
      byIndex: (i) => this.forest.interactables.find((x) => x.index === i),
      now: () => this.clock.worldTime,
      daySeconds: () => t.DayNight.DaySeconds + t.DayNight.NightSeconds,
      essence: this.essence,
      inReach: (x) => this.inRootReach(x),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
    });
    for (const it of this.forest.interactables) {
      if (!it.levelDef()) continue;
      this.bonds.attach(it);
      this.fallen.attach(it);
      // Step 6b: a possessed creature can be hurt, but a hit stops at the snap-back health.
      const friendGuard = it.guard;
      it.guard = () => !!friendGuard?.() && !this.possession?.link.isHost(it);
      it.floor = () => this.possession?.link.floor(it) ?? 0;
      const prevDied = it.events.died;
      it.events.died = () => {
        // Still in creature form here: a friend killed by a creature leaves a body to revive.
        if (this.bonds.isBonded(it)) this.fallen.died(it, it.getLevel());
        this.combat.forget(it);
        prevDied?.();
      };
      const prev = it.events.respawned;
      it.events.respawned = () => {
        this.bonds.forget(it); // a creature that died comes back as a new one
        this.drinking.forget(it);
        this.orders.forget(it);
        this.combat.forget(it);
        this.fallen.forget(it);
        this.energy.forget(it);
        this.abilities.forget(it);
        this.skillTree.forget(it);
        prev?.();
      };
    }
    this.limbs.attachSpirit(ESSENCE, { essence: this.essence, bonds: this.bonds, eaten: () => this.saveNow() });
    // ---- Step 5b: essence ponds (one per water disc; names and water height from the pond objects)
    const discs = this.forest.creatureWorld.ponds;
    this.ponds = new EssencePonds(ESSENCE, discs);
    const waterProps = this.forest.props.map((p, i) => ({ p, it: this.forest.interactables[i] })).filter((x) => x.it.id.startsWith('water_'));
    const pondInfo = discs.map((d) => {
      let best = waterProps[0];
      let bestD = Infinity;
      for (const w of waterProps) {
        const dd = Math.hypot(w.p.root.position.x - d.x, w.p.root.position.z - d.z);
        if (dd < bestD) {
          bestD = dd;
          best = w;
        }
      }
      return { name: best?.it.definition?.DisplayName ?? 'pond', y: best ? best.p.root.position.y : this.forest.ground(d.x, d.z) };
    });
    this.drinking = new PondDrinking(ESSENCE, this.ponds, this.bonds, () => this.clock.worldTime);
    this.drinking.onLevel = (it, lv) => {
      if (this.bonds.isFriendly(it)) this.toast.show(`Your ${it.definition?.DisplayName ?? 'creature'} grows stronger · Lv ${lv}`, t.Interaction.ToastSeconds);
    };
    this.forest.creatureWorld.drink = this.drinking;
    // ---- Step 6a: orders for friendly creatures
    const cw = this.forest.creatureWorld;
    // Connected underground phase 3: creatures walk (and fly) down the openings and dug spaces they fit.
    cw.under = { t: GROWTH.CreatureUnder, walk: this.limbs.walk, mouths: () => this.limbs.caves.mouths() };
    this.limbs.visuals.atmosphere.hideSurface = (hidden) => this.forest.hideSurface(hidden);
    const all = this.forest.interactables;
    this.orders = new MonsterOrders(BEAST, {
      byIndex: (i) => all.find((x) => x.index === i),
      creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
      isFriendly: (x) => this.bonds.isFriendly(x),
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      clearingRadius: cw.clearingRadius,
      ponds: cw.ponds,
      tree: () => this.treeContext(),
      grantXp: (x, xp) => this.drinking.grantXp(x, xp),
      now: () => this.clock.worldTime,
      rand: Math.random,
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
      attackScale: (x) => this.fallen.attackScale(x) * this.skillTree.scale(x, 'attack') * (this.spirit?.hostScale(x)?.attack ?? 1),
      provoked: (victim, attacker) => this.combat.provoked(victim, attacker),
      spirit: () => this.spiritAt(),
      leader: () => this.leaderAt(),
      playerFoe: () => this.playerFocus.foe(),
    });
    cw.orders = this.orders;
    this.playerFocus = new PlayerFocus(BEAST.Orders.AssistMemorySeconds, () => this.clock.worldTime, (x) => this.bonds.isFriendly(x));
    // Fight slow-mo: any hit by whatever you control starts / extends it (the tree's own hits come via questBus 'hit').
    this.bullet = new BulletTime(TIME.Fight, this.clock.timeScale);
    this.playerFocus.onMark = (x) => this.bullet.blow(x.index);
    questBus.on((e) => {
      if (e.type === 'hit') this.bullet.blow(e.target ?? -1);
    });
    this.forest.dtScale = (x) => this.bullet.creatureFactor(x.index, x.stats()?.speed ?? 1, this.clock.timeScale.getCurrent());
    questBus.on((e) => {
      if (e.type !== 'hit' || e.target === undefined) return;
      const hit = all.find((x) => x.index === e.target);
      if (hit) this.playerFocus.mark(hit);
    });
    this.combat = new CreatureCombat(BEAST, {
      creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
      byIndex: (i) => all.find((x) => x.index === i),
      isFriendly: (x) => this.bonds.isFriendly(x),
      peaceful: (x) => (this.areaBosses?.peaceful(x) ?? false) || (this.bossRaids?.giftBearer(x) ?? false), // created later (open world part 4)
      raider: (x) => (this.bossRaids?.raider(x) ? { aggro: AREA_LIFE.Raid.AggroRadius } : null),
      order: (x) => this.orders.get(x),
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      now: () => this.clock.worldTime,
      friendStrike: (x, tg, cd) => {
        const killed = this.orders.strike(x, tg, cd);
        if (killed) this.saveNow();
        return killed;
      },
      damage: (x, tg) => this.orders.damageAgainst(x, tg),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
    });
    cw.combat = this.combat;
    this.rank.extraChoices = () => (this.beast.unlearned().length > 0 ? 1 : 0);
    this.commandMenu = new CommandMenu(this.hud.element, {
      pick: (id) => this.commands.pick(id),
      cancelTarget: () => this.commands.cancel(),
      closed: () => this.commands.closed(),
    });
    this.commands = new CommandController(BEAST, this.commandMenu, {
      orders: this.orders,
      stopDrinking: (x) => this.drinking.setCommand(x, false),
      toast: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      save: () => this.saveNow(),
      deselect: () => this.interaction.deselect(),
      slow: (on) => {
        if (on && this.commandSlow < 0) this.commandSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
        else if (!on && this.commandSlow >= 0) {
          this.clock.timeScale.release(this.commandSlow);
          this.commandSlow = -1;
        }
      },
    });
    this.pondGlow = new PondGlow(discs.map((d, i) => ({ ...d, y: pondInfo[i].y })));
    this.scene.add(this.pondGlow.group);
    this.auraRing = new SpiritFieldRing(() => ({ x: trunk[0], z: trunk[2] }), (x, z) => this.forest.ground(x, z));
    this.scene.add(this.auraRing.group);
    this.limbs.attachLinkedSources(this.ponds, this.essence);
    this.limbs.attachPondDrip(ESSENCE, { essence: this.essence, ponds: this.ponds, pondName: (p) => pondInfo[p.index]?.name ?? 'pond', dripped: () => this.saveNow() });
    // ---- Fruit: the fruit card, the stock, fruit on the ground, creatures eating it, Spirit Blooms
    this.fruit = new FruitController({
      hud: this.hud.element,
      scene: this.scene,
      camera: this.camera,
      essence: this.essence,
      resources: this.resources,
      bonds: this.bonds,
      limbs: () => this.limbs.network.limbs,
      ground: (x, z) => this.forest.ground(x, z),
      daySeconds: () => t.DayNight.DaySeconds + t.DayNight.NightSeconds,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      rootReach: () => rootReachM(this.data, this.treeContext()),
      wisp: (from, gained) => {
        const c = data.resource(gained.Resource).Color;
        this.wisps.launch([from.x, from.y, from.z], new THREE.Color(c.R, c.G, c.B), t.Interaction.WispFlightSeconds, 0);
      },
      toast: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      befriended: (x) => this.onBefriended(x),
      save: () => this.saveNow(),
    });
    cw.food = this.fruit.feeding;
    this.limbs.attachFruit(this.fruit.actions);
    // ---- Seed Nurture: kept buried seeds, Plant Seed from a branch, helper trees
    this.seeds = new SeedNurture(SEED_NURTURE, {
      level: () => this.upgrades.bonus('SeedNurture'),
      ground: (x, z) => this.forest.ground(x, z),
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      daySeconds: () => t.DayNight.DaySeconds + t.DayNight.NightSeconds,
      message: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      grown: () => {
        this.upgrades.notifyChanged();
        this.saveNow();
      },
    });
    this.limbs.attachSeeds(this.seeds);
    // ---- Step 6b: Possession / Shared Sight
    const bodies = new Map<Interactable, Creature>();
    this.forest.props.forEach((p, i) => {
      if (p instanceof Creature) bodies.set(this.forest.interactables[i], p);
    });
    const bodyOf = (x: Interactable) => bodies.get(x) ?? null;
    const nearest = <T>(list: Iterable<T>, x: number, z: number, reach: number, pos: (v: T) => { x: number; z: number } | null): T | null => {
      let best: T | null = null;
      let bestD = reach;
      for (const v of list) {
        const p = pos(v);
        const d = p ? Math.hypot(p.x - x, p.z - z) : Infinity;
        if (d <= bestD) {
          bestD = d;
          best = v;
        }
      }
      return best;
    };
    this.possession = new PossessionMode({
      camera: this.camera,
      hud: this.hud,
      tuning: BEAST.Possession,
      joystick: { radius: GROWTH.Input.JoystickRadius, deadzone: GROWTH.Input.JoystickDeadzone },
      look: () => ({ degreesPerScreenHeight: t.Camera.DegreesPerScreenHeight, sensitivity: this.rig.sensitivity, invertY: this.rig.invertY }),
      ground: (x, z) => (this.viewingMap ? this.worldMap.ground() : this.viewingCity ? this.cityScene.ground(x, z) : this.viewingRoom ? this.roomScene()!.ground() : this.forest.ground(x, z)),
      body: bodyOf,
      host: {
        mana: () => this.resources.get('Mana'),
        spendMana: (n) => this.resources.spend([{ Resource: 'Mana', Amount: n }]),
        hasPower: (id) => this.beast.has(id),
        isFriendly: (x) => this.bonds.isFriendly(x) && !this.spirit?.holds(x),
        trunk: () => ({ x: trunk[0], z: trunk[2] }),
        where: (x) => bodyOf(x)?.root.position ?? null,
        foodNear: (x, px, pz, reach) => {
          const src = this.fruit.feeding.nearestFor(x, px, pz, reach);
          if (!src) return null;
          const label = src.kind === 'ground' ? (src.fruit.spirit ? 'Spirit fruit on the ground' : 'Fruit on the ground') : `Fruit on ${src.limb.name}`;
          return { label, eat: () => this.fruit.feeding.eat(x, src) };
        },
        pondNear: (x, px, pz, reach) => {
          // Reach is measured from the water's edge.
          const p = nearest(this.ponds.ponds, px, pz, Infinity, (q) => q);
          if (p && Math.hypot(p.x - px, p.z - pz) - p.radius <= reach)
            return { label: pondInfo[p.index]?.name ?? 'pond', essence: p.essence, sip: (dt) => this.drinking.sipFrom(x, p, dt) };
          // Open water (step C): refills Stamina / Mana, no essence or XP.
          const w = this.forest.water.near(px, pz, reach);
          if (!w) return null;
          const dr = WORLD.Water.Drink;
          return { label: w.name, essence: 0, water: true, sip: (dt) => (this.energy.refill(x, dr.StaminaPerSecond * dt, dr.ManaPerSecond * dt), true) };
        },
        preyNear: (x, px, pz, reach) =>
          nearest(bodies.keys(), px, pz, reach, (o) => (o !== x && o.isCreatureForm() && o.isAvailable() && !o.away && !o.untouchable?.() && !this.bonds.isFriendly(o) ? bodyOf(o)!.root.position : null)),
        strike: (x, prey, cd) => {
          this.playerFocus.mark(prey); // the player drives this body
          const killed = this.orders.strike(x, prey, cd);
          if (killed) this.saveNow();
          return killed;
        },
        attackDamage: (x, prey) => this.orders.damageAgainst(x, prey),
        around: (x) =>
          this.forest.props.flatMap((p, i) => {
            const o = this.forest.interactables[i];
            if (o === x || !o.isAvailable() || o.away || !o.definition) return [];
            const name = o.isCreatureForm() ? creatureName(o) + (this.bonds.isFriendly(o) ? ' (friendly)' : '') : o.definition.DisplayName;
            return [{ label: name, x: p.root.position.x, z: p.root.position.z }];
          }),
        now: () => this.clock.worldTime,
        abilityActions: (x) =>
          this.abilities.list(x).map((a) => {
            const why = this.abilities.block(x, a.Id);
            return { id: a.Id, label: a.DisplayName, detail: why || this.abilities.detail(a, x), icon: a.Icon, enabled: !why };
          }),
        useAbility: (x, id) => this.useAbility(x, id as AbilityId),
        energyText: (x) => this.energy.text(x),
      },
      modeChanged: (on) => {
        this.touch.reset();
        this.interaction.deselect();
        this.limbs.deselect();
        this.hud.topButtons.style.display = on ? 'none' : 'flex';
        this.hud.element.classList.toggle('possessing', on);
      },
      toast: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      save: () => this.saveNow(),
    });
    cw.drive = (x) => this.possession.link.drive(x) ?? this.spirit?.drive(x) ?? null;
    // ---- Step 6c: creature Stamina / Mana and abilities
    // Friend skill tree: points per level go into stats and abilities (created first: energy reads its bonus).
    this.skillTree = new CreatureSkillTree(BEAST.SkillTree, { isFriendly: (x) => this.bonds.isBonded(x), abilities: (x) => this.abilities.list(x), rand: Math.random });
    const tree = this.skillTree;
    this.energy = new CreatureEnergy(BEAST.Energy, (x) => this.drinking.isDrinking(x), (x) => ({ stamina: tree.flat(x, 'stamina'), mana: tree.flat(x, 'mana') }));
    this.abilityFx = new AbilityFx((x, z) => this.forest.ground(x, z));
    this.scene.add(this.abilityFx.group);
    // Visual effects: particles, floating numbers, body motions and flashes (world/fx).
    this.particles = new Particles(FX, this.settings.quality);
    this.scene.add(this.particles.group);
    this.particles.amount = this.settings.graphics!.effects; // Graphics tab "Effect particles"
    this.numbers = new FloatingNumbers(this.hud.element, FX.Numbers);
    const base = this.forest.sapling.trunk;
    this.treeFx = new TreeFx(FX, {
      emit: (r, x, y, z, o) => this.particles.emit(r, x, y, z, o),
      zones: () => {
        const out: FxZone[] = [];
        if (this.skills.isActive('morning_mist')) out.push({ id: 'morning_mist', x: base[0], y: this.forest.ground(base[0], base[2]), z: base[2], radius: 0 });
        if (this.skills.isActive('drowse_spores')) {
          const [x, z] = this.skills.sporesCentre();
          out.push({ id: 'drowse_spores', x, y: this.forest.ground(x, z), z, radius: this.skills.def('drowse_spores').Radius });
        }
        return out;
      },
      connected: () => this.limbs.network.limbs.filter((l) => l.connection !== null && !l.withered).map((l) => ({ key: l.id, points: l.points })),
      wrapped: () =>
        this.limbs.network.limbs.flatMap((l) => {
          const c = l.wrapping !== null ? this.limbs.soil.byId(l.wrapping) : undefined;
          return c ? [{ key: l.id, x: c.pos.x, y: c.pos.y, z: c.pos.z }] : [];
        }),
    });
    this.momentFx = new MomentFx(FX, {
      emit: (r, x, y, z) => this.particles.emit(r, x, y, z),
      number: (text, kind, x, y, z) => this.numbers.show(text, kind, x, y, z),
      shielded: () =>
        all.flatMap((x) => {
          if (!x.isCreatureForm() || !x.isAvailable() || x.away || !x.isProtected()) return [];
          const [px, py, pz] = x.focusPoint();
          return [{ key: x.index, x: px, y: py, z: pz }];
        }),
    });
    this.pillars = new LightPillars(FX.Pillar);
    this.scene.add(this.pillars.group);
    const living = () => all.filter((x) => x.isCreatureForm() && x.isAvailable() && !x.away);
    this.abilities = new CreatureAbilities(BEAST.Abilities, this.energy, {
      creatures: living,
      isFriendly: (x) => this.bonds.isFriendly(x),
      where: (x) => bodyOf(x)?.root.position ?? null,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      now: () => this.clock.worldTime,
      isPossessed: (x) => this.possession.link.isHost(x),
      treeMana: () => this.resources.get('Mana'),
      spendTreeMana: (n) => this.resources.spend([{ Resource: 'Mana', Amount: n }]),
      hit: (x, tg, scale) => {
        if (this.bonds.isFriendly(x)) {
          const killed = this.orders.strike(x, tg, { nextStrike: 0 }, scale);
          if (killed) this.saveNow();
          return killed;
        }
        const dmg = this.orders.damageAgainst(x, tg) * scale;
        this.combat.provoked(tg, x);
        return tg.applyDamage(dmg, true).killed;
      },
      shove: (x, dx, dz) => bodyOf(x)?.shove(dx, dz),
      order: (x) => this.orders.get(x),
      fighting: (x) => this.combat.stands(x),
      resting: (x) => this.combat.isResting(x),
      nutrients: (n) => {
        const got = this.resources.add('Nutrients', n);
        if (got > 0) questBus.emit({ type: 'absorb', resource: 'Nutrients', amount: got });
        return got;
      },
      seed: () => this.seeds.keepSeed(),
      fx: (def, user, x, y, z, radius, seconds) => {
        this.abilityFx.play(def, x, y, z, radius, seconds);
        this.fx.ability(def, user, x, y, z, radius);
      },
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
      rand: Math.random,
      stun: (x, s) => paralysis.stun(x, s),
    });
    this.abilities.attachTree(BEAST.SkillTree, tree);
    cw.abilities = this.abilities;
    this.fx = new FxDirector(FX, {
      emit: (r, x, y, z, o) => this.particles.emit(r, x, y, z, o),
      number: (text, kind, x, y, z) => this.numbers.show(text, kind, x, y, z),
      body: bodyOf,
      creatures: living,
      abilities: (x) => this.abilities.list(x),
      isActive: (x, id) => this.abilities.isActiveFor(x, id),
      drowsy: (x) => this.abilities.isDrowsy(x),
      stunned: (x) => paralysis.isStunned(x),
      underground: (x) => this.abilities.hidden(x),
      soaring: (x) => this.abilities.lift(x) > 0,
    });
    for (const it of all) if (it.levelDef()) this.fx.attach(it);
    for (const it of all) if (it.levelDef()) it.events.leveled = (lv) => this.momentFx.levelUp(at(it), lv);
    for (const it of all) {
      if (!it.levelDef()) continue;
      it.untouchable = () => this.abilities.untouchable(it);
      it.statScale = () => {
        const k = { health: tree.scale(it, 'health'), defense: tree.scale(it, 'defense'), speed: tree.scale(it, 'speed') };
        const sp = this.spirit?.hostScale(it); // the body the Spirit Servant is in: + part of her stats
        return sp ? { health: k.health * sp.health, defense: k.defense * sp.defense, speed: k.speed * sp.speed } : k;
      };
    }
    // ---- Open world step C part 4: the areas' animals, their bosses and the bosses' followers
    this.areaBosses = new AreaBosses(AREA_LIFE, this.forest.population, {
      rand: Math.random,
      dry: (x, z) => !this.forest.water.near(x, z, 1),
      // Real bonds only: the Spirit Servant merely inside a boss does not end its reign (it must become her servant).
      isFriendly: (x) => this.bonds.isBonded(x),
      befriend: (x) => {
        if (this.bonds.befriendNow(x)) this.onBefriended(x);
      },
      here: () => this.forest.areaAt(this.camera.position.x, this.camera.position.z),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
      trust: (x) => this.bonds.get(x).trust,
      forgetTrust: (x) => this.bonds.forget(x),
      ruled: (id) => this.bossRule?.ruled(id) ?? false,
    });
    this.buildBossRule();
    // Raids: every Raid.EveryDays an angry boss's followers attack the base (game/bossRaids.ts)
    this.bossRaids = new BossRaids(AREA_LIFE, this.forest.population, this.areaBosses, {
      rand: Math.random,
      trunk: () => ({ x: this.forest.sapling.trunk[0], z: this.forest.sapling.trunk[2] }),
      ok: (x, z) => !this.forest.water.near(x, z, 1),
      daySeconds: () => t.DayNight.DaySeconds + t.DayNight.NightSeconds,
      isFriendly: (x) => this.bonds.isBonded(x),
      power: () => Math.max(this.spirit.summoned ? this.spirit.level : 0, treePowerLevel(AREA_LIFE.Tame, this.rank.tier)),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 2),
    });
    // A boss takes trust only once spared, and needs more of it (part 4c, user: spare it, then tame it with essence)
    this.bonds.trustNeeded = (x) => ESSENCE.Bond.TrustToBefriend + this.areaBosses.extraTrust(x);
    this.bonds.trustBlock = (x) => this.areaBosses.trustBlock(x);
    for (const s of this.forest.population.slots) {
      const it = s.it!;
      const health = it.healthScale;
      it.healthScale = () => (health?.() ?? 1) * this.areaBosses.healthScale(it);
      const hurt = it.events.hurt; // hurting a spared boss (or its followers) that trusts the tree breaks the trust
      it.events.hurt = (dealt, killed) => {
        this.areaBosses.hurt(it);
        const g = this.bossRaids.giftOf(it);
        if (g) this.bossRaids.attackGift(g); // hurting a gift bearer starts a war with its boss
        hurt?.(dealt, killed);
      };
      const floor = it.floor; // a reigning boss stops at Boss.FloorFraction of its health (the choice menu)
      it.floor = () => Math.max(floor?.() ?? 0, this.areaBosses.floor(it));
      const stat = it.statScale;
      it.statScale = () => {
        const k = stat?.() ?? { health: 1, defense: 1, speed: 1 };
        return { ...k, defense: k.defense * this.areaBosses.defenseScale(it) };
      };
    }
    this.skillMenu = new CreatureSkillMenu(this.hud.element, BEAST.SkillTree, {
      tree,
      abilities: this.abilities,
      energy: this.energy,
      name: (x) => creatureName(x),
      valid: (x) => x.isCreatureForm() && x.isAvailable() && this.bonds.isFriendly(x),
      essence: () => this.essence.amount,
      reset: (x) => this.resetSkills(x),
      changed: () => {
        this.saveNow();
        this.refreshPanel();
      },
      spent: (x) => this.momentFx.moment('skill_spend', at(x)),
      opened: () => {
        this.touch.reset();
        if (this.skillSlow < 0) this.skillSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
      },
      closed: () => {
        if (this.skillSlow >= 0) this.clock.timeScale.release(this.skillSlow);
        this.skillSlow = -1;
      },
    });
    this.helperView = new HelperTreesView(this.seeds, (x, z) => this.forest.ground(x, z));
    this.scene.add(this.helperView.group);
    this.setupSpirit(bodyOf);
    this.panel.extras = {
      actions: (it) => {
        if (this.spirit.holds(it)) return this.spiritCardActions(it);
        if (this.fallen.isFallen(it)) {
          const why = this.fallen.reviveBlock(it);
          return [{ actionId: REVIVE_ACTION, label: 'Revive', description: this.fallen.reviveDetail(it), icon: 'Influence', state: why ? 'unavailable' : 'available', statusText: why }];
        }
        if (!this.bonds.feedable(it)) return [];
        const spiritSend = this.spiritSendAction(it);
        const why = this.bonds.feedBlock(it, this.essence, this.inRootReach(it));
        const out: ActionView[] = [{ actionId: FEED_ACTION, label: 'Feed Essence', description: this.bonds.feedDetail(it), icon: 'Influence', state: why ? 'unavailable' : 'available', statusText: why }];
        out.push(...this.fruit.creatureActions(it, this.inRootReach(it)));
        if (this.bonds.isFriendly(it)) {
          out.push(
            this.beast.has('beast_command')
              ? { actionId: COMMAND_ACTION, label: 'Command', description: 'Stay, go, gather, attack, guard, hunt, adventure', icon: 'Influence', state: 'available', statusText: '' }
              : { actionId: COMMAND_ACTION, label: 'Command', description: '', icon: 'Lock', state: 'locked', statusText: 'Needs the Beast Command power' },
          );
          for (const [actionId, kind] of Object.entries(LINK_ACTIONS)) {
            const label = kind === 'possess' ? 'Possess' : 'Shared Sight';
            const why = this.possession.link.block(kind, it);
            const drain = `Mana −${this.possession.link.drainFor(kind, it).toFixed(2)}/s here, more when farther`;
            if (why.startsWith('Needs the')) out.push({ actionId, label, description: '', icon: 'Lock', state: 'locked', statusText: why });
            else out.push({ actionId, label, description: drain, icon: kind === 'possess' ? 'Animal' : 'View', state: why ? 'unavailable' : 'available', statusText: why });
          }
          const pts = this.skillTree.points(it);
          out.push({ actionId: SKILL_TREE_ACTION, label: pts > 0 ? `Skill Tree · ${pts} pt${pts === 1 ? '' : 's'}` : 'Skill Tree', description: this.skillTree.isAuto(it) ? 'Auto spends its points' : 'Spend its skill points on stats and skills', icon: 'Analyze', state: 'available', statusText: '' });
          out.push(...this.abilityButtons(it));
          const order = this.drinking.order(it);
          const noPond = order !== 'command' && !this.ponds.ponds.some((p) => p.essence > 0);
          out.push(
            order === 'command'
              ? { actionId: DRINK_ACTION, label: 'Stop drinking', description: 'It drinks at the pond until you say stop', icon: 'Close', state: 'available', statusText: '' }
              : { actionId: DRINK_ACTION, label: 'Drink', description: 'Drink at the nearest essence pond and keep drinking', icon: 'Water', state: noPond ? 'unavailable' : 'available', statusText: noPond ? 'No pond holds essence' : '' },
            {
              actionId: AUTO_DRINK_ACTION,
              label: `Self-drink: ${order === 'auto' ? 'On' : 'Off'}`,
              description: order === 'auto' ? 'Tap to stop it visiting the pond' : 'Let it visit the pond by itself',
              icon: 'Water',
              state: 'available',
              statusText: '',
            },
          );
        }
        if (spiritSend) out.push(spiritSend);
        return out;
      },
      hidden: (it) => (this.bonds.isFriendly(it) ? ['attack'] : []),
      tag: (it) => (this.fallen.isFallen(it) ? 'Fallen friend' : this.spirit.holds(it) ? 'Spirit body' : this.bonds.isFriendly(it) ? 'Friendly' : ''),
      note: (it) => {
        if (this.fallen.isFallen(it)) return this.fallen.note(it);
        if (it.id.startsWith('water_')) {
          const o = it.origin();
          const p = this.ponds.nearest(o[0], o[2]);
          return p ? `Essence ${pondEssenceText(p.essence)} · ${p.drinkers} drinking${p.essence > 0 ? '' : ' (drip essence from a branch above it)'}` : '';
        }
        if (!it.isCreatureForm()) return '';
        const lines: string[] = [];
        if (this.spirit.holds(it)) lines.push(this.spiritLink.status().line);
        else if (this.bonds.isFriendly(it)) {
          lines.push(this.combat.describe(it) || this.orders.describe(it) || 'Friendly: it trusts you and will not flee from you');
          const weak = this.fallen.note(it);
          if (weak) lines.push(weak);
        }
        else {
          const trust = this.bonds.get(it).trust;
          if (trust > 0) lines.push(`Trust ${trust} / ${this.bonds.trustNeeded(it)}`);
          const wary = this.bonds.trustBlock(it);
          if (wary) lines.push(wary);
        }
        const xp = `XP ${Math.floor(this.drinking.xpOf(it))} / ${ESSENCE.Pond.XpPerLevel}`;
        lines.push(this.drinking.isDrinking(it) ? `${xp} · drinking essence` : xp);
        const doing = this.abilities.status(it);
        lines.push(this.energy.text(it) + (doing ? ` · ${doing}` : ''));
        return lines.join('\n');
      },
    };
    this.essencePanel = new EssencePanel(
      this.hud.element,
      data,
      { essence: this.essence, brewBlock: () => this.essence.brewBlock(this.resources), healBlock: () => this.essence.healBlock(this.limbs.network.limbs), fruitStock: () => this.fruit.stockText(), seedStock: () => (this.seeds.level > 0 || this.seeds.trees.length ? this.seeds.stockText() : '') },
      {
        brew: () => {
          const r = this.essence.brew(this.resources);
          this.toast.show(r.message, t.Interaction.ToastSeconds);
          if (!r.ok) return;
          const cam = this.camera;
          const p = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(FX.Brew.Ahead).add(cam.position);
          p.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), FX.Brew.Lift);
          this.momentFx.moment('brew', { x: p.x, y: p.y, z: p.z });
          questBus.emit({ type: 'brew' });
          this.saveNow();
        },
        heal: () => {
          const r = this.essence.healTree(this.limbs.network.limbs);
          this.toast.show(r.message, t.Interaction.ToastSeconds);
          if (!r.ok) return;
          sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
          this.saveNow();
        },
        opened: () => {
          this.touch.reset();
          this.interaction.deselect();
          this.essenceSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
        },
        closed: () => {
          if (this.essenceSlow >= 0) this.clock.timeScale.release(this.essenceSlow);
          this.essenceSlow = -1;
        },
      },
    );

    const blocked = () => this.settingsPanel.isOpen || this.statusPanel.isOpen || this.evoScreen.isOpen || this.rebirthDialog.isOpen || this.essencePanel.isOpen || this.spiritCard.isOpen || this.humanCard.isOpen || this.spiritMenu.isOpen || this.limbs.modalOpen || this.commandMenu.isOpen || this.skillMenu.isOpen || !!this.monsterScreen?.isOpen;
    this.touch = new TouchInput(canvas, t.Input, {
      look: (dx, dy, h) => !blocked() && !this.limbs.look(dx, dy, h) && !this.possession.look(dx, dy, h) && this.rig.addLookDrag(dx, dy, h),
      tap: (x, y) => {
        if (blocked()) return;
        if (this.possession.steeringSpirit) this.spiritTapAt(x, y);
        else if (this.possession.steeringHuman) this.humanTapAt(x, y);
        else if (this.possession.active) return;
        else if (!this.limbs.controlling) this.tapAt(x, y);
        else {
          const r = this.canvas.getBoundingClientRect();
          this.limbs.tapControl(x, y, r.width, r.height);
        }
      },
    });

    this.formView = new TreeFormView(FORM, this.forest.sapling, this.limbs.network, this.rig);
    this.cinematicBar = new CinematicBar(this.hud.element, () => this.formView.skip());
    this.forest.sapling.group.add(this.evoGlow.points);
    this.formView.onStart = (info) => {
      this.showTransformation(info);
      this.evoGlow.play(this.forest.sapling.heightM);
    };
    this.formView.onEnd = () => this.cinematicBar.hide();
    this.loadSave();
    this.spiritReady = true;
    if (this.beast.has('spirit_servant') && !this.spirit.summoned) this.summonSpirit(); // a save from before she existed
    this.formView.applyNow(this.currentForm()); // the saved Tier / species / mutations, no cinematic
    // Growth counts from here: limbs restored from the save are not new growth.
    for (const kind of ['root', 'branch'] as const) this.grown[kind] = this.limbs.network.ofKind(kind).reduce((n, l) => n + l.length, 0);
    this.lighting.apply(this.dayClock.daylight());
    this.twilight.apply(this.dayClock.daylight());
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.touch.reset();
        this.limbs.releaseInput();
        this.possession.releaseInput();
        this.saveNow();
      } else this.lastFrame = performance.now();
    });
    window.addEventListener('pagehide', () => this.saveNow());
    this.resize();
  }

  treeContext(): TreeContext {
    return { resources: this.resources, progress: this.progress, evolution: this.evolution, upgrades: this.upgrades, trunk: this.forest.sapling.trunk, tier: this.rank.tier, perk: (id) => this.perk(id) };
  }

  life(): LifeState {
    const dn = this.data.tuning.DayNight;
    return lifeState(RANK, this.rank.tier, ageYears(RANK, this.dayClock.seconds - this.rebirths.birthSeconds, dn.DaySeconds + dn.NightSeconds), this.essence.bonusYears);
  }

  private inRootReach(it: Interactable): boolean {
    const tree = this.treeContext();
    return it.horizontalDistanceFrom(tree.trunk[0], tree.trunk[2]) <= rootReachM(this.data, tree);
  }

  /** Step 5 / 5b creature-card buttons; false = not one of them. */
  private extraAction(id: string): boolean {
    if (id === FEED_ACTION) this.feedSelected();
    else if (id === REVIVE_ACTION) this.reviveSelected();
    else if (id === SPIRIT_SEND_ACTION || id === SPIRIT_RELEASE_ACTION || id === SPIRIT_CONTROL_ACTION) this.spiritAction(id);
    else if (id === SKILL_TREE_ACTION) {
      const it = this.interaction.selection;
      if (it) this.skillMenu.open(it);
    }
    else if (this.interaction.selection && this.fruit.give(id, this.interaction.selection, this.inRootReach(this.interaction.selection))) this.refreshPanel();
    else if (id.startsWith(ABILITY_PREFIX)) {
      const it = this.interaction.selection;
      if (!it) return true;
      const why = this.abilityReach(it, id.slice(ABILITY_PREFIX.length) as AbilityId);
      const msg = why || this.useAbility(it, id.slice(ABILITY_PREFIX.length) as AbilityId);
      if (msg) this.toast.show(msg, this.data.tuning.Interaction.ToastSeconds);
      this.refreshPanel();
    } else if (LINK_ACTIONS[id]) {
      const it = this.interaction.selection;
      if (it && !this.limbs.controlling) this.possession.start(LINK_ACTIONS[id], it);
    } else if (id === COMMAND_ACTION) {
      const it = this.interaction.selection;
      if (!it) return true;
      if (!this.beast.has('beast_command')) this.toast.show('Learn Beast Command first: Tree Status › Skills', this.data.tuning.Interaction.ToastSeconds);
      else this.commands.openFor(it);
    }
    else if (id === DRINK_ACTION || id === AUTO_DRINK_ACTION) {
      const it = this.interaction.selection;
      if (!it) return true;
      const name = it.definition?.DisplayName ?? 'creature';
      const order = this.drinking.order(it);
      if (id === DRINK_ACTION) {
        if (order !== 'command') this.orders.clear(it); // drinking replaces an order
        this.drinking.setCommand(it, order !== 'command');
        this.toast.show(order === 'command' ? `The ${name} stops drinking` : `The ${name} heads for the essence pond`, this.data.tuning.Interaction.ToastSeconds);
      } else {
        this.drinking.setAuto(it, order !== 'auto');
        this.toast.show(order === 'auto' ? `The ${name} will only drink when you tell it` : `The ${name} may drink at the pond on its own`, this.data.tuning.Interaction.ToastSeconds);
      }
      this.saveNow();
      this.refreshPanel();
    } else return false;
    return true;
  }

  /** Friend skill tree: Reset refunds every point for Life Essence; returns the toast text. */
  private resetSkills(it: Interactable): string {
    const cost = BEAST.SkillTree.ResetEssence;
    if (this.skillTree.spent(it) <= 0) return 'No points spent yet';
    if (!this.essence.spend(cost)) return `Needs ${cost} Life Essence`;
    this.skillTree.reset(it);
    this.saveNow();
    return `Points refunded · Life Essence −${cost}`;
  }

  /** Step 6c: '' when the tree's roots reach far enough to call the ability (Range adds reach). */
  private abilityReach(it: Interactable, id: AbilityId): string {
    const tree = this.treeContext();
    const reach = rootReachM(this.data, tree) + this.abilities.def(id).Range;
    return it.horizontalDistanceFrom(tree.trunk[0], tree.trunk[2]) <= reach ? '' : 'Out of root reach';
  }

  /** Step 6c: the ability buttons on a friend's card. */
  private abilityButtons(it: Interactable): ActionView[] {
    return this.abilities.list(it).map((a) => {
      const actionId = ABILITY_PREFIX + a.Id;
      if (!this.abilities.isUnlocked(it, a)) return { actionId, label: a.DisplayName, description: '', icon: 'Lock', state: 'locked', statusText: `Unlocks at Lv ${a.UnlockLevel}` };
      const why = this.abilityReach(it, a.Id) || this.abilities.block(it, a.Id);
      return { actionId, label: a.DisplayName, description: this.abilities.detail(a, it), icon: a.Icon, state: why ? 'unavailable' : 'available', statusText: why };
    });
  }

  /** Step 6c: uses a friend's ability (card or possession); returns the toast text. */
  private useAbility(it: Interactable, id: AbilityId): string {
    const r = this.abilities.use(it, id);
    if (r.ok) this.saveNow();
    return r.message;
  }

  /** Feed Essence on the selected creature (its card button). */
  private feedSelected(): void {
    const it = this.interaction.selection;
    if (!it) return;
    const r = this.bonds.feed(it, this.essence, this.inRootReach(it));
    this.toast.show(r.message, this.data.tuning.Interaction.ToastSeconds);
    if (r.ok) {
      const c = this.data.tuning.Interaction.HighlightColor;
      this.forest.sapling.playGainPulse(new THREE.Color(c.R, c.G, c.B));
      if (r.befriended) this.onBefriended(it);
      this.saveNow();
    }
    this.refreshPanel();
  }

  /** Revive on a fallen friend's card. */
  private reviveSelected(): void {
    const it = this.interaction.selection;
    if (!it) return;
    const r = this.fallen.revive(it);
    this.toast.show(r.message, this.data.tuning.Interaction.ToastSeconds);
    if (r.ok) {
      const p = at(it);
      this.momentFx.moment('revive', p);
      this.pillars.play(p.x, this.forest.ground(p.x, p.z), p.z);
      const c = this.data.tuning.Interaction.HighlightColor;
      this.forest.sapling.playGainPulse(new THREE.Color(c.R, c.G, c.B));
      this.saveNow();
    }
    this.refreshPanel();
  }

  // ---- Spirit Servant
  /** Builds the spirit, her brain, player control, 3D body and card; hooks her into bonds, XP and possession. */
  private setupSpirit(bodyOf: (x: Interactable) => Creature | null): void {
    const t = this.data.tuning;
    const trunk = this.forest.sapling.trunk;
    const all = this.forest.interactables;
    const where = (x: Interactable) => bodyOf(x)?.root.position ?? null;
    const living = () => all.filter((x) => x.isCreatureForm() && x.isAvailable() && !x.away);
    const day = () => t.DayNight.DaySeconds + t.DayNight.NightSeconds;
    const tree = this.skillTree;
    this.spirit = new SpiritServant(SPIRIT, {
      struck: (x) => this.playerFocus.mark(x),
      now: () => this.clock.worldTime,
      daySeconds: day,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      worldRadius: () => WORLD.Walk.Radius,
      byIndex: (i) => all.find((x) => x.index === i),
      creatures: living,
      where,
      isBonded: (x) => this.bonds.isBonded(x),
      isFallen: (x) => this.fallen.isFallen(x),
      treeHolds: (x) => this.possession.link.isHost(x),
      befriend: (x) => {
        if (this.bonds.befriendNow(x)) this.onBefriended(x);
      },
      attackOf: (x) => this.orders.attackDamage(x.getLevel()) * this.fallen.attackScale(x) * tree.scale(x, 'attack'),
      baseStats: (x) => {
        const def = x.levelDef();
        const st = def ? statsFor(def, x.getLevel()) : { maxHealth: x.maxHealth(), defense: 0, speed: 1 };
        return { maxHealth: st.maxHealth * tree.scale(x, 'health'), defense: st.defense, speed: st.speed * tree.scale(x, 'speed') };
      },
      strikeAgainstHer: (x) => ({ damage: this.orders.attackDamage(x.getLevel()), interval: BEAST.Orders.AttackIntervalSeconds }),
      killXp: (lv) => BEAST.Orders.KillXpPerLevel * Math.max(lv, 1),
      rewardKill: (prey, by) => {
        questBus.emit({ type: 'kill', target: prey.kind, by: 'friend', level: prey.level });
        let text = `${by} killed the ${prey.name}${prey.level > 0 ? ` Lv ${prey.level}` : ''}`;
        if (prey.def) {
          const pts = killPoints(prey.def, prey.level);
          this.evolution.add(pts, 'kill');
          text += ` · Evolution +${formatPoints(pts)}`;
        }
        this.saveNow();
        return text;
      },
      grantBodyXp: (x, xp) => this.drinking.grantXp(x, xp),
      clearOrders: (x) => this.orders.clear(x),
      driveFor: (x, mx, mz) => {
        const P = BEAST.Possession;
        const moth = x.id.includes('moth');
        return { x: mx, z: mz, speed: moth ? P.MothSpeed : P.HareSpeed, hover: P.MothHoverHeight, hopHz: P.HopHz };
      },
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      takeBlock: (x, lv) => this.areaBosses.spiritTakeBlock(x, lv),
      peaceful: (x) => this.areaBosses.peaceful(x) || this.bossRaids.giftBearer(x),
      servantDays: (x) => this.areaBosses.tameDays(x),
      fx: (kind, x, y, z, to) => {
        const gy = y || this.forest.ground(x, z);
        this.spiritBody?.event(kind, x, gy, z, to);
        if (kind === 'possess' || kind === 'reform' || kind === 'release') this.momentFx.moment('befriend', { x, y: gy + 0.5, z });
      },
    });
    this.spirit.onChange = () => this.saveNow();
    this.bonds.extraFriend = (x) => this.spirit.holds(x);
    this.drinking.xpFilter = (x, amount) => this.spirit.bodyXp(x, amount);
    this.spiritBrain = new SpiritBrain(this.spirit, {
      now: () => this.clock.worldTime,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      where,
      creatures: living,
      isBonded: (x) => this.bonds.isBonded(x),
      isFallen: (x) => this.fallen.isFallen(x),
      notForBrain: (x) => this.areaBosses.isBoss(x),
      orderOf: (x) => this.orders.get(x),
      giveHunt: (x) => this.orders.give(x, 'hunt'),
      giveGuard: (x, gx, gz) => this.orders.giveSpot(x, 'guard', gx, gz),
      giveGather: (x) => {
        const p = where(x);
        if (!p) return false;
        let best: Interactable | null = null;
        let bestD = Infinity;
        for (const o of all) {
          if (o.isCreatureForm() || this.orders.targetBlock('gather', x, o)) continue;
          const [ox, , oz] = o.origin();
          const d = Math.hypot(ox - p.x, oz - p.z);
          if (d < bestD) {
            bestD = d;
            best = o;
          }
        }
        return !!best && this.orders.giveTarget(x, 'gather', best);
      },
      attacksUs: (x) => {
        if (this.bonds.isFriendly(x)) return false;
        if (this.bossRaids?.raider(x)) return true;
        if (!this.combat.fighting(x)) return false;
        const foe = this.combat.foeIndex(x);
        const f = foe >= 0 ? living().find((c) => c.index === foe) : undefined;
        return !!f && this.bonds.isFriendly(f);
      },
      giveAttack: (x, foe) => this.orders.giveTarget(x, 'attack', foe),
      giveMove: (x, gx, gz) => this.orders.giveSpot(x, 'move', gx, gz),
    });
    this.spiritAuto = new SpiritAutoMove(SPIRIT.Tap);
    this.spiritAuto.onMessage = (text) => this.toast.show(text, t.Interaction.ToastSeconds);
    this.spiritCarry = this.spirit.store;
    // Spirit Eyes and the tree waypoint while the player steers her (game/spiritEyes.ts, ui/treeWaypoint.ts).
    this.spiritEyes = new SpiritEyes(
      {
        upgradeLevel: () => this.spirit.progress.upgrades.level('eyes'),
        viewerLevel: () => this.spirit.hostIt()?.getLevel() ?? this.spirit.level,
        where: () => this.spirit.position(),
        all: () => this.forest.interactables,
        holding: () => this.spirit.hostIt(),
        tag: (x) => this.spiritEyesTag(x),
      },
      SPIRIT_EYES,
    );
    this.spiritEyesLabels = new SpiritEyesLabels(this.hud.element, SPIRIT_EYES);
    this.manaSenseLabels = new ManaSenseLabels(this.hud.element, MANA_SENSE);
    this.treeWaypoint = new TreeWaypoint(this.hud.element, SPIRIT_EYES.Waypoint);
    this.spiritLink = new SpiritLink(
      this.spirit,
      {
        bodyActions: (x) => this.spiritBodyActions(x),
        bodyAct: (x, id) => this.spiritBodyAct(x, id),
        energyText: (x) => this.energy.text(x),
        dropOffJob: () => this.spiritTapHost.carryBack(),
        treeDistance: () => {
          const me = this.spirit.position();
          const tr = this.forest.sapling.trunk;
          return me ? Math.hypot(me.x - tr[0], me.z - tr[2]) : NaN;
        },
        waterNear: () => {
          const me = this.spirit.position();
          return me ? this.forest.water.near(me.x, me.z, SPIRIT.Tap.CollectReach)?.name ?? null : null;
        },
        eyes: this.spiritEyes,
      },
      this.spiritAuto,
    );
    this.spiritTapCard = new TapActionCard(this.hud.element, { pick: (id) => this.spiritTapPick(id), close: () => this.closeSpiritTap() }, 'spirit-tapcard');
    // ---- Open world step C part 4c: what to do with a beaten area boss (ui/bossMenu.ts, game/bossChoice.ts)
    this.bossMenu = new BossMenu(this.hud.element, AREA_LIFE, {
      bosses: () => this.forest.population.groups.map((g) => this.areaBosses.reigning(g.area.t.Id)?.it).filter((x): x is Interactable => !!x),
      where: (x) => bodyOf(x)?.root.position ?? null,
      actors: () => {
        const out: { x: number; z: number }[] = [{ x: this.camera.position.x, z: this.camera.position.z }];
        const sp = this.spirit.summoned ? this.spirit.position() : null;
        if (sp) out.push(sp);
        const tb = this.possession.link.active?.it;
        const tp = tb ? bodyOf(tb)?.root.position : null;
        if (tp) out.push(tp);
        return out;
      },
      followers: (x) => this.areaBosses.following(x).length,
      raidIn: (x) => {
        const slot = this.forest.population.slot(x.index);
        const n = slot ? this.bossRaids.nextIn(slot.area.t.Id) : { seconds: Infinity, kind: 'raid' as const };
        return { days: n.seconds / (t.DayNight.DaySeconds + t.DayNight.NightSeconds), kind: n.kind };
      },
      levelUpIn: (x) => {
        const slot = this.forest.population.slot(x.index);
        return slot ? this.areaBosses.levelUpIn(slot.area.t.Id) : Infinity;
      },
      followerIn: (x) => {
        const slot = this.forest.population.slot(x.index);
        return slot ? this.areaBosses.followerIn(slot.area.t.Id) : Infinity;
      },
      name: (x) => creatureName(x),
      chooser: () => ({
        spiritSummoned: this.spirit.summoned,
        spiritLevel: this.spirit.summoned ? this.spirit.level : 0,
        spiritBusy: this.spirit.faded ? 'She is re-forming' : this.spirit.host >= 0 ? 'Release her current body first' : '',
        treeTier: this.rank.tier,
      }),
      possess: (x) => {
        const me = this.spirit.position();
        const p = bodyOf(x)?.root.position;
        const reach = AREA_LIFE.Boss.MenuReach;
        if (!me || !p || Math.hypot(me.x - p.x, me.z - p.z) > reach) return `Bring the Spirit Servant within ${reach} m of it`;
        return this.spirit.possess(x, true);
      },
      tame: (x) => {
        if (this.bonds.befriendNow(x)) this.onBefriended(x);
      },
      spare: (x) => {
        this.areaBosses.spare(x);
        if (this.bonds.addTrust(x, AREA_LIFE.Tame.SpareTrust)) this.onBefriended(x);
        const b = this.bonds.get(x);
        return `trust ${b.trust}/${this.bonds.trustNeeded(x)}`;
      },
      kill: (x) => this.areaBosses.kill(x),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
    });
    // A gift from a boss much weaker than the tree's side: Accept or Attack (ui/giftCard.ts, game/bossRaids.ts)
    this.giftCard = new GiftCard(this.hud.element, AREA_LIFE, {
      gifts: () => this.bossRaids.gifts,
      bearerAt: (g) => {
        const it = this.forest.population.slot(g.bearer.index)?.it;
        return it ? (bodyOf(it)?.root.position ?? null) : null;
      },
      trunk: () => ({ x: this.forest.sapling.trunk[0], z: this.forest.sapling.trunk[2] }),
      bossName: (id) => this.forest.population.groups.find((g) => g.area.t.Id === id)?.kind.BossName ?? 'boss',
      bearerName: (g) => this.forest.population.slot(g.bearer.index)?.kind.Name ?? 'creature',
      accept: (g) => {
        const got = this.bossRaids.accept(g);
        if (!got) return;
        const e = this.essence.add(got.essence);
        const n = this.resources.add('Nutrients', got.nutrients);
        this.toast.show(`Gift accepted · Life Essence +${e} · Nutrients +${n}`, t.Interaction.ToastSeconds * 1.5);
      },
      attack: (g) => this.bossRaids.attackGift(g),
      covered: () => !!this.interaction.selection || this.bossMenu.card.isOpen,
    });
    this.spiritTapHost = this.makeSpiritTapHost(bodyOf);
    this.spiritBody = new SpiritBody(SPIRIT.Body, SPIRIT.Anim, (x, z) => this.forest.ground(x, z));
    this.spiritBody.addTo(this.scene);
    // The lost villager (human character, phase 1b): arrival, walk-in, body, save. Control + skills: phase 1c.
    const humanApi: HumanApi = {
      now: () => this.clock.worldTime,
      worldRadius: () => WORLD.Walk.Radius,
      byIndex: (i) => all.find((x) => x.index === i),
      creatures: living,
      where,
      isFoe: (x) => !this.bonds.isFriendly(x),
      strikeAgainst: (x) => ({ damage: this.orders.attackDamage(x.getLevel()), interval: BEAST.Orders.AttackIntervalSeconds }),
      killXp: (lv) => BEAST.Orders.KillXpPerLevel * Math.max(lv, 1),
      rewardKill: (prey, by) => {
        questBus.emit({ type: 'kill', target: prey.kind, by: 'friend', level: prey.level });
        let text = `${by} killed the ${prey.name}${prey.level > 0 ? ` Lv ${prey.level}` : ''}`;
        if (prey.def) {
          const pts = killPoints(prey.def, prey.level);
          this.evolution.add(pts, 'kill');
          text += ` · Evolution +${formatPoints(pts)}`;
        }
        this.saveNow();
        return text;
      },
      gather: () => '', // gathering is wired with player control (phase 1c)
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
    };
    this.human = new HumanHost(HUMAN, SPIRIT.Anim, (x, z) => this.forest.ground(x, z), {
      now: () => this.clock.worldTime,
      daySeconds: day,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      worldRadius: () => WORLD.Walk.Radius,
      random: Math.random,
    }, humanApi);
    this.human.addTo(this.scene);
    // Playing as a human (main menu / Settings): the player's own human, same rules as the villager.
    // Phase C: the road gate at the forest edge and the mini world map (its own scene, far from the forest).
    // Phase D: the map's New Hope City gate leads into the city.
    const cityLayout = buildCityLayout(CITY);
    this.scenes = new SceneManager(WORLD_MAP, () => ({ x: trunk[0], z: trunk[2] }), cityLink(CITY, cityLayout));
    this.worldMap = new WorldMapScene(WORLD_MAP);
    this.cityScene = new CityScene(CITY, cityLayout, WORLD_MAP.ForestGate);
    this.roadGate = new RoadGate(WORLD_MAP.ForestGate);
    const fg = this.scenes.forestGate();
    this.roadGate.place(fg.x, this.forest.ground(fg.x, fg.z), fg.z, Math.atan2(trunk[2] - fg.z, trunk[0] - fg.x));
    this.scene.add(this.roadGate.group);
    this.player = new HumanCharacter(HUMAN, {
      ...humanApi,
      worldRadius: () => (this.scenes.onMap || this.scenes.inCity || this.scenes.inRoom ? 0 : WORLD.Walk.Radius),
      speedScale: () => this.scenes.speedScale(),
    });
    this.playerBody = new HumanBody(HUMAN, SPIRIT.Anim, (x, z) => this.playerGround(x, z));
    this.scene.add(this.playerBody.group);
    this.playerItems = new PlayerItems(ITEMS, this.player);
    this.playerItems.inv.restore(undefined); // a new human's things (a save replaces them)
    this.playerLink = new PlayerLink(HUMAN, PLAYER, this.player, this.playerItems);
    this.worldItemView = new WorldItemView(ITEMS.Visual, (x, z) => this.forest.ground(x, z));
    this.scene.add(this.worldItemView.group);
    this.possession.humanActionLift = HAND_SLOT + HudMetrics.gap;
    const playerFocus = new THREE.Vector3();
    let playerEye = false;
    this.possession.attachHuman(this.playerLink, () =>
      this.player.present
        ? {
            pos: playerFocus.set(this.player.x, this.playerGround(this.player.x, this.player.z) + PLAYER.CameraTargetHeight, this.player.z),
            heading: this.player.heading,
            setHidden: (on) => (playerEye = on),
          }
        : null,
    );
    this.playerEye = () => playerEye;
    this.possession.onHumanExit = () => this.playAs('tree');
    const focus = new THREE.Vector3();
    this.possession.attachSpirit(this.spiritLink, () => {
      const h = this.spirit.hostIt();
      if (h) {
        const b = bodyOf(h);
        if (!b) return null;
        return { pos: b.root.position, heading: -b.root.rotation.y, radius: h.selectRadius, setHidden: (on) => (b.bodyHidden = on) };
      }
      if (!this.spirit.summoned || this.spirit.faded) return null;
      return { pos: this.spiritBody.focus(focus), heading: this.spirit.heading, shrink: this.spirit.under.scale, setHidden: (on) => (this.spiritEye = on) };
    });
    // Connected underground phase 2: she walks the walk space; the control camera follows her down.
    const walk = this.limbs.walk;
    this.spirit.under.walk = walk;
    this.possession.setSpace({ air: (x, y, z) => this.viewingAway || walk.air(x, y, z), isUnder: (x, y, z) => !this.viewingAway && ((this.possession.steeringSpirit && this.spirit.host < 0 && this.spirit.under.under) || walk.isUnder(x, y, z)) }); // the world map and the city have no underground
    // Visual queue 13: the behind camera keeps out of the scenery trees' crowns (broken trees left out).
    this.possession.setCrowns((x0, x1, z0, z1) => {
      if (this.viewingAway) return [];
      const trees = this.forest.trees;
      const out: Crown[] = [];
      for (const t of trees.treesIn(x0, x1, z0, z1)) {
        if (trees.hidden?.(t.x, t.z)) continue;
        const c = crownOf(t);
        if (c) out.push(c);
      }
      return out;
    });
    const lightAt = new THREE.Vector3();
    this.limbs.underLight = () => {
      if (this.possession.steeringSpirit && this.spirit.host < 0) return this.spirit.under.under ? this.spiritBody.focus(lightAt) : null;
      // A body the player drives (the tree's link, or the spirit in it) down in the dug spaces (phase 3).
      const it = this.possession.link.active?.it ?? (this.possession.steeringSpirit ? this.spirit.hostIt() : null);
      const b = it ? bodyOf(it) : null;
      return b && b.under.under ? lightAt.copy(b.root.position).setY(b.under.y + b.under.body().h * 0.8) : null;
    };
    const sp = this.spirit;
    this.spiritCare = new SpiritCare(SPIRIT.Care, {
      present: () => sp.summoned && !sp.faded,
      health: () => sp.health,
      maxHealth: () => sp.maxHealth(),
      heal: (n) => (sp.health = Math.min(sp.maxHealth(), sp.health + n)),
      addXp: (n) => sp.addXp(n),
      xpPerLevel: () => SPIRIT.Level.XpPerLevel,
      essence: () => this.essence.amount,
      spendEssence: (n) => this.essence.spend(n),
      fruit: () => this.fruit.store.stock,
      takeFruit: (spirit) => this.fruit.store.takeFromStock(spirit),
      treeDistance: () => {
        const p = sp.position();
        const tr = this.forest.sapling.trunk;
        return p ? Math.hypot(p.x - tr[0], p.z - tr[2]) : NaN;
      },
      callBack: () => {
        const tr = this.forest.sapling.trunk;
        sp.setMode('guard');
        if (sp.host < 0 && !sp.controlled) sp.goal = { x: tr[0], z: tr[2] };
      },
    });
    this.spiritCard = new SpiritCard(this.hud.element, this.spirit, {
      care: () => this.spiritCare.actions(),
      careAct: (id) => {
        const msg = this.spiritCare.act(id);
        if (msg) this.toast.show(msg, t.Interaction.ToastSeconds);
        this.saveNow();
      },
      control: () => {
        this.spiritCard.close();
        this.possession.startSpirit();
      },
      release: () => this.spirit.release(),
      menu: () => {
        this.spiritCard.close();
        this.spiritMenu.open();
      },
      news: () => this.spiritMenu.hasNews(),
      arriving: () => {
        const text = this.spiritBody.loadingText;
        return text ? { text, fraction: this.spiritBody.loadedFraction } : null;
      },
      opened: () => {
        this.touch.reset();
        this.interaction.deselect();
        if (this.spiritSlow < 0) this.spiritSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
      },
      closed: () => {
        if (this.spiritSlow >= 0) this.clock.timeScale.release(this.spiritSlow);
        this.spiritSlow = -1;
      },
    });
    this.spiritMenu = new SpiritMenu(this.hud.element, this.spirit, {
      toast: (text) => this.toast.show(text, t.Interaction.ToastSeconds),
      opened: () => {
        this.touch.reset();
        this.interaction.deselect();
        if (this.spiritMenuSlow < 0) this.spiritMenuSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
      },
      closed: () => {
        if (this.spiritMenuSlow >= 0) this.clock.timeScale.release(this.spiritMenuSlow);
        this.spiritMenuSlow = -1;
        this.saveNow();
      },
    });
    this.possession.onSpiritStatus = () => this.spiritMenu.open();
    // The villager's HUD row + card with the gift buttons (game/human/humanGifts.ts).
    const hu = this.human;
    this.humanGifts = new HumanGifts(HUMAN.Arrival, {
      block: () => hu.arrival.giftBlock(hu.distanceToTrunk()),
      trust: () => hu.arrival.trust,
      giftTrust: (g) => hu.arrival.giftTrust(g),
      give: (g) => hu.give(g),
      name: () => hu.character.name,
      fruit: () => this.fruit.store.stock,
      takeFruit: (spirit) => this.fruit.store.takeFromStock(spirit),
      essence: () => this.essence.amount,
      spendEssence: (n) => this.essence.spend(n),
    });
    this.setupPlayerItems(hu, living);
    this.humanCard = new HumanCard(this.hud.element, {
      view: () => {
        const c = hu.character;
        const st = c.stats();
        return {
          present: c.present,
          name: c.name,
          phase: hu.arrival.phase,
          trust: hu.arrival.trust,
          trustToJoin: HUMAN.Arrival.TrustToJoin,
          level: c.level,
          xp: c.xp,
          xpPerLevel: HUMAN.Level.XpPerLevel,
          health: c.health,
          maxHealth: st.maxHealth,
          attack: st.attack,
          defense: st.defense,
          speed: st.speed,
          toTrunk: hu.distanceToTrunk(),
        };
      },
      gifts: () => this.humanGifts.actions(),
      give: (id) => {
        this.toast.show(this.humanGifts.act(id), t.Interaction.ToastSeconds);
        this.saveNow();
      },
      opened: () => {
        this.touch.reset();
        this.interaction.deselect();
        if (this.humanSlow < 0) this.humanSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
      },
      closed: () => {
        if (this.humanSlow >= 0) this.clock.timeScale.release(this.humanSlow);
        this.humanSlow = -1;
      },
    });
    this.buildMonsterScreen();
    this.beast.onChange(() => {
      if (this.spiritReady && this.beast.has('spirit_servant') && !this.spirit.summoned) this.summonSpirit();
    });
  }

  /** The tamed monster management screen (ui/monsterScreen.ts) and its HUD row. */
  private buildMonsterScreen(): void {
    const t = this.data.tuning;
    const trunk = this.forest.sapling.trunk;
    this.rosterHost = {
      all: () => this.forest.interactables,
      isFriendly: (x) => this.bonds.isFriendly(x),
      isServant: (x) => this.spirit.servants.has(x.index),
      spiritBody: () => this.spirit.hostIt(),
      xp: (x) => this.drinking.xpOf(x),
      xpPerLevel: ESSENCE.Pond.XpPerLevel,
      order: (x) => this.orders.describe(x) || this.bossRule.describe(x),
      autoFight: (x) => this.orders.isAutoFight(x),
      skillPoints: (x) => this.skillTree.points(x),
      skillAuto: (x) => this.skillTree.isAuto(x),
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      crewBoss: (x) => this.bossRule.bossOf(x),
    };
    const give = (list: Interactable[], each: (x: Interactable) => void) => {
      for (const x of list) {
        this.drinking.setCommand(x, false); // an order replaces drinking
        each(x);
      }
      this.saveNow();
    };
    const toast = (text: string) => this.toast.show(text, t.Interaction.ToastSeconds);
    const who = (list: Interactable[]) => (list.length === 1 ? `The ${list[0].definition?.DisplayName ?? 'creature'}` : `${list.length} monsters`);
    const portrait = (it: Interactable) => {
      // props and interactables share positions; an area animal's index is its save key, not its position.
      const prop = this.forest.props[this.forest.interactables.indexOf(it)];
      if (!prop) return '';
      this.portraits ??= new CreaturePortraits(BEAST.MonsterScreen);
      return this.portraits.portrait(it.id, prop.root);
    };
    this.monsterScreen = new MonsterScreen(this.hud.element, {
      list: () => roster(this.rosterHost),
      portrait,
      moves: (x) => this.monsterMoves(x),
      move: (x, id) => this.moveMonster(x, id),
      bossTab: this.bossTabHost(portrait),
      commandBlock: () => (this.beast.has('beast_command') ? '' : 'Needs the Beast Command power: Tree Status › Skills'),
      orderBlock: (kind) => ((kind === 'followSpirit' || kind === 'guardSpirit') && !this.spiritAt() ? 'The Spirit Servant is not here' : ''),
      give: (list, kind) => {
        give(list, (x) => this.orders.give(x, kind));
        const r = roster(this.rosterHost).find((e) => e.it === list[0]);
        if (r?.order) toast(list.length === 1 ? `${who(list)}: ${r.order.replace(/^Order: /, '')}` : `${who(list)}: ${r.order.replace(/^Order: /, '')}`);
      },
      free: (list) => {
        give(list, (x) => this.orders.clear(x));
        toast(`${who(list)} ${list.length === 1 ? 'does' : 'do'} as ${list.length === 1 ? 'it likes' : 'they like'}`);
      },
      target: (list, kind) => this.commands.targetFor(list, kind),
      setAutoFight: (list, on) => {
        for (const x of list) this.orders.setAutoFight(x, on);
        this.saveNow();
        toast(`${who(list)}: Auto Fight ${on ? 'on' : 'off'}`);
      },
      setSkillAuto: (it, on) => {
        this.skillTree.setAuto(it, on);
        this.saveNow();
      },
      openSkills: (it) => {
        this.monsterScreen.close();
        this.skillMenu.open(it);
      },
      opened: () => {
        this.touch.reset();
        this.interaction.deselect();
        this.monsterRefresh = 0;
        if (this.monsterSlow < 0) this.monsterSlow = this.clock.timeScale.push(t.Time.SettingsTimeScale, t.Time.SlowEaseSeconds);
      },
      closed: () => {
        if (this.monsterSlow >= 0) this.clock.timeScale.release(this.monsterSlow);
        this.monsterSlow = -1;
        this.portraits?.dispose(); // the pictures stay cached
      },
    });
  }

  /** Spirit Eyes tag of a monster: '' wild, else whose it is (the monster screen's grouping). */
  private spiritEyesTag(x: Interactable): string {
    const boss = this.bossRule?.bossOf(x);
    if (boss) return `${boss.definition?.DisplayName ?? 'boss'}'s crew`;
    if (this.spirit.servants.has(x.index)) return 'her servant';
    return this.bonds.isFriendly(x) ? 'tamed' : '';
  }

  /** Real time: the tree waypoint and Spirit Eyes labels, only while the player steers her. */
  private updateSpiritSight(realDt: number): void {
    const W = this.hud.widthUnits;
    const H = this.hud.heightUnits;
    const me = this.spiritLink.active ? this.spirit.position() : null;
    if (!me) {
      this.treeWaypoint.hide();
      this.spiritEyesLabels.clear();
      this.eyesMarks = [];
      this.eyesScanIn = 0;
      return;
    }
    const tr = this.forest.sapling.trunk;
    const foot = new THREE.Vector3(tr[0], this.forest.ground(tr[0], tr[2]), tr[2]);
    this.treeWaypoint.update(foot, Math.hypot(me.x - tr[0], me.z - tr[2]), this.camera, W, H);
    this.eyesScanIn -= realDt;
    if (this.eyesScanIn <= 0) {
      this.eyesScanIn = SPIRIT_EYES.RefreshSeconds;
      this.eyesMarks = this.spiritEyes.scan();
    }
    if (this.eyesMarks.length) this.spiritEyesLabels.update(this.eyesMarks, this.camera, W, H, this.treeWaypoint.rect ? [this.treeWaypoint.rect] : []);
    else this.spiritEyesLabels.clear();
  }

  /** Mana Sense labels while it is on and the player sees through the tree (not steering her or a body). */
  private updateManaSense(realDt: number): void {
    const open = this.statusPanel.isOpen || this.evoScreen.isOpen || this.settingsPanel.isOpen || this.monsterScreen.isOpen;
    if (!this.manaSense.active || this.spiritLink.active || this.possession.active || open) {
      this.manaSenseLabels.clear();
      this.senseMarks = [];
      this.senseScanIn = 0;
      return;
    }
    const W = this.hud.widthUnits;
    const H = this.hud.heightUnits;
    this.senseScanIn -= realDt;
    if (this.senseScanIn <= 0) {
      this.senseScanIn = MANA_SENSE.RefreshSeconds;
      const tr = this.forest.sapling.trunk;
      const cam = this.camera;
      cam.updateMatrixWorld();
      const v = new THREE.Vector3();
      const host = this.spirit.hostIt();
      this.senseMarks = this.manaSense.scan({
        all: this.forest.interactables,
        trunk: { x: tr[0], z: tr[2] },
        viewerLevel: treePowerLevel(AREA_LIFE.Tame, this.rank.tier),
        onScreen: (it) => {
          const [x, y, z] = it.focusPoint();
          const p = v.set(x, y, z).project(cam);
          return p.z <= 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
        },
        limbs: this.limbs.network.limbs.filter((l) => !l.withered).map((l) => l.points),
        vitals: (it) => ({
          hp: it.getHealth(),
          maxHp: it.maxHealth(),
          defense: it.stats()?.defense ?? 0,
          mp: this.energy.mana(it),
          maxMp: this.energy.maxMana(it),
          st: this.energy.stamina(it),
          maxSt: this.energy.maxStamina(it),
        }),
        skip: (it) => it === host,
      });
    }
    if (this.senseMarks.length) this.manaSenseLabels.update(this.senseMarks, this.camera, W, H);
    else this.manaSenseLabels.clear();
  }

  /** Tamed bosses that rule areas for the tree (game/bossRule.ts) and their crews' autopilot (game/bossCrewAi.ts). */
  private buildBossRule(): void {
    const t = this.data.tuning;
    const pop = this.forest.population;
    const all = this.forest.interactables;
    const byIndex = new Map(all.map((x) => [x.index, x]));
    const trunk = this.forest.sapling.trunk;
    this.bossRule = new BossRule({
      groups: pop.groups,
      slot: (i) => pop.slot(i),
      byIndex: (i) => byIndex.get(i),
      place: (sl, x, z, lv) => pop.place(sl, x, z, lv),
      setHome: (x, hx, hz) => this.setCreatureHome(x, hx, hz),
      reigning: (id) => this.areaBosses.reigning(id),
      isFriendly: (x) => this.bonds.isBonded(x),
      befriend: (x) => void this.bonds.befriendNow(x), // a new crew member: no befriend moment or quest count
      isServant: (x) => this.spirit.servants.has(x.index),
      spiritBody: () => this.spirit.hostIt(),
      hasOrder: (x) => this.orders.get(x) !== null,
      clearOrder: (x) => this.orders.clear(x),
      deliver: (id, v) => this.treeContext().resources.add(id, v),
      rand: Math.random,
      dry: (x, z) => !this.forest.water.near(x, z, 1),
      notify: (text) => this.toast.show(text, t.Interaction.ToastSeconds * 1.5),
    });
    this.bossRule.onChange = () => {
      if (!this.restoring) this.saveNow();
    };
    this.crewAi = new BossCrewAi(this.bossRule, {
      creatures: () => all.filter((x) => x.isCreatureForm() && x.isAvailable()),
      canAttack: (x, c) => !this.orders.targetBlock('attack', x, c),
      strike: (x, c, st) => this.orders.strike(x, c, st, 1, true),
      reachOf: (c) => this.orders.reachOf(c),
      arriveReach: BEAST.Orders.ArriveReach,
      hasOrder: (x) => this.orders.get(x) !== null,
      area: (id) => pop.groups.find((g) => g.area.t.Id === id)?.area,
      trunk: () => ({ x: trunk[0], z: trunk[2] }),
      now: () => this.clock.worldTime,
    });
    // The autopilot first; an order of its own beats it (bossCrewAi returns null then).
    const orders = this.orders;
    this.forest.creatureWorld.orders = { task: (x, px, pz) => this.crewAi.task(x, px, pz) ?? orders.task(x, px, pz) };
  }

  /** Where a creature wanders round: an area slot keeps it in the area save; others only move it now. */
  private setCreatureHome(it: Interactable, x: number, z: number): void {
    const pop = this.forest.population;
    const slot = pop.slot(it.index);
    if (slot) return pop.setHome(slot, x, z);
    const prop = this.forest.props[this.forest.interactables.indexOf(it)];
    if (!(prop instanceof Creature)) return;
    const g = this.forest.ground;
    const h = prop.homeSpot();
    prop.setHome(x, g(x, z) + (h.y - g(h.x, h.z)), z); // a flyer keeps its height above the ground
  }

  /** Where a monster's detail can move it: the tree, the Spirit Servant, a ruling boss's crew. Bosses stay put. */
  private monsterMoves(it: Interactable): { id: string; label: string; why: string }[] {
    if (this.forest.population.slot(it.index)?.role === 'boss') return [];
    const crew = this.bossRule.bossOf(it);
    const hers = this.spirit.servants.has(it.index);
    const out = [
      { id: 'tree', label: 'The tree', why: !crew && !hers ? 'It already serves the tree' : '' },
      { id: 'spirit', label: 'The Spirit Servant', why: hers && !crew ? 'It already serves her' : this.spirit.hostIt() === it ? 'She is inside it' : '' },
    ];
    for (const b of this.bossRule.bosses()) out.push({ id: `boss:${b.index}`, label: `${b.definition?.DisplayName ?? 'Boss'}'s crew`, why: this.bossRule.joinBlock(b, it) });
    return out;
  }

  /** Moves a monster ('' or why not). */
  private moveMonster(it: Interactable, id: string): string {
    const name = it.definition?.DisplayName ?? 'creature';
    if (id === 'tree') {
      this.bossRule.leave(it, true);
      this.spirit.servants.delete(it.index);
      this.toast.show(`The ${name} serves the tree now`, this.data.tuning.Interaction.ToastSeconds);
    } else if (id === 'spirit') {
      this.bossRule.leave(it, true);
      this.spirit.servants.add(it.index);
      this.toast.show(`The ${name} serves the Spirit Servant now`, this.data.tuning.Interaction.ToastSeconds);
    } else {
      const boss = this.bossRule.bosses().find((b) => `boss:${b.index}` === id);
      if (!boss) return 'That boss is gone';
      const why = this.bossRule.joinBlock(boss, it);
      if (why) return why;
      this.spirit.servants.delete(it.index);
      this.bossRule.join(boss, it);
      this.toast.show(`The ${name} joins ${boss.definition?.DisplayName ?? 'the boss'}'s crew`, this.data.tuning.Interaction.ToastSeconds);
    }
    this.saveNow();
    return '';
  }

  /** The Bosses tab of the monster screen (ui/bossTab.ts). */
  private bossTabHost(portrait: (it: Interactable) => string): BossTabHost {
    const r = this.bossRule;
    const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
    return {
      focuses: BOSS_RULE.Focuses,
      bosses: () =>
        this.forest.interactables
          .filter((x) => r.isTamedBoss(x))
          .map((x) => {
            const rule = r.rule(x);
            const stock = r.stockOf(x);
            const c = r.courier(x);
            const carrier = c ? this.forest.interactables.find((y) => y.index === c.index) : undefined;
            const load = c ? Object.values(c.load).reduce((a, v) => a + (v ?? 0), 0) : 0;
            return {
              it: x,
              name: x.definition?.DisplayName ?? 'Boss',
              level: x.getLevel(),
              health: x.getHealth(),
              maxHealth: x.maxHealth(),
              area: rule?.area ? r.areaName(rule.area) : '',
              focus: r.focus(x),
              crew: r.crewOf(x).length,
              maxCrew: this.bossRule.maxCrew,
              crewIn: r.crewIn(x),
              stock: stockText(stock),
              stockTotal: Object.values(stock).reduce((a, v) => a + (v ?? 0), 0),
              courier: c ? `Courier ${carrier?.definition?.DisplayName ?? ''}: ${c.phase === 'go' ? `carrying ${fmt1(load)} to the tree` : 'heading back'}` : '',
            };
          }),
      areas: (b) => r.areas().map((a) => ({ ...a, why: r.assignBlock(b, a.id) })),
      assign: (b, id) => r.assign(b, id),
      unassign: (b) => r.unassign(b),
      setFocus: (b, f) => r.setFocus(b, f),
      showCrew: () => {}, // the monster screen fills this in
      portrait,
    };
  }

  /** The control camera's eye view hides her own body. */
  private spiritEye = false;

  /** Where the Spirit Servant is now (the body she is in, if any); null when not summoned or re-forming. */
  private spiritAt(): { x: number; z: number } | null {
    if (!this.spirit?.summoned || this.spirit.faded) return null;
    const p = this.spirit.position();
    return p ? { x: p.x, z: p.z } : null;
  }

  /** Where whatever the player controls now is: a body the tree possesses, the spirit (or her body) while
   *  controlled, else the trunk. */
  private leaderAt(): { x: number; z: number } {
    const body = this.possession?.link.active?.it;
    if (body) {
      const [x, , z] = body.origin();
      return { x, z };
    }
    if (this.spirit?.controlled) {
      const p = this.spiritAt();
      if (p) return p;
    }
    const tr = this.forest.sapling.trunk;
    return { x: tr[0], z: tr[2] };
  }

  /** Shows her panel (instead of the tree's resources) while the player steers her, and fills it. */
  private updateSpiritHud(): void {
    const on = this.possession.steeringSpirit;
    if (on !== this.spiritHud.isShown) {
      this.spiritHud.show(on);
      this.hud.element.classList.toggle('spirit-hud', on);
    }
    if (on) this.spiritHud.update(this.spiritHudModel());
  }

  private spiritHudModel(): SpiritHudModel {
    const s = this.spirit;
    const lowHealth = (v: number, max: number) => max > 0 && v <= max * SPIRIT.Hud.LowHealthFraction;
    const lowEnergy = (v: number, max: number) => max > 0 && v <= max * SPIRIT.Hud.LowEnergyFraction;
    const st = s.stats();
    const shield = s.shieldLeft();
    const self: HudBar[] = [
      { key: 'health', label: shield > 0 ? `HP +${shield.toFixed(0)}` : 'HP', icon: 'Protect', value: s.health, max: st.maxHealth, color: HUD_COLORS.health, low: lowHealth(s.health, st.maxHealth) },
      { key: 'xp', label: 'XP', icon: 'Seed', value: s.xp, max: SPIRIT.Level.XpPerLevel, color: HUD_COLORS.xp },
    ];
    if (s.host < 0 && (s.flight.airborne || s.flight.height > 0)) {
      const alt = s.flight.height;
      const top = SPIRIT.Fly.MaxHeight;
      self.push({ key: 'height', label: 'ALT', icon: 'View', value: alt, max: top, color: HUD_COLORS.height, text: `${alt.toFixed(1)} / ${top}\u00a0m` });
    }
    const store: HudBar[] = RESOURCE_IDS.map((id) => {
      const def = this.data.resource(id);
      const cap = s.store.capacity(id);
      const amt = s.store.amount(id);
      return { key: `store:${id}`, label: '', icon: id, value: amt, max: cap, color: linearToCss(def.Color), full: cap > 0 && amt >= cap - 1e-6 };
    });
    const h = s.hostIt();
    let bodyTitle = '';
    const body: HudBar[] = [];
    if (h) {
      bodyTitle = `In the ${spiritBodyName(h)}`;
      const left = s.servantIn();
      const servant = s.servants.has(h.index);
      body.push(
        { key: 'b:health', label: 'HP', icon: 'Protect', value: h.getHealth(), max: h.maxHealth(), color: HUD_COLORS.health, low: lowHealth(h.getHealth(), h.maxHealth()) },
        { key: 'b:stamina', label: 'ST', icon: 'Attack', value: this.energy.stamina(h), max: this.energy.maxStamina(h), color: HUD_COLORS.stamina, low: lowEnergy(this.energy.stamina(h), this.energy.maxStamina(h)) },
        { key: 'b:mana', label: 'MP', icon: 'Mana', value: this.energy.mana(h), max: this.energy.maxMana(h), color: linearToCss(this.data.resource('Mana').Color), low: lowEnergy(this.energy.mana(h), this.energy.maxMana(h)) },
        { key: 'b:servant', label: '', icon: 'Influence', value: s.servantProgress(), max: 1, color: HUD_COLORS.servant, text: servant ? 'Servant' : `${Math.floor(s.servantProgress() * 100)}% · ${formatWorld(left, s.daySeconds())}` },
      );
    }
    return { title: `Spirit Servant · Lv ${s.level}`, self, store, bodyTitle, body };
  }

  private summonSpirit(): void {
    this.spirit.summon();
    this.spiritBody.load();
    this.saveNow();
  }

  private spiritView(timeScale = 1) {
    const s = this.spirit;
    const h = s.hostIt();
    const p = h ? (this.forest.props.find((_, i) => this.forest.interactables[i] === h) as Creature | undefined)?.root.position : null;
    return { summoned: s.summoned, faded: s.faded, x: s.x, z: s.z, heading: s.heading, host: p ? { x: p.x, y: p.y, z: p.z } : null, eyeView: this.spiritEye && this.possession.steeringSpirit, lift: s.liftHeight(), flying: s.host >= 0 ? 0 : s.flight.lift(), crouch: s.host >= 0 ? 0 : s.flight.crouch(), maxSpeed: s.stats().speed * s.flight.speedScale(s.progress.flyScale()) * s.under.speedScale, timeScale, look: this.spiritLook(), floorY: s.under.under ? s.under.y : undefined, shrink: s.under.scale };
  }

  /** Her form's look for the 3D body (spiritForms.ts). */
  private spiritLook(): SpiritLook {
    const f = this.spirit.progress.forms.current;
    const P = this.spirit.progress.t;
    return { color: f.Color, aura: f.AuraSize, scale: f.BodyScale, opacity: P.AuraOpacity, pulse: P.AuraPulse, pulseHz: P.AuraPulseHz };
  }

  /** Attack and the body's own abilities while the player steers the spirit in a body. */
  private spiritBodyActions(it: Interactable): PossessAction[] {
    const prey = this.spiritPrey(it);
    const wait = Math.max(0, SPIRIT_STRIKE.nextStrike - this.clock.worldTime);
    const out: PossessAction[] = [
      {
        id: 'attack',
        label: 'Attack',
        detail: prey ? `${creatureName(prey)} · ${this.orders.damageAgainst(it, prey).toFixed(1)} dmg${wait > 0 ? ` · ${wait.toFixed(1)} s` : ''}` : 'No wild creature in reach',
        icon: 'Attack',
        enabled: !!prey && wait <= 0,
      },
    ];
    for (const a of this.abilities.list(it)) {
      const why = this.abilities.block(it, a.Id);
      out.push({ id: a.Id, label: a.DisplayName, detail: why || this.abilities.detail(a, it), icon: a.Icon, enabled: !why });
    }
    return out;
  }

  private spiritBodyAct(it: Interactable, id: string): string {
    if (id !== 'attack') return this.useAbility(it, id as AbilityId);
    const prey = this.spiritPrey(it);
    if (!prey) return 'No wild creature in reach';
    this.playerFocus.mark(prey);
    if (this.orders.strike(it, prey, SPIRIT_STRIKE)) this.saveNow();
    return '';
  }

  /** The nearest wild creature within Possession.ActionReach of the body she is in. */
  private spiritPrey(it: Interactable): Interactable | null {
    const [px, , pz] = it.origin();
    let best: Interactable | null = null;
    let bestD = BEAST.Possession.ActionReach;
    for (const o of this.forest.interactables) {
      if (o === it || !o.isCreatureForm() || !o.isAvailable() || o.away || o.untouchable?.() || this.bonds.isFriendly(o)) continue;
      const [ox, , oz] = o.origin();
      const d = Math.hypot(ox - px, oz - pz);
      if (d <= bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  /** "Send Spirit" on a creature card (null when she is not summoned). */
  private spiritSendAction(it: Interactable): ActionView | null {
    const s = this.spirit;
    if (!s.summoned || !it.isCreatureForm()) return null;
    const why = s.possessBlock(it, true);
    const going = s.sendTarget === it.index;
    return { actionId: SPIRIT_SEND_ACTION, label: going ? 'Spirit on her way' : 'Send Spirit', description: going ? 'She is going to take it' : 'She goes to it and possesses it', icon: 'Mana', state: why || going ? 'unavailable' : 'available', statusText: why };
  }

  /** The card of the body she is in: Take control and Release only. */
  private spiritCardActions(it: Interactable): ActionView[] {
    return [
      { actionId: SPIRIT_CONTROL_ACTION, label: 'Take control', description: `Steer the spirit in the ${spiritBodyName(it)} · no Mana`, icon: 'Animal', state: 'available', statusText: '' },
      { actionId: SPIRIT_RELEASE_ACTION, label: 'Release', description: 'The spirit leaves this body', icon: 'Close', state: 'available', statusText: '' },
      ...this.abilityButtons(it),
    ];
  }

  private spiritAction(id: string): void {
    const it = this.interaction.selection;
    if (!it) return;
    if (id === SPIRIT_RELEASE_ACTION) this.spirit.release();
    else if (id === SPIRIT_CONTROL_ACTION) {
      this.interaction.deselect();
      this.possession.startSpirit();
      return;
    } else {
      const why = this.spirit.possessBlock(it, true);
      if (why) this.toast.show(why, this.data.tuning.Interaction.ToastSeconds);
      else {
        this.spirit.sendTarget = it.index;
        this.toast.show(`The spirit goes to take the ${spiritBodyName(it)}`, this.data.tuning.Interaction.ToastSeconds);
      }
    }
    this.refreshPanel();
  }

  // ---- Spirit tap-to-act (while the player steers her)

  /** The game glue for the spirit's tap card (game/spiritTapActs.ts). */
  private makeSpiritTapHost(bodyOf: (x: Interactable) => Creature | null): SpiritTapHost {
    const T = SPIRIT.Tap;
    const pondOf = (it: Interactable) => {
      if (!it.id.startsWith('water_')) return null;
      const [ox, , oz] = it.origin();
      let best: (typeof this.ponds.ponds)[number] | null = null;
      let bestD = Infinity;
      for (const p of this.ponds.ponds) {
        const d = Math.hypot(p.x - ox, p.z - oz);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best && bestD <= best.radius + 1 ? best : null;
    };
    return {
      where: (it) => {
        const pond = pondOf(it);
        if (pond) return { x: pond.x, z: pond.z, r: pond.radius };
        const b = it.isCreatureForm() ? bodyOf(it) : null;
        if (b) return { x: b.root.position.x, z: b.root.position.z, r: 0 };
        const [x, , z] = it.origin();
        return { x, z, r: 0 };
      },
      isFriendly: (it) => this.bonds.isFriendly(it),
      feedable: (it) => this.bonds.feedable(it),
      strikeDamage: (body, prey) => this.orders.damageAgainst(body, prey),
      strikeWait: () => Math.max(0, SPIRIT_STRIKE.nextStrike - this.clock.worldTime),
      strike: (body, prey) => {
        this.playerFocus.mark(prey);
        if (this.orders.strike(body, prey, SPIRIT_STRIKE)) this.saveNow();
      },
      abilities: (body) =>
        this.abilities.list(body).map((a) => ({ id: a.Id, label: a.DisplayName, icon: a.Icon, detail: this.abilities.detail(a, body), block: this.abilities.block(body, a.Id) })),
      useAbility: (body, id) => this.useAbility(body, id as AbilityId),
      feedBlock: (it) => this.bonds.feedBlock(it, this.essence, true),
      feedDetail: (it) => this.bonds.feedDetail(it),
      feed: (it) => {
        const r = this.bonds.feed(it, this.essence, true);
        if (r.ok) {
          if (r.befriended) this.onBefriended(it);
          this.saveNow();
        }
        return r.message;
      },
      gifts: (it) => this.fruit.creatureActions(it, true).map((a) => ({ id: a.actionId, label: a.label, icon: a.icon, detail: a.description, block: a.state === 'available' ? '' : a.statusText })),
      give: (id, it) => {
        this.fruit.give(id, it, true); // writes its own toast
        return '';
      },
      commandBlock: () => (this.beast.has('beast_command') ? '' : 'Needs the Beast Command power'),
      openCommand: (it) => this.commands.openFor(it),
      collect: (it) => collectOptions(this.data, it, this.treeContext(), this.spiritCarry),
      runCollect: (o, it) => {
        const msg = collectInto(this.data, o.action, it, this.treeContext(), this.spiritCarry);
        this.saveNow();
        return msg;
      },
      carryBack: () => {
        if (this.spiritCarry.total <= 0) return null;
        const trunk = this.forest.sapling.trunk;
        const job: AutoJob = { verb: DROP_OFF_VERB, label: 'the trunk', where: () => ({ x: trunk[0], z: trunk[2], r: 0 }), reach: T.DepositReach, run: () => this.spiritDeposit() };
        return job;
      },
      pond: (it) => {
        const p = pondOf(it);
        return p ? { essence: p.essence, sip: (body, dt) => this.drinking.sipFrom(body, p, dt) } : null;
      },
      info: (it) => {
        this.closeSpiritTap();
        this.interaction.select(it);
      },
    };
  }

  /** What she carries goes into the tree's stock; returns the toast ('' when nothing was stored). */
  private spiritDeposit(): string {
    if (this.spiritCarry.total <= 0) return '';
    const got = this.spiritCarry.deposit(this.treeContext());
    if (!got.length) return 'The tree has no room for what she carries';
    const c = this.data.tuning.Interaction.HighlightColor;
    this.forest.sapling.playGainPulse(new THREE.Color(c.R, c.G, c.B));
    const gain = this.spirit.progress.onDeliver(got.reduce((n, g) => n + g.Amount, 0));
    this.saveNow();
    return `The spirit brings ${formatAmounts(this.data, got, true)} to the tree${gain > 0 ? ` · +${gain.toFixed(1)} Spirit Essence` : ''}`;
  }

  /** World time: whenever she (or the body she holds) is by the trunk with a load, it goes into the stock. */
  private spiritDropOff(): void {
    if (this.spiritCarry.total <= 0 || !this.spirit.summoned || this.spirit.faded) return;
    const me = this.spirit.position();
    const trunk = this.forest.sapling.trunk;
    if (!me || Math.hypot(me.x - trunk[0], me.z - trunk[2]) > SPIRIT.Tap.DepositReach) return;
    const msg = this.spiritDeposit();
    if (msg) this.toast.show(msg, this.data.tuning.Interaction.ToastSeconds);
  }

  /** A tap while steering her: the creature / object / fruit under it opens her action card. */
  private spiritTapAt(x: number, y: number): void {
    const r = this.canvas.getBoundingClientRect();
    const input = this.data.tuning.Input;
    const hit = pickAtScreen(this.camera, x, y, r.width, r.height, this.forest.interactables, input.SelectionMaxDistance / 100, input.SelectionSweepRadius / 100);
    const hitDistance = hit ? new THREE.Vector3(...hit.focusPoint()).distanceTo(this.camera.position) : Infinity;
    const fruit = this.fruit.pick(x, y, r.width, r.height);
    if (fruit && fruit.target.kind !== 'bloom' && fruit.distance <= hitDistance) this.spiritTapTarget = { fruit: fruit.target };
    else if (hit) this.spiritTapTarget = { it: hit };
    else {
      this.closeSpiritTap();
      return;
    }
    this.renderSpiritTap(true);
  }

  private closeSpiritTap(): void {
    this.spiritTapTarget = null;
    this.spiritTapCard.close();
  }

  /** The options for the tapped fruit: Eat (in a body) and Info. */
  private spiritFruitOptions(t: FruitTarget): TapOption[] {
    const T = SPIRIT.Tap;
    const body = this.spirit.hostIt();
    const where = () => {
      if (!this.fruit.actions.alive(t)) return null;
      const p = this.fruit.actions.position(t);
      return { x: p.x, z: p.z, r: 0 };
    };
    const label = t.kind === 'ground' ? 'the fruit on the ground' : 'the fruit';
    return [
      {
        id: 'eat',
        label: 'Eat',
        icon: 'Harvest',
        detail: 'Heals the body she is in',
        block: body ? '' : 'Only in a body: her spirit body does not eat',
        reach: T.EatReach,
        job: () => ({
          verb: 'Eat',
          label,
          where,
          reach: T.EatReach,
          run: () => {
            const b = this.spirit.hostIt();
            const p = where();
            if (!b || !p) return 'Nothing to eat';
            const src = this.fruit.feeding.nearestFor(b, p.x, p.z, T.EatReach);
            if (!src) return 'The body cannot reach that fruit';
            this.fruit.feeding.eat(b, src);
            return '';
          },
        }),
      },
      {
        id: 'info',
        label: 'Info',
        icon: 'Inspect',
        detail: 'Open its card',
        block: '',
        reach: 0,
        job: () => {
          this.closeSpiritTap();
          this.fruit.open(t);
          return null;
        },
      },
    ];
  }

  private spiritTapOptions(): { title: string; options: TapOption[]; where: { x: number; z: number; r: number } | null } | null {
    const tg = this.spiritTapTarget;
    if (!tg) return null;
    if ('fruit' in tg) {
      if (!this.fruit.actions.alive(tg.fruit)) return null;
      const p = this.fruit.actions.position(tg.fruit);
      return { title: 'Spirit → Fruit', options: this.spiritFruitOptions(tg.fruit), where: { x: p.x, z: p.z, r: 0 } };
    }
    const it = tg.it;
    if (!it.isAvailable()) return null;
    return { title: `Spirit → ${targetName(it)}`, options: spiritTapOptions(this.spirit, SPIRIT.Tap, this.spiritTapHost, it), where: this.spiritTapHost.where(it) };
  }

  /** Opens / refreshes her tap card (distances and costs change while it is open). */
  private renderSpiritTap(open = false): void {
    if (!this.spiritTapTarget) return;
    if (!this.possession.steeringSpirit) {
      this.closeSpiritTap();
      return;
    }
    const v = this.spiritTapOptions();
    const me = this.spirit.position();
    if (!v || !me) {
      this.closeSpiritTap();
      return;
    }
    const d = v.where ? Math.max(0, Math.hypot(v.where.x - me.x, v.where.z - me.z) - v.where.r) : Infinity;
    const load = this.spiritCarry.list();
    const carry = load.length ? ` · carrying ${formatAmounts(this.data, load, false)}` : '';
    const line = `${Number.isFinite(d) ? `${d.toFixed(1)} m away` : 'Not in reach'}${carry}`;
    const actions = v.options.map((o) => {
      let detail = o.block || o.detail;
      if (!o.block && o.reach > 0) detail = `${d <= this.spiritAuto.arriveAt(o.reach) ? 'In reach' : `Go ${Math.max(0, d - this.spiritAuto.arriveAt(o.reach)).toFixed(1)} m`}${o.detail ? ` · ${o.detail}` : ''}`;
      return { id: o.id, label: o.label, detail, icon: o.icon, enabled: !o.block };
    });
    if (open) this.spiritTapCard.open(v.title, line, actions, 'Nothing she can do here');
    else this.spiritTapCard.render(line, actions, 'Nothing she can do here');
  }

  private spiritTapPick(id: string): void {
    const o = this.spiritTapOptions()?.options.find((x) => x.id === id);
    if (!o) return;
    if (o.block) {
      this.toast.show(o.block, this.data.tuning.Interaction.ToastSeconds);
      return;
    }
    const job = o.job();
    if (!job) return;
    this.closeSpiritTap();
    this.spiritAuto.start(job);
  }

  /** A creature just became friendly (essence or fruit). */
  private onBefriended(it: Interactable): void {
    this.momentFx.moment('befriend', at(it));
    questBus.emit({ type: 'befriend' });
    if (this.beast.noteFriendly()) for (const p of this.beast.t.Powers) this.toast.queue(`New power revealed: ${p.Name} — see Tree Status › Skills`, this.data.tuning.Interaction.ToastSeconds * 1.5);
  }

  /** Toasts each newly revealed skill (after the current message) and refreshes the Skills tab. */
  /** Announces evolution paths whose reveal conditions were just reached (once each). */
  private announcePaths(): void {
    let any = false;
    for (const p of SPECIES.Paths) {
      if (!p.Enabled || this.revealedPaths.has(p.Id) || !this.species.pathRevealed(p)) continue;
      this.revealedPaths.add(p.Id);
      any = true;
      if (!this.restoring) this.toast.queue(`Evolution path revealed: ${p.Name} — see Tree Status › Evolution`, this.data.tuning.Interaction.ToastSeconds * 1.5);
    }
    if (any && this.statusPanel?.isOpen) this.statusPanel.refresh();
  }

  /** Species-only perk: the species' value plus the mutations'. */
  private perk(id: PerkId): number {
    return this.species.perk(id) + this.mutations.perk(id);
  }

  /** Announces mutations whose reveal conditions were just reached (once each). */
  private announceMutations(): void {
    const found = this.mutations.newlyDiscovered();
    if (!found.length) return;
    if (!this.restoring) for (const m of found) this.toast.queue(`Mutation discovered: ${m.Name} (${m.Rarity} ${m.Category}) — see Tree Status › Evolution`, this.data.tuning.Interaction.ToastSeconds * 1.5);
    if (this.statusPanel?.isOpen) this.statusPanel.refresh();
  }

  /** Buys a discovered mutation on the Evolution tab. */
  private takeMutation(id: string): void {
    const secs = this.data.tuning.Interaction.ToastSeconds;
    const m = this.mutations.def(id);
    const price = m ? this.mutations.evolutionPrice(m) : 0;
    const r = this.mutations.take(id);
    if (r === 'ok' && m) {
      this.toast.show(`Mutation: ${m.Name} · Evolution -${formatPoints(price)}`, secs * 1.5);
      const hl = this.data.tuning.Interaction.HighlightColor;
      this.forest.sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
      this.updateForm(); // only mutations with a look change the form
      this.saveNow();
    } else if (r === 'evolution') this.toast.show('Not enough Evolution for this mutation', secs);
    else if (r === 'materials') this.toast.show('Not enough materials for this mutation', secs);
    else if (r === 'hidden') this.toast.show('That mutation is not discovered yet', secs);
    else if (r === 'owned') this.toast.show('Your tree already has that mutation', secs);
    else this.toast.show('That mutation cannot be taken now', secs);
    this.statusPanel.refresh();
    this.evoScreen.refresh();
  }

  /** The form the tree's Tier, species and mutations give it. */
  private currentForm(): TreeForm {
    return computeForm(FORM, this.data.tuning.World, this.rank.tier, this.species.chosen, this.mutations.list);
  }

  /** The form the tree would have with a tried-on species / mutation (evolution screen preview). */
  private previewForm(r: PreviewRequest | null): TreeForm {
    let c: FormCandidate = null;
    if (r && 'species' in r) {
      const d = SPECIES.Species.find((x) => x.Id === r.species);
      if (d) c = { species: d };
    } else if (r) {
      const d = this.mutations.def(r.mutation);
      if (d) c = { mutation: d };
    }
    return formWith(FORM, this.data.tuning.World, this.rank.tier, this.species.chosen, this.mutations.list, c);
  }

  /** Queues the transformation cinematic if the tree's form changed. */
  private updateForm(): void {
    this.formView.change(this.currentForm());
  }

  /** The cinematic may start: nothing open, not steering a limb or a creature. */
  private canPlayCinematic(): boolean {
    const open = this.settingsPanel.isOpen || this.statusPanel.isOpen || this.evoScreen.isOpen || this.rebirthDialog.isOpen || this.essencePanel.isOpen || this.spiritCard.isOpen || this.humanCard.isOpen || this.spiritMenu.isOpen || this.limbs.modalOpen || this.commandMenu.isOpen || this.skillMenu.isOpen || !!this.monsterScreen?.isOpen;
    return !open && this.limbs.mode === 'tree' && !this.possession.active;
  }

  private showTransformation(info: FormChangeInfo): void {
    const sp = this.species.current;
    const title = `Your tree transforms · Tier ${this.rank.tier}${sp ? ` · ${sp.Name}` : ''}`;
    const m = (cm: number) => (cm / 100).toFixed(1);
    const storage = FORM.StoragePerTier[Math.min(info.to.tier, FORM.StoragePerTier.length - 1)];
    const detail = `Height ${m(info.from.heightCm)} → ${m(info.to.heightCm)} m · Trunk ${(info.from.trunkRadiusCm * 2).toFixed(0)} → ${(info.to.trunkRadiusCm * 2).toFixed(0)} cm wide · Storage +${storage}`;
    this.cinematicBar.show(title, detail);
  }

  /** Picks a species on the Evolution tab (an open Tier 1 / Tier 2 pick). */
  private chooseSpecies(id: string): boolean {
    const secs = this.data.tuning.Interaction.ToastSeconds;
    const r = this.species.choose(id, this.rank.tier);
    const d = SPECIES.Species.find((s) => s.Id === id);
    if (r === 'ok' && d) {
      const skills = (d.Skills ?? []).map((g) => this.speciesSkills.def(g.Id).Name);
      this.toast.show(`Your tree evolves: ${d.Name}${skills.length ? ` · skill: ${skills.join(', ')} (bottom-left)` : ''}`, secs * 1.5);
      const hl = this.data.tuning.Interaction.HighlightColor;
      this.forest.sapling.playGainPulse(new THREE.Color(hl.R, hl.G, hl.B));
      if (!this.formView.change(this.currentForm())) this.evoGlow.play(this.forest.sapling.heightM); // a form change glows when its cinematic starts
      this.saveNow();
    } else if (r === 'evolution') this.toast.show('Not enough Evolution for this species', secs);
    else if (r === 'materials') this.toast.show('Not enough materials for this species', secs);
    else if (r === 'closed') this.toast.show('No species pick is open — the next one comes with a breakthrough', secs);
    else this.toast.show('That species cannot be chosen', secs);
    this.statusPanel.refresh();
    this.evoScreen.refresh();
    return r === 'ok';
  }

  private announceReveals(ids: SkillId[]): void {
    const secs = this.data.tuning.Interaction.ToastSeconds * 1.5;
    for (const id of ids) this.toast.queue(`New skill revealed: ${this.skills.def(id).Name} — see Tree Status › Skills`, secs);
    if (ids.length) {
      this.saveNow();
      if (this.statusPanel?.isOpen) this.statusPanel.refresh();
    }
  }

  /** Buys a revealed skill with Evolution (Skills tab, outside a breakthrough). */
  private learnSkill(id: SkillId): void {
    const d = this.skills.def(id);
    const r = this.rank.learn(id, this.evolution);
    const secs = this.data.tuning.Interaction.ToastSeconds;
    if (r === 'ok') {
      this.toast.show(`Learned ${d.Name} · Evolution -${formatPoints(d.EvolutionCost)} — use it from the bottom-left buttons`, secs);
      this.saveNow();
    } else if (r === 'points') this.toast.show(`Needs ${formatPoints(d.EvolutionCost)} Evolution (you have ${formatPoints(this.evolution.points)})`, secs);
    this.statusPanel.refresh();
  }

  /** Buys a beast power with Evolution (Skills tab). */
  private learnPower(id: PowerId): void {
    const d = this.beast.def(id);
    const r = this.beast.learn(id, this.evolution);
    const secs = this.data.tuning.Interaction.ToastSeconds;
    if (r === 'ok') {
      this.toast.show(`Learned ${d.Name} · Evolution -${formatPoints(d.EvolutionCost)}`, secs);
      this.saveNow();
    } else if (r === 'locked') this.toast.show('Befriend a creature first', secs);
    else if (r === 'points') this.toast.show(`Needs ${formatPoints(d.EvolutionCost)} Evolution (you have ${formatPoints(this.evolution.points)})`, secs);
    this.statusPanel.refresh();
  }

  /** Mana Sense's toggle button on the skill bar (only once learned). */
  private senseBarView(): BarSkill[] {
    if (!this.manaSense.learned) return [];
    const on = this.manaSense.active;
    return [{ def: { Id: 'mana_sense', Name: 'Mana Sense', Icon: 'Mana', Cost: 0, CostResource: 'Mana' }, cooldown: 0, active: 0, blocked: '', stateText: on ? `On · ${this.manaSense.range().toFixed(0)} m` : 'Off · tap to read', on }];
  }

  private useSkill(id: string): void {
    if (id === 'mana_sense') {
      this.toast.show(this.manaSense.toggle(), this.data.tuning.Interaction.ToastSeconds);
      this.saveNow();
      return;
    }
    const limb = this.limbs.controlled;
    if (this.speciesSkills.isSkill(id)) {
      const origin = this.limbs.controlling && limb ? tipOrigin(limb) : undefined;
      const r = this.speciesSkills.use(id, origin);
      this.toast.show(r.message, this.data.tuning.Interaction.ToastSeconds);
      if (!r.ok) return;
      questBus.emit({ type: 'skill' });
      const d = this.speciesSkills.def(id);
      const tip = origin ? limb!.tip() : undefined;
      const tr = this.forest.sapling.trunk;
      const from = tip ?? (d.Damage > 0 ? { x: tr[0], y: this.forest.ground(tr[0], tr[2]), z: tr[2] } : this.forest.sapling.crownWorld());
      this.treeFx.skill(id, from, null);
      for (const it of r.hit) {
        const p = it.focusPoint();
        this.treeFx.skill(id, { x: p[0], y: p[1], z: p[2] }, null);
        if (d.Damage > 0) {
          this.limbs.groundDamage.strike(p[0], p[2]); // the hit tears up the ground (phase D)
          this.limbs.scenery.strike(p[0], p[1], p[2]); // and breaks trees and rocks there (phase E)
        }
      }
      if (this.interaction.selection && !this.interaction.selection.isAvailable()) this.interaction.deselect();
      return;
    }
    this.useTierSkill(id as SkillId);
  }

  /** A Tier skill: Razor Leaves needs a target; while controlling, skills fire from the tip. */
  private useTierSkill(id: SkillId): void {
    const limb = this.limbs.controlled;
    if (!this.limbs.controlling || !limb) {
      this.fireSkill(id, this.interaction.selection);
      return;
    }
    // Controlling: skills fire from the tip; Razor Leaves grows into range of the tapped creature.
    if (id !== 'razor_leaves') {
      this.fireSkill(id, null, tipOrigin(limb));
      return;
    }
    const target = this.limbs.tapAct.creatureTarget();
    const plan = target && razorPlan(this.skills, this.treeContext(), limb, target);
    if (!target || !plan) this.toast.show(`${this.skills.def(id).Name}: Tap a creature first`, this.data.tuning.Interaction.ToastSeconds);
    else this.limbs.tapAct.startPlan(plan, target);
  }

  /** Uses a skill on a target (the selection, or a tapped creature while controlling) from origin. */
  private fireSkill(id: SkillId, target: Interactable | null, origin?: [number, number]): void {
    const r = this.skills.use(id, this.treeContext(), target, origin);
    this.toast.show(r.message, this.data.tuning.Interaction.ToastSeconds);
    if (r.ok) {
      questBus.emit({ type: 'skill' });
      // Cast from the controlled tip, or from the crown.
      const tip = origin ? this.limbs.controlled?.tip() : undefined;
      const from = tip ?? this.forest.sapling.crownWorld();
      const p = target?.focusPoint();
      this.treeFx.skill(id, from, p ? { x: p[0], y: p[1], z: p[2] } : null);
      if (p && id === 'razor_leaves') {
        this.limbs.groundDamage.strike(p[0], p[2]); // the slash tears up the ground (phase D)
        this.limbs.scenery.strike(p[0], p[1], p[2]); // and breaks trees and rocks there (phase E)
      }
    }
    if (!r.ok || !target || origin) return;
    if (!target.isAvailable()) this.interaction.deselect();
    else this.refreshPanel();
  }

  /** Withering starts / ends with the lifespan cap; the skill bar and rank line follow the state. */
  private updateRank(): void {
    const life = this.life();
    if (life.withered !== this.withered) {
      this.withered = life.withered;
      this.upgrades.notifyChanged();
      if (this.withered && !life.dead) this.toast.show('Your lifespan is spent — the tree withers. Break through to live on.', this.data.tuning.Interaction.ToastSeconds * 1.5);
    }
    const c = this.clock;
    this.skills.tick(c.realTime, c.worldTime);
    this.speciesSkills.tick(c.realTime);
    const lifeText = life.withered ? `Withering · dies in ${life.graceLeft.toFixed(1)} yrs` : `Life ${formatLife(life)}`;
    const speciesOpen = this.species.pending(this.rank.tier);
    const pick = this.rank.choosing ? 'choose a skill ›' : speciesOpen ? 'choose a species ›' : lifeText;
    this.clockPanel.setRank(`Tier ${this.rank.tier} · ${pick}`, life.withered || life.warning || this.rank.choosing || speciesOpen);
    const show = (this.rank.skills.length + this.speciesSkills.granted.length > 0 || this.manaSense.learned) && !this.statusPanel.isOpen && !this.evoScreen.isOpen && !this.settingsPanel.isOpen && !this.rebirthDialog.isOpen && !this.essencePanel.isOpen && !this.spiritCard.isOpen && !this.humanCard.isOpen && !this.spiritMenu.isOpen && !this.commandMenu.isOpen && !this.skillMenu.isOpen && !this.monsterScreen.isOpen;
    this.skillBar.show(show);
    const limb = this.limbs.controlled;
    if (show && this.limbs.controlling && limb) {
      this.skillBar.place(this.skillBarX, this.limbs.joystickTop - HudMetrics.gap);
      const target = this.limbs.tapAct.creatureTarget();
      this.skillBar.update([...this.skills.views(this.treeContext(), target && target.kind === 'surface' ? target.it : null, tipOrigin(limb), true), ...this.speciesSkills.views(tipOrigin(limb)), ...this.senseBarView()]);
    } else if (show) {
      this.skillBar.place(this.skillBarX, this.skillBarBottom);
      this.skillBar.update([...this.skills.views(this.treeContext(), this.interaction.selection), ...this.speciesSkills.views(), ...this.senseBarView()]);
    }
    if (life.dead && !this.dead) {
      this.dead = true;
      this.statusPanel.close();
      if (this.settingsPanel.isOpen) this.settingsPanel.close();
      this.limbs.exitControl();
      this.interaction.deselect();
      this.openRebirth(true);
    }
  }

  /** Metres of root / branch grown since the last frame, reported to the quests in small steps. */
  private trackGrowth(): void {
    for (const kind of ['root', 'branch'] as const) {
      const total = this.limbs.network.ofKind(kind).reduce((s, l) => s + l.length, 0);
      const d = total - this.grown[kind];
      this.grown[kind] = total;
      if (d <= 0) continue; // pruning or withering does not count against quests
      this.grownPending[kind] += d;
      if (this.grownPending[kind] >= QUESTS.GrowReportMetres) {
        questBus.emit({ type: 'grow', kind, metres: this.grownPending[kind] });
        this.grownPending[kind] = 0;
      }
    }
  }

  private openRebirth(forced: boolean): void {
    this.touch.reset();
    if (this.statusSlow < 0) {
      const t = this.data.tuning.Time;
      this.statusSlow = this.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    }
    const opts = this.rebirths.options(this.evolution.points, this.rank.skills, (id) => this.skills.def(id).Name);
    this.rebirthDialog.open(
      forced,
      opts,
      'A new life starts as a young sapling: Tier, upgrades, roots and branches, stored resources and age reset. The forest, the day count and your quests carry on.',
    );
  }

  /** Writes the new life's save and reloads (the world rebuilds from it, like a quality change). */
  private rebirth(choice: RebirthChoice): void {
    const next = rebornSave(RANK, this.buildSave(), choice);
    this.saveDisabled = true; // keep pagehide from overwriting the new life with the old one
    writeGame(next);
    location.reload();
  }

  private tapAt(x: number, y: number): void {
    const r = this.canvas.getBoundingClientRect();
    const input = this.data.tuning.Input;
    if (this.devSpawn) {
      const spot = groundAtScreen(this.camera, x, y, r.width, r.height, (gx, gz) => this.forest.ground(gx, gz), input.SelectionMaxDistance / 100);
      if (spot) this.toast.show(this.placeSpawn(this.devSpawn.kind, this.devSpawn.level, spot.x, spot.z), this.data.tuning.Interaction.ToastSeconds);
      else this.toast.show('Tap on the ground to place it', this.data.tuning.Interaction.ToastSeconds);
      if (spot) this.devSpawn = null;
      return;
    }
    const pick = () => pickAtScreen(this.camera, x, y, r.width, r.height, this.forest.interactables, input.SelectionMaxDistance / 100, input.SelectionSweepRadius / 100);
    // Step 6a: the tap picks the spot / object for an order instead of selecting it.
    if (this.commands.targeting && this.commands.tap(pick, () => groundAtScreen(this.camera, x, y, r.width, r.height, (gx, gz) => this.forest.ground(gx, gz), input.SelectionMaxDistance / 100))) return;
    const hit = pick();
    // The Spirit Servant's own body (not a body she holds: that is a creature and picks as one).
    const her = this.spiritTapDistance(x, y, r.width, r.height);
    if (her < (hit ? new THREE.Vector3(...hit.focusPoint()).distanceTo(this.camera.position) : Infinity)) {
      this.interaction.deselect();
      this.limbs.deselect();
      this.fruit.close();
      this.spiritCard.open();
      return;
    }
    const limb = this.limbs.pickAt(x, y, r.width, r.height);
    const hitDistance = hit ? new THREE.Vector3(...hit.focusPoint()).distanceTo(this.camera.position) : Infinity;
    const fruit = this.fruit.pick(x, y, r.width, r.height);
    this.fruit.close();
    // Fruit hangs on its branch: a tap within its small pick radius means the fruit, not the branch.
    if (fruit && fruit.distance <= hitDistance) {
      this.interaction.deselect();
      this.limbs.deselect();
      this.fruit.open(fruit.target);
    } else if (limb && limb.distance < hitDistance) this.limbs.select(limb.limb);
    else if (hit) this.interaction.select(hit);
    else {
      this.interaction.deselect();
      this.limbs.deselect();
    }
  }

  /** Distance from the camera to her own body when a tap's ray passes within Care.TapRadius of it; else Infinity. */
  private spiritTapDistance(x: number, y: number, w: number, h: number): number {
    const s = this.spirit;
    if (!s?.summoned || s.faded || s.host >= 0 || s.controlled || !this.spiritBody.loaded) return Infinity;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
    const c = this.spiritBody.focus(new THREE.Vector3());
    const d = ray.ray.distanceToPoint(c);
    const along = c.clone().sub(ray.ray.origin).dot(ray.ray.direction);
    return d <= SPIRIT.Care.TapRadius && along > 0 ? along : Infinity;
  }

  /** Connected underground phase 4: every dug part near the camera seen through the ground (HUD button / X key). */
  private toggleXray(): void {
    const x = this.limbs.visuals.xray;
    x.on = !x.on;
    this.hud.xrayButton.classList.toggle('on', x.on);
    this.hud.xrayButton.setAttribute('aria-pressed', String(x.on));
    this.toast.show(x.on ? `X-ray on · dug spaces within ${XrayLook.radius} m show through the ground` : 'X-ray off', this.data.tuning.Interaction.ToastSeconds);
  }

  private toggleView(): void {
    this.rig.toggleMode();
    this.hud.viewButton.classList.toggle('on', this.rig.mode === 'canopy');
  }

  private openSettings(): void {
    if (this.settingsPanel.isOpen) return;
    this.devSpawn = null;
    this.devTarget = this.interaction.selection;
    this.touch.reset();
    const t = this.data.tuning.Time;
    this.settingsSlow = this.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    this.settingsPanel.open(this.settings);
  }

  private openStatus(tab: 'status' | 'quests' = 'status'): void {
    if (this.statusPanel.isOpen || this.settingsPanel.isOpen || this.limbs.controlling) return;
    this.touch.reset();
    this.interaction.deselect();
    const t = this.data.tuning.Time;
    this.statusSlow = this.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    this.statusPanel.open(tab);
  }

  /** Tree Status → the evolution screen (closes the sheet first; the screen slows time itself). */
  private switchToEvolution(): void {
    this.statusPanel.close();
    this.openEvolution();
  }

  /** The Tree Status sheet opened from a root / branch / vine: its card is the first tab (also while steering it). */
  private openLimbMenu(label: string): void {
    this.statusPanel.setLimbTab(label);
    if (this.statusPanel.isOpen) {
      this.statusPanel.show('limb');
      return;
    }
    this.touch.reset();
    const t = this.data.tuning.Time;
    this.statusSlow = this.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    this.statusPanel.open('limb');
  }

  /** The limb was let go (closed, removed, controlled): its tab goes; the sheet closes if it was showing it. */
  private closeLimbMenu(): void {
    if (this.statusPanel.isOpen && this.statusPanel.tab === 'limb') this.statusPanel.close();
    else this.statusPanel.setLimbTab(null);
  }

  private openEvolution(): void {
    if (this.evoScreen.isOpen || this.settingsPanel.isOpen) return;
    this.touch.reset();
    this.interaction.deselect();
    const t = this.data.tuning.Time;
    this.evoSlow = this.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    this.evoScreen.open();
  }

  private closeEvolution(): void {
    if (this.evoSlow >= 0) this.clock.timeScale.release(this.evoSlow);
    this.evoSlow = -1;
  }

  private closeStatus(): void {
    if (this.statusSlow >= 0) this.clock.timeScale.release(this.statusSlow);
    this.statusSlow = -1;
    this.statusPanel.setLimbTab(null);
    this.limbs?.menuClosed();
  }

  private closeSettings(): void {
    if (this.settingsSlow >= 0) this.clock.timeScale.release(this.settingsSlow);
    this.settingsSlow = -1;
    writeSettings(this.settings);
  }

  private refreshPanel(): void {
    const target = this.interaction.selection;
    if (target) this.panel.refresh(target, this.treeContext(), this.interaction.showDetails);
  }

  private monsterRowX = 0;
  private monsterRowW = 0;
  private monsterRowTop = 0; // where the spirit row sits
  /** The Monsters row: under the spirit row, or in its place while she is not summoned. */
  private placeMonsterRow(): void {
    const spiritShown = this.spiritCard.button.style.display !== 'none';
    const monsterTop = this.monsterRowTop + (spiritShown ? NET_BUTTON_H + HudMetrics.gap : 0);
    this.monsterScreen.place(this.monsterRowX, monsterTop, this.monsterRowW);
    // the villager row: under the Monsters row (or in its place while there are none)
    const monstersShown = this.monsterScreen.button.style.display !== 'none';
    this.humanCard.place(this.monsterRowX, monsterTop + (monstersShown ? NET_BUTTON_H + HudMetrics.gap : 0), this.monsterRowW);
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.gfx.resize(w, h);
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.hud.resize(w, h);
    this.hud.placeStatic(this.resourcePanel.element, this.toast);
    const r = this.hud.layout.resourcePanel;
    this.spiritHud.place(r.x, r.y, r.w);
    this.clockPanel.place(r.x, r.y + r.h + HudMetrics.gap, r.w);
    const clockBottom = r.y + r.h + HudMetrics.gap + this.clockPanel.element.offsetHeight;
    this.limbs.layout(clockBottom);
    this.possession.layout();
    this.placeItemsUi();
    const essenceTop = clockBottom + HudMetrics.gap + NET_BUTTON_H + HudMetrics.gap;
    this.essencePanel.place(r.x, essenceTop, r.w); // under Roots & Branches
    this.spiritCard.place(r.x, essenceTop + NET_BUTTON_H + HudMetrics.gap, r.w); // under Life Essence (same row height)
    this.monsterRowX = r.x;
    this.monsterRowW = r.w;
    this.monsterRowTop = essenceTop + NET_BUTTON_H + HudMetrics.gap;
    this.placeMonsterRow();
    const L = this.hud.layout;
    this.skillBarX = r.x;
    this.skillBarBottom = L.safe.y + L.safe.h - HudMetrics.margin;
    this.skillBar.place(this.skillBarX, this.skillBarBottom);
    this.questPopup.place(L.safe);
    this.areaBanner.place(L.safe);
    this.bulletBadge?.place(L.safe);
  }

  // ---- Save
  private buildSave(): GameSave {
    const objects: GameSave['objects'] = {};
    const creatures: GameSave['creatures'] = {};
    this.forest.interactables.forEach((it, i) => {
      objects[it.index] = it.toSave();
      const prop = this.forest.props[i];
      if (prop instanceof Creature) creatures[it.index] = prop.toCreatureSave();
    });
    const resources: GameSave['resources'] = {};
    for (const id of RESOURCE_IDS) resources[id] = this.resources.get(id);
    return {
      version: 1,
      layout: this.forest.layoutSignature,
      savedAt: Date.now(),
      resources,
      abilities: this.progress.list(),
      objects,
      creatures,
      camera: this.rig.state,
      evolution: this.evolution.points,
      daySeconds: this.dayClock.seconds,
      upgrades: this.upgrades.toSave(),
      growth: this.limbs.toSave(),
      rank: this.rank.toSave(),
      quests: this.quests.toSave(),
      rebirth: this.rebirths.toSave(),
      essence: this.essence.toSave(),
      bonds: this.bonds.toSave(),
      ponds: this.ponds.toSave(),
      drinking: this.drinking.toSave(),
      beast: this.beast.toSave(),
      reveal: this.reveal.toSave(),
      orders: this.orders.toSave(),
      autoFight: this.orders.autoFightSave(),
      fruit: this.fruit.toSave(),
      seeds: this.seeds.toSave(),
      fallen: this.fallen.toSave(),
      energy: this.energy.toSave(),
      skills: this.skillTree.toSave(),
      species: this.species.toSave(),
      materials: this.materials.toSave(),
      record: this.record.toSave(),
      mutations: this.mutations.toSave(),
      spirit: this.spirit.toSave(),
      human: this.human.toSave(),
      role: this.role.toSave(),
      player: this.player.toSave(),
      playerItems: { inv: this.playerItems.inv.toSave(), world: this.playerItems.world.toSave() },
      worldScene: this.scenes.toSave(),
      areaLife: this.areaBosses.toSave(),
      bossRaids: this.bossRaids.toSave(),
      bossRule: this.bossRule.toSave(),
      spiritEyes: this.spiritEyes.toSave(),
      manaSense: this.manaSense.toSave(),
    };
  }

  saveNow(): void {
    if (this.saveDisabled || !this.running) return;
    writeGame(this.buildSave());
  }

  private loadSave(): void {
    this.reveal.update(); // skills shown from the start are not news
    const s = loadGame(this.forest.layoutSignature);
    if (!s) {
      this.areaBosses.start();
      this.quests.begin();
      return;
    }
    this.rebirths.restore(s.rebirth); // before upgrades: Legacy bonuses raise capacities too
    this.essence.restore(s.essence); // before resources: spirit fruit gifts raise capacities too
    this.bonds.restore(s.bonds);
    this.ponds.restore(s.ponds);
    this.drinking.restore(s.drinking);
    this.beast.restore(s.beast); // before the rank: unlearned powers count as breakthrough picks
    if (this.bonds.friendlyCount > 0) this.beast.noteFriendly(); // saves from before Step 6
    this.reveal.restore(s.reveal); // before the rank: only revealed skills can stay on offer
    this.restoring = true;
    this.rank.restore(s.rank); // before resources: Tier bonuses raise capacities too
    this.record.restore(s.record);
    this.materials.restore(s.materials);
    this.species.restore(s.species); // before resources: species bonuses raise capacities too
    this.announcePaths(); // paths revealed in an earlier session are not news
    this.mutations.restore(s.mutations); // after the species (path requirements); also marks known discoveries
    this.restoring = false;
    this.reveal.update(); // rules already met (old saves) are revealed quietly
    this.upgrades.restore(s.upgrades); // before resources: Heartwood raises the capacities they fill
    this.resources.restore(s.resources ?? {});
    if (Array.isArray(s.abilities)) this.progress.setUnlocked(s.abilities);
    this.forest.interactables.forEach((it, i) => {
      const o = s.objects[it.index];
      if (o) it.restore(o);
      const prop = this.forest.props[i];
      const c = s.creatures?.[it.index];
      if (c && prop instanceof Creature) prop.restoreCreature(c);
    });
    this.areaBosses.restore(s.areaLife); // after the objects: which slots are alive comes from them
    this.bossRaids.restore(s.bossRaids);
    this.spiritEyes.restore(s.spiritEyes);
    this.manaSense.restore(s.manaSense);
    this.bossRule.restore(s.bossRule); // after the area bosses: the homes of the areas' animals are theirs
    if (s.camera) this.rig.restore(s.camera);
    if (typeof s.evolution === 'number') this.evolution.restore(s.evolution);
    if (typeof s.daySeconds === 'number') this.dayClock.restore(s.daySeconds);
    this.limbs.restore(s.growth);
    this.orders.restore(s.orders); // after the objects: an adventurer is hidden again
    this.orders.restoreAutoFight(s.autoFight);
    this.fruit.restore(s.fruit);
    this.seeds.restore(s.seeds);
    this.skillTree.restore(s.skills); // before energy: Stamina / Mana points raise the pools
    this.energy.restore(s.energy);
    this.fallen.restore(s.fallen); // after the objects: bodies are held again from here
    this.spirit.restore(s.spirit); // after the objects: the body she is in must be there
    this.human.restore(s.human);
    this.role.restore(s.role);
    this.player.restore(s.player);
    this.playerItems.inv.restore(s.playerItems?.inv);
    this.playerItems.world.restore(s.playerItems?.world);
    this.scenes.restore(s.worldScene);
    this.placePlayerBody();
    if (this.spirit.summoned) this.spiritBody.load();
    this.upgrades.notifyChanged(); // grown helper trees add regen
    if (!this.quests.restore(s.quests)) this.quests.begin();
    if (s.rebirth?.pending) {
      // First load of a new life: announce it once and let the quests count it.
      const t = this.data.tuning.Interaction;
      this.toast.show(`Reborn · life ${this.rebirths.count + 1} · Legacy ${this.rebirths.legacy}`, t.ToastSeconds * 1.5);
      questBus.emit({ type: 'rebirth' });
    }
    this.hud.viewButton.classList.toggle('on', this.rig.mode === 'canopy');
    this.resourcePanel.snap();
  }

  /** World time: moves the sun / moon and pays the daily Evolution points at each dawn. */
  private advanceDay(worldDt: number): void {
    const dawns = this.dayClock.advance(worldDt);
    if (dawns > 0) {
      const ev = this.data.tuning.Evolution;
      const gained = dawns * ev.PointsPerDay;
      this.evolution.add(gained, 'dawn');
      this.toast.show(`Sunrise · Day ${this.dayClock.dayNumber} · Evolution +${formatPoints(gained)}`, ev.NoticeSeconds);
      for (let i = 0; i < dawns; i++) questBus.emit({ type: 'dawn' });
      this.quests.rollDailies();
    }
    this.lighting.apply(this.dayClock.daylight());
    this.twilight.apply(this.dayClock.daylight());
  }

  // ---- Dev tab (Settings › Dev): the game side of game/devTools.ts
  /** Waiting for a tap on the ground to place a spawned object. */
  private devSpawn: { kind: string; level: number } | null = null;
  /** What was selected when Settings opened (the selection may drop while it is open). */
  private devTarget: Interactable | null = null;

  private devHost(): DevHost {
    const t = this.data.tuning;
    const day = t.DayNight.DaySeconds + t.DayNight.NightSeconds;
    const sel = () => this.devTarget;
    const creature = () => {
      const it = sel();
      return it && it.isCreatureForm() ? it : null;
    };
    const name = (id: string) => this.data.findObject(id)?.DisplayName ?? id;
    return {
      resourceNames: () => RESOURCE_IDS.map((id) => ({ id, name: this.data.resource(id).DisplayName })),
      giveResource: (id, n) => {
        const got = this.resources.add(id, n);
        return `+${formatPoints(got)} ${this.data.resource(id).DisplayName} (holds ${formatPoints(this.resources.capacity(id))})`;
      },
      fillResources: () => {
        for (const id of RESOURCE_IDS) this.resources.add(id, this.resources.capacity(id));
        return 'All resources full';
      },
      giveEvolution: (n) => {
        this.evolution.restore(this.evolution.points + n);
        return `Evolution +${formatPoints(n)} · now ${formatPoints(this.evolution.points)}`;
      },
      giveEssence: (n) => {
        const got = this.essence.add(n);
        return `Life Essence +${formatPoints(got)}${got < n ? ' (full)' : ''}`;
      },
      learnAllPowers: () => {
        this.beast.noteFriendly();
        const got = BEAST.Powers.filter((p) => this.beast.grant(p.Id)).length;
        return got ? `Learned ${got} beast power${got === 1 ? '' : 's'}` : 'Every beast power is already known';
      },
      learnAllSkills: () => {
        const all = RANK.Skills.map((k) => k.Id);
        this.reveal.restore({ ...this.reveal.toSave(), seen: all });
        this.rank.restore({ ...this.rank.toSave(), skills: all });
        return `Learned all ${all.length} tree skills`;
      },
      setTier: (n) => {
        this.rank.restore({ ...this.rank.toSave(), tier: n });
        return `Tree Tier ${this.rank.tier}${this.rank.tier !== n ? ` (highest is ${RANK.Tiers.length - 1})` : ''}`;
      },
      advanceDays: (n) => {
        this.advanceDay(n * day);
        return `Skipped ${n} day${n === 1 ? '' : 's'} · Day ${this.dayClock.dayNumber}`;
      },
      befriendSelected: () => {
        const it = creature();
        if (!it) return 'Select a living creature first, then open Settings';
        if (this.bonds.isBonded(it)) return `${creatureName(it)} is already a friend`;
        if (this.bonds.befriendNow(it)) this.onBefriended(it);
        return this.bonds.isBonded(it) ? `${creatureName(it)} is now a friend` : `${creatureName(it)} can't be befriended`;
      },
      setSelectedLevel: (n) => {
        const it = creature();
        if (!it || !it.levelDef()) return 'Select a living creature first, then open Settings';
        it.setLevel(n);
        it.heal();
        this.refreshPanel();
        return `${creatureName(it)} is now level ${n}`;
      },
      healSelected: () => {
        const it = sel();
        if (!it) return 'Select something first, then open Settings';
        it.heal();
        this.refreshPanel();
        return `${it.definition?.DisplayName ?? 'It'} healed to full`;
      },
      summonSpirit: () => {
        if (this.spirit.summoned) return 'She is already here';
        this.beast.grant('spirit_servant');
        if (!this.spirit.summoned) this.summonSpirit();
        return 'Spirit Servant summoned';
      },
      spiritLevels: (n) => {
        if (!this.spirit.summoned) return 'Summon her first';
        const before = this.spirit.level;
        this.spirit.addXp(n * SPIRIT.Level.XpPerLevel);
        return `Spirit Lv ${before} → ${this.spirit.level}`;
      },
      finishServant: () => {
        const host = this.spirit.summoned ? this.spirit.hostIt() : null;
        if (!host) return 'She is not in a body';
        if (this.spirit.servants.has(host.index)) return `The ${creatureName(host)} is already her servant`;
        this.spirit.held = servantSeconds(SPIRIT.Possess, day);
        return `The ${creatureName(host)} becomes her servant`;
      },
      spawnKinds: () =>
        [...new Set(this.forest.interactables.map((it) => it.originalId))].map((id) => ({ id, name: name(id) })).sort((a, b) => a.name.localeCompare(b.name)),
      spawn: (kind, level) => {
        this.devSpawn = { kind, level };
        this.settingsPanel.close();
        this.toast.show(`Tap the ground to place: ${name(kind)}`, DEV.Spawn.BannerSeconds);
        return '';
      },
    };
  }

  /** Takes an existing object of that kind (a gone one first, never a friend or a body in use), revives it and puts it there. */
  private placeSpawn(kind: string, level: number, x: number, z: number): string {
    const f = this.forest;
    const list: SpawnCandidate<number>[] = f.interactables.map((it, i) => {
      const p = f.props[i].root.position;
      const locked = this.bonds.isBonded(it) || this.spirit.holds(it) || this.possession.link.active?.it === it || this.interaction.selection === it;
      const remains = !!it.levelDef() && !it.isCreatureForm();
      return { item: i, kind: it.originalId, gone: !it.isAvailable() || remains, locked, x: p.x, z: p.z };
    });
    const i = pickSpawn(list, kind, x, z);
    if (i === null) return 'None of those can be moved right now';
    const it = f.interactables[i];
    const prop = f.props[i];
    const y = f.ground(x, z);
    it.devRefresh(level);
    if (prop instanceof Creature) prop.moveHome(x, y, z);
    else {
      prop.root.position.set(x, y, z);
      prop.root.updateMatrixWorld(true);
    }
    return `Placed: ${this.data.findObject(kind)?.DisplayName ?? kind}${it.levelDef() ? ` · Lv ${it.getLevel()}` : ''}`;
  }

  /** Test hook: jump the in-game clock forward (world seconds), paying dawns like normal play. */
  debugAdvanceDay(seconds: number): void {
    this.advanceDay(seconds);
  }

  /** Fight slow-mo, once per frame: who you are, your speed, blows taken, creatures going for you. Returns the
   *  multiplier on the world dt for what you steer. */
  private updateBulletTime(realTime: number): number {
    const b = this.bullet;
    const possessed = this.possession.link.active?.it ?? null;
    const hosted = this.possession.steeringSpirit ? this.spirit.hostIt() : null;
    const body = possessed ?? hosted;
    const limb = this.limbs.controlling ? this.limbs.controlled : null;
    b.playerIndex = body ? body.index : -1;
    b.playerSpeed = body ? body.stats()?.speed ?? 1 : this.possession.steeringSpirit ? this.spirit.stats().speed : limb ? limb.growFactor : 1;
    // Hurt this frame (the same body as last frame): a blow.
    const key: unknown = body ?? (this.possession.steeringSpirit ? this.spirit : limb);
    const health = body ? body.getHealth() : this.possession.steeringSpirit ? this.spirit.health : limb ? limb.health : -1;
    if (key && key === this.playerBodySeen && health >= 0 && health < this.playerHealthSeen - 1e-6) b.blow(-1);
    this.playerBodySeen = key;
    this.playerHealthSeen = health;
    // Creatures whose own fight is with your body.
    if (body) for (const x of this.forest.interactables) if (x.isAvailable() && this.combat.foeIndex(x) === body.index) b.engaged(x.index);
    b.update(realTime);
    const scale = this.clock.timeScale.getCurrent();
    if (b.active) {
      const foes = this.forest.interactables.filter((x) => b.isFoe(x.index) && x.isAvailable());
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      const real = b.playerFactor(scale) * scale;
      const foeText = foes.length ? ` · foe ${foes.map((x) => pct(b.creatureFactor(x.index, x.stats()?.speed ?? 1, scale) * scale)).slice(0, 3).join(' / ')}` : '';
      this.bulletBadge.set(`Fight slow-mo · world ${pct(scale)} · you ${pct(real)}${foeText} · ${b.left.toFixed(1)} s`);
    } else this.bulletBadge.set('');
    return b.playerFactor(scale);
  }

  // ---- Loop
  start(): void {
    this.running = true;
    this.lastFrame = performance.now();
    this.saveNow(); // clears a new life's one-time "pending" flag so a reload does not count it twice
    this.gfx.renderer.setAnimationLoop((now) => this.frame(now));
  }

  private frame(now: number): void {
    if (!frameDue(now - this.lastFrame, this.settings.graphics!.fpsCap)) return; // Graphics tab "Frame rate limit"
    const raw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.clock.advance(raw);
    const c = this.clock;
    const playerDt = this.updateBulletTime(c.realTime) * c.worldDt; // what you steer runs at full speed in a fight

    this.resources.tick(c.worldDt);
    const dn = this.data.tuning.DayNight;
    this.essence.tick(c.worldDt, dn.DaySeconds + dn.NightSeconds);
    this.limbs.updateWorld(this.limbs.controlling ? playerDt : c.worldDt);
    this.trackGrowth();
    this.advanceDay(c.worldDt);
    this.interaction.update();
    this.formView.update(c.realDt, this.canPlayCinematic(), this.forest.sapling.group.position);
    this.evoGlow.update(c.realDt);
    if (this.cinematicBar.isOpen) this.cinematicBar.setRemaining(this.formView.transition.remaining);
    this.rig.update(c.realDt);
    this.limbs.updateCamera(c.realDt);
    this.possession.updateWorld(c.worldDt);
    this.spirit.tick(this.possession.steeringSpirit ? playerDt : c.worldDt);
    this.spiritDropOff();
    this.spiritBrain.tick(c.worldDt);
    this.areaBosses.update(c.realDt); // play time: bosses rise every Boss.SpawnMinutes the game is open
    this.bossRule.update(c.realDt); // play time: crews grow, forage and ship to the tree
    // Close to buying the Spirit Servant: her model downloads in the background, so she appears at once.
    if (!this.spiritBody.loadStarted && this.evolution.points >= SPIRIT.Body.PreloadAtEvolution) this.spiritBody.load();
    this.bossRaids.update(c.worldDt); // world days: raids by bosses neither tamed nor trusting
    this.forest.update(c.worldDt, c.worldTime, c.realDt, c.realTime);
    this.spiritBody.update(c.realDt, c.realTime, this.spiritView(c.realDt > 0 ? c.worldDt / c.realDt : 1), this.camera);
    this.human.tick(c.worldDt);
    this.human.updateBody(c.realDt, c.realTime, c.realDt > 0 ? c.worldDt / c.realDt : 1, this.camera);
    this.player.tick(c.worldDt);
    this.updateScenes(c.realDt);
    if (this.role.gender) {
      const p = this.player;
      this.playerBody.update(c.realDt, c.realTime, { present: p.present, x: p.x, z: p.z, heading: p.heading, maxSpeed: p.stats().speed * this.scenes.speedScale(), timeScale: c.realDt > 0 ? c.worldDt / c.realDt : 1, look: PLAYER.Looks[this.role.gender], eyeView: this.playerEye() }, this.camera);
    }
    this.possession.updateCamera(c.realDt); // after the creatures moved: no lag behind the possessed one
    this.updatePlayerItems(c.realDt, c.realTime);
    if (!this.viewingAway) {
      this.setGrassPushers();
      this.forest.updateView(this.camera); // culling / terrain / trees from where the camera really is
    }
    this.drinking.tick();
    this.fallen.tick();
    this.skillTree.tick(this.forest.interactables, c.worldTime);
    this.skillMenu.update();
    this.energy.tick(this.forest.interactables, c.worldDt);
    this.abilities.tick();
    const fxDt = c.realDt * this.fxTimeScale;
    this.abilityFx.update(fxDt);
    this.fx.update(fxDt);
    this.treeFx.update(fxDt);
    this.momentFx.update(fxDt);
    this.pillars.update(fxDt);
    this.particles.update(fxDt, this.camera, this.gfx.renderer);
    this.numbers.update(fxDt, this.camera, this.hud.widthUnits, this.hud.heightUnits);
    this.updateSpiritSight(c.realDt);
    this.updateManaSense(c.realDt);
    this.fruit.tick(c.worldDt);
    this.seeds.tick(c.worldDt);
    if (this.limbs.controlling || this.essencePanel.isOpen || this.statusPanel.isOpen || this.evoScreen.isOpen) this.fruit.close();
    this.fruit.update(c.realTime);
    this.helperView.update(c.realTime);
    this.pondGlow.update(this.ponds.ponds.map((p) => this.ponds.glow(p)), c.realTime);
    this.auraRing.update(this.aura.radius(), c.realTime);
    this.forest.setViewport(this.gfx.renderer.domElement.height, this.camera.fov);
    this.limbs.coverHud(this.statusPanel.isOpen || this.evoScreen.isOpen || this.settingsPanel.isOpen);
    this.limbs.updateVisual(c.realDt, c.realTime, this.gfx.renderer.domElement.height);
    this.wisps.update(c.realDt);
    sharedUniforms.uTime.value = c.realTime;

    // HUD (real time)
    this.resourcePanel.update(c.realDt);
    this.updateSpiritHud();
    this.clockPanel.update(c.realDt);
    this.updateRank();
    if (this.statusPanel.isOpen) this.statusPanel.refresh();
    if (this.evoScreen.isOpen) {
      this.evoScreen.refresh();
      this.evoScreen.update(c.realDt, c.realTime);
    }
    this.toast.update(c.realDt);
    const entered = this.areaWatch.update(this.limbs.visuals.atmosphere.blend > 0.5 ? null : this.forest.areaAt(this.camera.position.x, this.camera.position.z), c.realDt);
    if (entered) this.areaBanner.show(this.forest.areas.find((a) => a.t.Id === entered)?.t.Name ?? entered);
    this.areaBanner.update(c.realDt);
    this.possession.updateHud(c.realDt);
    if (this.spiritTapTarget) this.renderSpiritTap();
    // Info on the spirit's tap card opens the tree's card over the control view: hide the action bar under it.
    this.hud.element.classList.toggle('pos-card', this.possession.active && !!this.interaction.selection);
    this.essencePanel.show(!this.limbs.controlling);
    this.essencePanel.update();
    this.spiritCard.show(!this.limbs.controlling);
    this.spiritCard.update();
    this.humanCard.show(!this.limbs.controlling);
    this.humanCard.update();
    this.spiritMenu.update();
    this.placeMonsterRow();
    this.monsterRefresh -= c.realDt;
    if (this.monsterRefresh <= 0) {
      this.monsterRefresh = BEAST.MonsterScreen.RefreshSeconds;
      this.monsterScreen.refreshRow(this.limbs.controlling ? 0 : roster(this.rosterHost).length);
      this.monsterScreen.refresh();
    }
    this.questPopup.update(c.realDt, !this.statusPanel.isOpen && !this.evoScreen.isOpen && !this.settingsPanel.isOpen && !this.rebirthDialog.isOpen && !this.essencePanel.isOpen && !this.spiritCard.isOpen && !this.humanCard.isOpen && !this.spiritMenu.isOpen && !this.monsterScreen.isOpen && !this.limbs.modalOpen);
    this.settingsPanel.update(c.realDt);
    const target = this.interaction.selection;
    if (target) {
      this.panelRefresh += c.realDt;
      if (this.panelRefresh >= Ui.panelRefreshSeconds) {
        this.panelRefresh = 0;
        this.refreshPanel();
      }
      this.panelAlpha = Math.min(1, this.panelAlpha + c.realDt / Ui.fadeSeconds);
      this.camera.updateMatrixWorld();
      this.hud.placePanel(this.panel.element, this.panel.visibleActions, this.camera, new THREE.Vector3(...target.focusPoint()), target.selectRadius, this.panelAlpha);
    }

    this.bossMenuTimer += c.realDt;
    if (this.bossMenuTimer >= Ui.panelRefreshSeconds) {
      this.bossMenuTimer = 0;
      this.bossMenu.refresh();
      this.giftCard.refresh();
    }

    this.saveTimer += c.realDt;
    if (this.saveTimer >= SaveTuning.intervalSeconds) {
      this.saveTimer = 0;
      this.saveNow();
    }

    // Quality step-down resizes the canvas (which clears it), so it runs before this frame's draw.
    this.gfx.monitor(raw);
    if (this.settings.graphics!.areaMist) this.areaFog.apply(this.camera, this.limbs.visuals.atmosphere.blend); // after lighting + underground fog; Graphics tab "Area mist"
    this.areaSky.apply(this.camera, this.limbs.visuals.atmosphere.blend);
    this.areaGrade.apply(this.camera, this.limbs.visuals.atmosphere.blend);
    const skyU = this.atmosphere.sky; // Graphics tab "Clouds" (after the area grade sets the cover)
    if (skyU) skyU.cloudCover.value = cloudCoverWith(skyU.cloudCover.value, this.settings.graphics!.clouds);
    this.areaFall.amountScale = this.settings.graphics!.leafFall; // Graphics tab "Falling leaves"
    this.areaFall.apply(this.camera, this.limbs.visuals.atmosphere.blend, c.realDt, this.gfx.renderer.domElement.height);
    this.leafShadowWait -= c.realDt;
    if (this.leafShadowWait <= 0) {
      // Graphics tab "Leaf-shaped shadows": new trees (areas, a regrown tree) are picked up within a second.
      this.leafShadowWait = GraphicsLimits.leafShadowSyncSeconds;
      const shown = this.viewingMap ? this.worldMap.scene : this.viewingCity ? this.cityScene.scene : this.viewingRoom ? this.roomScene()!.scene : this.scene;
      syncLeafShadows(shown, this.settings.graphics!.leafShadows, leafCardTexture(), leafPictureBias);
    }
    if (this.viewingMap) this.gfx.render(this.worldMap.scene, this.camera);
    else if (this.viewingCity) this.gfx.render(this.cityScene.scene, this.camera);
    else if (this.viewingRoom) this.gfx.render(this.roomScene()!.scene, this.camera);
    else {
      this.followShadows();
      this.gfx.render(this.scene, this.camera);
    }
  }

  /** The spirit (in her own body, on the ground) and the humans bend the grass field (terrain/grassField.ts); the
   *  forest adds the creatures. */
  private setGrassPushers(): void {
    const g = this.forest.grass;
    if (!g.enabled) return;
    const out = g.extraPushers;
    out.length = 0;
    const r = GrassField.push.radius;
    const ground = this.forest.ground;
    const s = this.spirit;
    if (s?.summoned && !s.faded && s.host < 0 && s.liftHeight() < GrassField.push.feet) out.push([s.x, ground(s.x, s.z), s.z, r]);
    if (this.role.gender && this.player?.present) out.push([this.player.x, ground(this.player.x, this.player.z), this.player.z, r]);
    const v = this.human?.character;
    if (v?.present) out.push([v.x, ground(v.x, v.z), v.z, r]);
  }

  /** Web open world: the sun's shadow box goes with the camera once it leaves the clearing. The Greenwood trees cast
   *  shadows everywhere (on the clearing too since 2026-12-19); the areas' decor only out in the open world. */
  private followShadows(): void {
    const s = WORLD.Shadows;
    const [x, z] = shadowCentre(this.camera.position.x, this.camera.position.z, s.FollowBeyond, s.Snap);
    const home = x === 0 && z === 0;
    this.atmosphere.centreShadows(x, home ? 0 : this.forest.ground(x, z), z);
    this.forest.trees.setShadows(true);
    this.forest.decor.setShadows(!home);
  }

  /** Test hooks for Step 4: quest log + popup, and rebirth state. */
  debugQuests(): object {
    return { main: this.quests.main()?.def.Id ?? null, mainProgress: this.quests.main()?.progress ?? 0, mainNumber: this.quests.mainNumber, dailies: this.quests.dailyViews().map((d) => ({ id: d.def.Id, accepted: d.accepted, progress: d.progress, done: d.done })), popup: this.questPopup.showing };
  }

  debugRebirth(): object {
    return { ...this.rebirths.toSave(), dead: this.dead, dialog: this.rebirthDialog.isOpen };
  }

  /** Test hook for Step 5: essence, gifts and bonds. */
  debugEssence(): object {
    return { ...this.essence.toSave(), bonusYears: this.essence.bonusYears, bonds: this.bonds.toSave(), friendly: this.bonds.friendlyCount };
  }

  /** Test hook for Step 6b: the current Possession / Shared Sight link. */
  /** Test hook: the Spirit Servant's state. */
  debugSpirit(): object {
    const s = this.spirit;
    return { summoned: s.summoned, level: s.level, xp: s.xp, health: s.health, faded: s.faded, x: s.x, z: s.z, host: s.host, held: s.held, mode: s.mode, share: s.share, servants: [...s.servants], controlled: s.controlled, steering: this.possession.steeringSpirit, loaded: this.spiritBody.loaded, failed: this.spiritBody.failed, card: this.spiritCard.isOpen, flight: { phase: s.flight.phase, height: s.flight.height, cruise: s.flight.cruise }, moment: this.spiritBody.moment, casting: this.spiritBody.animator?.casting ?? '', pose: this.spiritBody.animator?.weights() ?? null, trip: this.spiritAuto.text(), carrying: this.spiritCarry.total, store: this.spiritCarry.toSave(), hud: this.spiritHud.isShown, tapCard: this.spiritTapCard.isOpen };
  }

  /** Test hook for the lost villager. */
  /** The role saved last (main menu default). */
  savedRole(): RoleSave {
    return this.role.toSave();
  }

  /** Play as the tree or as a human (main menu, Settings, the Return button while human). '' or why not. */
  playAs(role: Role, gender?: Gender): string {
    const why = this.role.choose(role, gender);
    if (why) return why;
    if (role === 'tree') {
      this.possession.stopHuman();
      this.saveNow();
      return '';
    }
    const g = this.role.gender!;
    const p = this.player;
    if (!p.present) {
      this.scenes.restore(undefined); // a new human starts in the forest
      this.placePlayerBody();
      const tr = this.forest.sapling.trunk;
      const a = Math.random() * Math.PI * 2;
      p.appear(PLAYER.Name[g], tr[0] + Math.cos(a) * PLAYER.SpawnDistance, tr[2] + Math.sin(a) * PLAYER.SpawnDistance);
    }
    p.name = PLAYER.Name[g];
    if (this.possession.steeringHuman) return '';
    if (this.possession.active) this.possession.exit(); // let go of a creature / the spirit first
    const r = this.possession.startHuman();
    this.saveNow();
    return r;
  }

  // ---- Phase C: forest road gate <-> mini world map
  /** The camera shows the world map: steering the player's human while they are on it. */
  private get viewingMap(): boolean {
    return this.scenes.onMap && this.possession.steeringHuman;
  }

  /** The camera shows New Hope City: steering the player's human while they are in it. */
  private get viewingCity(): boolean {
    return this.scenes.inCity && this.possession.steeringHuman;
  }

  /** The camera shows a main building's room: steering the player's human while they are in it. */
  private get viewingRoom(): boolean {
    return this.scenes.inRoom && this.possession.steeringHuman;
  }

  /** The camera shows a scene other than the forest. */
  private get viewingAway(): boolean {
    return this.viewingMap || this.viewingCity || this.viewingRoom;
  }

  /** The room the player's human is in (built on first use), if any. */
  private roomScene(): RoomScene | null {
    const id = this.scenes.room;
    if (!this.scenes.inRoom || !id) return null;
    let r = this.rooms.get(id);
    if (!r) this.rooms.set(id, (r = new RoomScene(CITY, id)));
    return r;
  }

  /** Ground under the player's human in their current scene. */
  private playerGround(x: number, z: number): number {
    if (this.scenes.inCity) return this.cityScene.ground(x, z);
    if (this.scenes.inRoom) return this.roomScene()!.ground();
    return this.scenes.onMap ? this.worldMap.ground() : this.forest.ground(x, z);
  }

  /** The player's body lives in the scene the human is in. */
  private placePlayerBody(): void {
    (this.scenes.onMap ? this.worldMap.scene : this.scenes.inCity ? this.cityScene.scene : this.scenes.inRoom ? this.roomScene()!.scene : this.scene).add(this.playerBody.group);
  }

  private updateScenes(realDt: number): void {
    this.roadGate.update(realDt);
    if (this.viewingMap) this.worldMap.update(realDt);
    if (this.viewingCity) this.cityScene.update(realDt, this.dayClock.daylight().colorMix);
    const p = this.player;
    if (!p.present) return;
    if (this.scenes.onMap) {
      const c = this.scenes.clamp(p.x, p.z);
      p.x = c.x;
      p.z = c.z;
    } else if (this.scenes.inCity) {
      const [ox, oz] = CITY.Origin;
      const c = cityCollide(this.cityScene.layout, CITY, p.x - ox, p.z - oz, CITY.HumanRadius);
      p.x = ox + c.x;
      p.z = oz + c.z;
    } else if (this.scenes.inRoom) {
      const c = this.roomScene()!.collide(p.x, p.z, CITY.HumanRadius);
      p.x = c.x;
      p.z = c.z;
    }
    if (!this.possession.steeringHuman) return; // gates work only while you walk the human
    const step = this.scenes.update(p.x, p.z);
    if (step) this.takeSceneStep(step);
  }

  private takeSceneStep(step: SceneStep): void {
    const T = this.data.tuning;
    if (step.kind === 'closed') {
      this.toast.show(`${step.area.Name} · ${step.area.Note}`, T.Interaction.ToastSeconds);
      return;
    }
    const p = this.player;
    p.x = step.x;
    p.z = step.z;
    p.heading = step.heading;
    this.placePlayerBody();
    const fast = step.scene === 'map' ? WORLD_MAP.SpeedMultiplier : step.scene === 'city' ? CITY.SpeedMultiplier : 0;
    const cityish = step.scene === 'city' || step.scene === 'room';
    this.toast.show(fast ? `${step.banner} · ×${fast} speed` : step.banner, cityish ? CITY.BannerSeconds : WORLD_MAP.BannerSeconds);
    this.saveNow();
  }

  debugScene(): object {
    const p = this.player;
    const fg = this.scenes.forestGate();
    const gates = Object.fromEntries(WORLD_MAP.Areas.map((a) => [a.Id, this.scenes.mapGate(a)]));
    const [ox, oz] = CITY.Origin;
    const city = { gate: this.scenes.cityGate(), origin: { x: ox, z: oz }, doors: this.cityScene.layout.doors.map((d) => ({ id: d.id, x: ox + d.x, z: oz + d.z })), night: this.cityScene.night, crowd: this.cityScene.crowd.shown, room: this.scenes.room, roomExit: this.scenes.room ? this.scenes.roomExit(this.scenes.room) : null, buildings: this.cityScene.layout.buildings.length, signs: this.cityScene.layout.signs.length };
    return { scene: this.scenes.scene, viewingMap: this.viewingMap, viewingCity: this.viewingCity, viewingRoom: this.viewingRoom, x: p.x, z: p.z, present: p.present, steering: this.possession.steeringHuman, forestGate: fg, gates, speed: this.scenes.speedScale(), city };
  }

  // ---- Phase B: the player human's items and HUD Vision
  private setupPlayerItems(hu: HumanHost, living: () => Interactable[]): void {
    const t = this.data.tuning;
    const inv = this.playerItems.inv;
    const save = () => this.saveNow();
    const say = (msg: string) => msg && this.toast.show(msg, t.Interaction.ToastSeconds);
    const drag = new ItemDrag({
      icon: (k) => {
        const id = k === 'worn' ? inv.worn : inv.get(k);
        return id ? itemDef(ITEMS, id).Icon : null;
      },
      tap: (k, el) => {
        if (k !== 'worn' && k.area === 'hand' && k.index !== inv.selected) {
          inv.select(k.index);
          return;
        }
        this.openItemMenu(k, el);
      },
      drop: (from, to) => this.dropItem(from, to, say),
    });
    this.handSlots = new HandSlots(this.hud.element, inv, drag, { bag: () => this.bagPanel.toggle() });
    this.bagPanel = new InventoryPanel(this.hud.element, inv, drag);
    this.itemMenu = new ItemMenu(this.hud.element, (id) => {
      const place = this.itemMenuPlace;
      this.itemMenu.close();
      if (!place) return;
      say(useItemButton(ITEMS, inv, place, id, { dropToWorld: (item) => this.playerItems.dropToWorld(item) }));
      save();
    });
    inv.onChange = () => {
      this.handSlots.refresh();
      this.bagPanel.refresh();
      if (this.itemMenu.isOpen && this.itemMenuPlace && !(this.itemMenuPlace === 'worn' ? inv.worn : inv.get(this.itemMenuPlace))) this.itemMenu.close();
    };
    this.playerVision = new PlayerVision(ITEMS.Vision, HUMAN, this.player, {
      creatures: living,
      villager: hu,
      isFriend: (x) => this.bonds.isFriendly(x),
      abilities: (x) => this.abilities.list(x).map((a) => ({ name: a.DisplayName, detail: a.Description })),
      tier: (lv) => monsterTier(RANK, lv),
      gifts: () => this.humanGifts.actions().map((g) => ({ id: `gift:${g.id}`, label: g.label, detail: g.detail, enabled: g.enabled })),
      give: (id) => {
        const msg = this.humanGifts.act(id as Parameters<HumanGifts['act']>[0]);
        save();
        return msg;
      },
      ground: (x, z) => this.forest.ground(x, z),
    });
    const st = this.playerVision.state;
    this.visionMenu = new VisionMenu(this.hud.element, ITEMS.Vision, {
      tab: (id) => {
        st.setTab(id);
        this.visionRefresh = Infinity;
      },
      button: (id) => {
        say(this.playerVision.button(id));
        this.visionRefresh = Infinity;
      },
      minimize: () => st.minimize(),
      expand: () => st.expand(),
      close: () => st.close(),
    });
    this.placeItemsUi();
  }

  private placeItemsUi(): void {
    const L = this.hud.layout;
    if (!this.handSlots || !L) return; // resize() places it once the HUD has a layout
    const cx = L.safe.x + L.safe.w / 2;
    const bottom = L.safe.y + L.safe.h - HudMetrics.margin;
    this.handSlots.place(cx, bottom);
    this.bagPanel.place(cx, bottom - HAND_SLOT - HudMetrics.gap);
  }

  /** A slot's rect in UI units. */
  private hudRect(el: HTMLElement): { x: number; y: number; w: number } {
    const r = el.getBoundingClientRect();
    const h = this.hud.element.getBoundingClientRect();
    const s = this.hud.scale;
    return { x: (r.left - h.left) / s, y: (r.top - h.top) / s, w: r.width / s };
  }

  private openItemMenu(k: SlotKey, el: HTMLElement): void {
    const inv = this.playerItems.inv;
    const id = k === 'worn' ? inv.worn : inv.get(k);
    if (!id) return;
    this.itemMenuPlace = k;
    this.itemMenu.open(itemDef(ITEMS, id), itemButtons(ITEMS, inv, k), this.hudRect(el), this.hud.widthUnits);
  }

  private dropItem(from: SlotKey, to: SlotKey, say: (m: string) => void): void {
    const inv = this.playerItems.inv;
    if (from === 'worn' && to === 'worn') return;
    if (to === 'worn') say(from === 'worn' ? '' : inv.wear(from));
    else if (from === 'worn') say(inv.takeOffTo(to));
    else inv.move(from, to);
    this.saveNow();
  }

  /** A tap while you are the human: with HUD Vision on, opens the menu of what was tapped. */
  private humanTapAt(x: number, y: number): void {
    if (!this.playerItems.inv.wearing('hud_vision')) return;
    const r = this.canvas.getBoundingClientRect();
    this.playerVision.state.tap(this.playerVision.pick(this.camera, x, y, r.width, r.height));
    this.visionRefresh = Infinity;
  }

  private visionRefresh = Infinity;
  private visionView: ReturnType<PlayerVision['view']> = null;

  /** Real time, each frame: dropped items, the hand bar and the HUD Vision menu. */
  private updatePlayerItems(realDt: number, realTime: number): void {
    if (!this.playerItems) return;
    this.worldItemView.update(this.playerItems.world.list, realTime);
    const human = this.possession.steeringHuman;
    this.handSlots.show(human);
    const st = this.playerVision.state;
    if (!human) {
      if (this.bagPanel.isOpen) this.bagPanel.close();
      if (this.itemMenu.isOpen) this.itemMenu.close();
      st.update(realDt, false, null, () => null);
      this.visionMenu.hide();
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld(); // projections below need this frame's camera (the render updates it later)
    const before = `${st.target ? JSON.stringify(st.target) : ''}|${st.tab}`;
    this.playerVision.update(realDt, this.playerItems.inv.wearing('hud_vision'), this.camera, r.width, r.height);
    const target = st.target;
    if (!target) {
      this.visionMenu.hide();
      this.visionView = null;
      return;
    }
    this.visionRefresh += realDt;
    if (before !== `${JSON.stringify(target)}|${st.tab}` || this.visionRefresh >= ITEMS.Vision.RefreshSeconds || !this.visionView) {
      this.visionRefresh = 0;
      this.visionView = this.playerVision.view();
    }
    const a = this.playerVision.anchor(target, this.visionPoint);
    if (!a || !this.visionView) return this.visionMenu.hide();
    a.project(this.camera);
    if (a.z > 1) return this.visionMenu.hide(); // behind the camera
    const W = this.hud.widthUnits;
    const H = this.hud.heightUnits;
    this.visionMenu.show(this.visionView, st.tab, st.minimized, (a.x * 0.5 + 0.5) * W, (-a.y * 0.5 + 0.5) * H, W, H);
  }

  /** e2e / dev: the player's items and HUD Vision. */
  debugItems(): object {
    const i = this.playerItems.inv;
    const st = this.playerVision.state;
    return {
      hand: [...i.hand],
      bag: [...i.bag],
      worn: i.worn,
      selected: i.selected,
      world: this.playerItems.world.toSave(),
      nearby: this.playerItems.nearby()?.item ?? null,
      vision: { target: st.target, tab: st.tab, minimized: st.minimized, byTap: st.byTap },
      menu: this.visionMenu.element.style.display !== 'none',
      arrow: this.visionMenu.arrow.style.display !== 'none',
      bagOpen: this.bagPanel.isOpen,
      itemMenu: this.itemMenu.isOpen,
      bar: this.handSlots.element.style.display !== 'none',
    };
  }

  /** e2e / dev: the screen point (CSS px of the canvas) of a vision target's anchor, or null. */
  debugScreenOf(kind: 'creature' | 'villager', index = 0): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    const p = this.playerVision.anchor(kind === 'villager' ? { kind } : { kind, index }, new THREE.Vector3());
    if (!p) return null;
    p.project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * r.width, y: (-p.y * 0.5 + 0.5) * r.height };
  }

  debugPlayer(): object {
    const p = this.player;
    return { role: this.role.role, gender: this.role.gender, present: p.present, name: p.name, x: p.x, z: p.z, heading: p.heading, controlled: p.controlled, steering: this.possession.steeringHuman, loaded: this.playerBody.loaded, look: this.playerBody.look };
  }

  debugHuman(): object {
    return this.human.debug();
  }

  debugPossession(): object {
    const l = this.possession.link.active;
    return { kind: l?.kind ?? null, index: l?.it.index ?? -1, rate: this.possession.link.rate(), view: this.possession.viewMode, drinking: this.possession.link.drinking, mana: this.resources.get('Mana') };
  }

  /** Test hook for mortal friends: fights, resting, fallen and weakened friends. */
  debugCombat(): object {
    const list = this.forest.interactables.filter((x) => x.levelDef());
    return {
      fallen: this.fallen.toSave(),
      fighting: list.filter((x) => this.combat.fighting(x)).map((x) => x.index),
      resting: list.filter((x) => this.combat.isResting(x)).map((x) => x.index),
    };
  }

  /** Test hook for Step 6c: creature energy, abilities and effects. */
  debugSkills(): object {
    const list = this.forest.interactables.filter((x) => x.levelDef() && x.isCreatureForm());
    return {
      menu: this.skillMenu.isOpen,
      save: this.skillTree.toSave(),
      creatures: list.map((x) => ({ index: x.index, id: x.originalId, level: x.getLevel(), friendly: this.bonds.isFriendly(x), points: this.skillTree.points(x), spent: this.skillTree.spent(x), auto: this.skillTree.isAuto(x), maxHealth: x.stats()?.maxHealth, speed: x.stats()?.speed, defense: x.stats()?.defense })),
    };
  }

  debugAbilities(): object {
    const list = this.forest.interactables.filter((x) => x.levelDef() && x.isCreatureForm());
    return {
      fx: this.abilityFx.count,
      particles: this.particles.count,
      numbers: this.numbers.texts(),
      creatures: list.map((x) => ({
        index: x.index,
        species: x.originalId,
        level: x.getLevel(),
        stamina: this.energy.stamina(x),
        mana: this.energy.mana(x),
        status: this.abilities.status(x),
        untouchable: this.abilities.untouchable(x),
      })),
    };
  }

  /** Tests only: slows effects (particles, numbers) so a slow headless browser can photograph them. */
  fxTimeScale = 1;

  /** Test hook for the visuals pass: stuns a creature (stars / z's over its head). */
  debugStun(it: Interactable, seconds: number): void {
    paralysis.stun(it, seconds);
  }

  /** Test hook for Step 6a: beast powers and orders. */
  debugBeast(): object {
    return { ...this.beast.toSave(), orders: this.orders.toSave(), targeting: this.commands.targeting, menu: this.commandMenu.isOpen };
  }

  /** Test hook for Step 5b: ponds, drinkers, XP and orders. */
  debugPonds(): object {
    return { ponds: this.ponds.ponds.map((p) => ({ essence: p.essence, drinkers: p.drinkers, x: p.x, z: p.z, radius: p.radius })), ...this.drinking.toSave() };
  }

  debugQuestPopupClear(): void {
    this.questPopup.clear();
  }

  /** Test hook: reports a quest event as if it happened in play. */
  debugQuestEvent(e: Parameters<typeof questBus.emit>[0]): void {
    questBus.emit(e);
  }

  /** Test hook for Advanced Tree Evolution: species, materials, counters and the open pick. */
  /** Test hook for mutations: owned, discovered, affordable count. */
  debugForm(): object {
    const f = this.formView.form;
    const net = this.limbs.network;
    const o = net.origin;
    return {
      form: f && { heightCm: f.heightCm, trunkRadiusCm: f.trunkRadiusCm, branches: f.branches, roots: f.roots, heightScale: f.heightScale, girthScale: f.girthScale, addons: f.addons.map((a) => `${a.kind}:${a.count}`) },
      target: this.formView.target?.heightCm ?? null,
      phase: this.formView.transition.phase,
      crownY: this.forest.sapling.crownTop.y,
      addonCounts: this.forest.sapling.addonCounts,
      cameraScale: this.rig.treeSizeScale,
      inCinematic: this.rig.inCinematic,
      capacity: this.upgrades.bonus('Capacity'),
      formStorage: formBonus(FORM, this.rank.tier, 'Capacity'),
      trunkLimbs: net.limbs.filter((l) => !l.parent).map((l) => ({ kind: l.kind, out: Math.hypot(l.base().x - o.x, l.base().z - o.z), up: l.base().y - o.y })),
      trunkRadius: net.trunkRadius,
      cinematicShown: this.cinematicBar.isOpen,
    };
  }

  /** Test hook (part 5): open / close the evolution screen, try something on, read the preview. */
  debugEvolutionScreen(cmd?: { open?: boolean; tryOn?: PreviewRequest | null }): object {
    if (cmd?.open === true) {
      if (this.statusPanel.isOpen) this.switchToEvolution();
      else this.openEvolution();
    }
    if (cmd?.open === false) this.evoScreen.close();
    if (cmd && 'tryOn' in cmd) this.evoScreen.tryOn(cmd.tryOn ?? null);
    return { ...this.evoScreen.info(), slowed: this.evoSlow >= 0, timeScale: this.clock.timeScale.getCurrent() };
  }

  debugMutations(): object {
    return {
      owned: this.mutations.toSave().owned,
      discovered: MUTATIONS.Mutations.filter((m) => this.mutations.discovered(m)).map((m) => m.Id),
      affordable: this.mutations.affordableCount,
      ironbark: this.upgrades.bonus('Ironbark'),
      energyRegen: this.resources.regenPerSecond('NatureEnergy'),
    };
  }

  debugSpecies(): object {
    return {
      picks: this.species.toSave().picks,
      pending: this.species.pending(this.rank.tier),
      materials: this.materials.toSave(),
      record: this.record.toSave(),
      revealed: SPECIES.Paths.filter((p) => this.species.pathRevealed(p)).map((p) => p.Id),
      manaRegen: this.resources.regenPerSecond('Mana'),
      capacity: this.upgrades.bonus('Capacity'),
    };
  }

  /** Test hook for Step 3: rank, skills and lifespan. */
  debugRank(): object {
    return { tier: this.rank.tier, skills: [...this.rank.skills], choosing: this.rank.choosing, life: this.life(), evolution: this.evolution.points, withered: this.withered };
  }

  /** Test hooks for Step 2 (tests/e2e): state, screen points, and a shortcut to reach an object. */
  debugGrowth(): object {
    return this.limbs.debugInfo();
  }

  debugLimbScreenPoint(id: number, where: 'focus' | 'tip' = 'focus'): { x: number; y: number } | null {
    return this.limbs.debugLimbScreenPoint(id, where);
  }

  debugBringNear(kind: string): boolean {
    return this.limbs.debugBringNear(kind);
  }

  /** Read-only hooks for the automated screenshot test (tests/e2e). */
  debugScreenPoint(definitionPrefix: string): { x: number; y: number } | null {
    this.camera.updateMatrixWorld();
    let best: { x: number; y: number; d: number } | null = null;
    for (const it of this.forest.interactables) {
      if (!it.isAvailable() || !it.id.startsWith(definitionPrefix)) continue;
      const p = new THREE.Vector3(...it.focusPoint());
      const d = p.distanceTo(this.camera.position);
      const s = p.project(this.camera);
      if (s.z >= 1 || Math.abs(s.x) > 0.6 || Math.abs(s.y) > 0.7) continue;
      if (!best || d < best.d) best = { x: (s.x * 0.5 + 0.5) * window.innerWidth, y: (-s.y * 0.5 + 0.5) * window.innerHeight, d };
    }
    return best && { x: best.x, y: best.y };
  }
}
