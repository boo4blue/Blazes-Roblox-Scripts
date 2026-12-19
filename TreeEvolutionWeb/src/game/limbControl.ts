// Step 2 controller: owns the root / branch network and the world under the clearing, and runs the
// two ways of using them. Tree view: tap a root flare or a branch (or pick one in the Roots &
// Branches overview) to open its card, which slows the world. The card is the first tab of the Tree Status
// sheet (app.ts opens it through openMenu); the control HUD's menu button opens the same sheet for the tip
// being steered. Control: the camera glides to the tip
// and the joystick / buttons steer it while it grows, with contextual actions for whatever is in
// reach. Exit glides back to the tree view. All rules live in game/growth; this file only connects
// them to the camera, input and HUD.
import { LimbGroup } from './growth/limbGroup';
import * as THREE from 'three';
import { BraidLook, CombinePick, lookInvertY, Ui, WrapCoilLook } from '../config/webTuning';
import { HudMetrics } from '../core/hudLayout';
import type { DataStore } from '../data/dataStore';
import { GROWTH, type GrowthTuning } from '../data/growthTypes';
import type { ResourceAmount } from '../data/types';
import type { Atmosphere } from '../render/atmosphere';
import { ControlHud, type ControlAction } from '../ui/controlHud';
import { el, onTap } from '../ui/dom';
import type { HudRoot } from '../ui/hud';
import { createIcon } from '../ui/icons';
import { LimbCard, TYPE_CHOICES, type LimbCardAction } from '../ui/limbCard';
import { limbDepth, treeOrder } from './growth/limbTree';
import { NetworkOverview, type NetworkRow } from '../ui/networkOverview';
import { SenseMarkers, type SenseMarker } from '../ui/senseMarkers';
import { Creature } from '../world/creature';
import type { Forest } from '../world/forestDirector';
import { GrowthScene } from '../world/growth/growthScene';
import { SoilCreatures } from '../world/underground/soilCreatures';
import { UndergroundField, type UndergroundSave } from '../world/underground/undergroundField';
import { TunnelNetwork, type TunnelSave } from './underground/tunnelNetwork';
import { GroundDamage, type GroundDamageSave } from './surface/groundDamage';
import { SceneryBreaks, type SceneryItem } from './surface/sceneryBreaks';
import { WalkSpace } from './underground/walkSpace';
import { SceneryBreakView } from '../world/fx/sceneryBreakView';
import { DirtVolume, type DirtSave } from './underground/dirtVolume';
import { NestSystem, type NestSave } from './underground/nests';
import { CaveSystem, type CaveSave } from './underground/caves';
import worldTuning from '../data/tuning.json';
import type { TreeContext } from './actionEvaluator';
import type { CameraRig } from './cameraRig';
import type { GameClock } from './clock';
import { ControlCamera } from './controlCamera';
import { SpiritFruitSystem, type SpiritHost } from './growth/spiritFruit';
import { PondDripSystem, type PondDripHost } from './growth/pondDrip';
import type { FruitActions } from './fruit/fruitActions';
import type { EssenceTuning } from '../data/essenceTypes';
import { BRANCH_TYPE_ICON, BRANCH_TYPE_LABEL, BranchTypeSystem, setBranchType, typeLockReason, type BranchWorld } from './growth/branchTypes';
import { absorbEfficiency, costPerMetre, growthSpeed } from './growth/growthCosts';
import { createSurfaceSpace, NO_STEER, type GrowthSpace, type SteerInput } from './growth/growthSteering';
import { followTarget } from './growth/pileFollow';
import { grabActions, isGrabAction, letGo, runGrabAction, tickGrab } from './growth/limbGrab';
import type { Limb, LimbKind, LimbSave } from './growth/limb';
import { branchGrabActions, rootActions, runLimbAction, tickLimbEffects, type LimbActionId, type LimbActionView, type SurfaceItem } from './growth/limbActions';
import type { SeedNurture } from './seedNurture';
import { LimbNetwork, type GrowthContext } from './growth/limbNetwork';
import { limbMods } from './growth/limbUpgrades';
import type { EssencePonds as LinkedPonds } from './essencePond';
import type { LifeEssence } from './lifeEssence';
import { WrapCoils, type CoilTarget } from '../world/growth/wrapCoils';
import { isLungeAction, LimbLunge, lungeTarget } from './growth/limbLunge';
import { placeLinkedSources } from './growth/linkedSourcePlacement';
import { isLinkedSourceAction, linkedSourceViews, linkedWorld, runLinkedSourceAction, tickLinkedSources } from './growth/linkedSources';
import { isRootSurfaceAction, rootSurfaceActions, runRootSurfaceAction, SURFACE_FX, tickRootSurface } from './growth/rootSurfaceActions';
import { LimbInput } from './limbInput';
import { TapToAct } from './growth/tapToAct';
import type { TapPlan, TapTarget } from './growth/tapTargets';
import { UE_TO_M } from '../wasm/coreBridge';

export interface LimbControlDeps {
  data: DataStore;
  scene: THREE.Scene;
  sceneAtmosphere: Atmosphere;
  camera: THREE.PerspectiveCamera;
  clock: GameClock;
  rig: CameraRig;
  forest: Forest;
  hud: HudRoot;
  tree(): TreeContext;
  toast(text: string): void;
  wisp(from: [number, number, number], gained: ResourceAmount): void;
  /** Closes the object popup (a limb was selected). */
  deselectObject(): void;
  /** Tree view <-> control (hide / show the tree-view HUD). */
  modeChanged(controlling: boolean): void;
  save(): void;
  /** Tap-to-act: skills the limb could fire at a tapped target from its tip, and firing one. */
  skillPlans(limb: Limb, target: TapTarget): TapPlan[];
  runSkill(id: string, target: TapTarget, origin: [number, number]): void;
  /** Visual effect of a tip action that succeeded (world/fx/treeFx.ts), at the tip. */
  actionFx?(id: LimbActionId, at: THREE.Vector3): void;
  /** Open the Tree Status sheet on the limb card's tab (named `label`) / take that tab away. */
  openMenu(label: string): void;
  closeMenu(): void;
  /** Your level for Grab (limbGrab.ts): the tree's rank tier through Tame.TreeTierLevels. */
  treeLevel?(): number;
}

export interface GrowthSaveData {
  limbs: LimbSave[];
  underground: UndergroundSave;
  /** Id of the root chosen as Taproot. */
  taproot?: number | null;
  /** Tunnels roots left in the soil (underground system phase 1). Absent in older saves: rebuilt from the roots. */
  tunnels?: TunnelSave;
  dirt?: DirtSave;
  ground?: GroundDamageSave;
  /** Broken scenery trees and rocks (phase E). */
  scenery?: string[];
  nests?: NestSave;
  /** Natural caves (phase 4). Absent in older saves: placed on the first update. */
  caves?: CaveSave;
}

const ACTIVITY_LABEL: Record<string, string> = {
  idle: 'Resting',
  growing: 'Growing',
  retracting: 'Pulling back',
  connected: 'Drinking',
  holding: 'Holding',
  wrapping: 'Wrapping',
  withered: 'Withered',
  split: 'Split',
};
const TYPE_ACTIONS = new Set<LimbActionId>(['strike', 'barrier', 'pick_fruit', 'send_mana', 'pour_essence', 'eat_spirit']);
const FRUIT_ACTIONS = new Set<LimbActionId>(['drop_fruit', 'drop_spirit', 'absorb_bloom', 'connect_bloom', 'disconnect_bloom']);
const SOIL_SEED_SALT = 0x51a7;
const BITE_NOTICE_SECONDS = 4; // real seconds between bite toasts for one limb
const OVERVIEW_REFRESH_SECONDS = 0.25;
const HUD_REFRESH_SECONDS = 0.1;
const MARKER_FAR = 99; // m, label cap
const MAP_MARGIN = 1.35; // overview map shows the network's extent plus this margin
const MAP_MIN_RADIUS = 3; // m

const fmt1 = (v: number) => v.toFixed(1);
const cm = (m: number) => Math.round(m * 200); // diameter in cm

export class LimbControl {
  readonly g: GrowthTuning = GROWTH;
  /** Combined limbs: the group the steered limb leads (game/growth/limbGroup.ts). */
  readonly group = new LimbGroup(GROWTH.Combine);
  readonly network: LimbNetwork;
  readonly field: UndergroundField;
  readonly soil: SoilCreatures;
  readonly tunnels: TunnelNetwork;
  /** Diggable dirt inside nest / cave chambers (underground system phase 2). */
  readonly dirt: DirtVolume;
  /** Torn-up ground and holes in it (digging overhaul phase D). */
  readonly groundDamage: GroundDamage;
  readonly scenery: SceneryBreaks;
  /** Where bodies stand: on the ground and down in the dug spaces (connected underground). */
  readonly walk: WalkSpace;
  readonly sceneryView: SceneryBreakView;
  /** Bug nests (underground system phase 3). */
  readonly nests: NestSystem;
  /** Natural caves with surface mouths (underground system phase 4). */
  readonly caves: CaveSystem;
  readonly branchTypes: BranchTypeSystem;
  readonly visuals: GrowthScene;
  private readonly world: BranchWorld;
  private readonly ctx: GrowthContext;
  private readonly controlCamera: ControlCamera;
  private readonly input: LimbInput;
  private readonly card: LimbCard;
  private readonly controlHud: ControlHud;
  private readonly overview: NetworkOverview;
  private readonly markers: SenseMarkers;
  readonly tapAct: TapToAct;
  readonly openButton: HTMLButtonElement;
  mode: 'tree' | 'control' = 'tree';
  selected: Limb | null = null;
  controlled: Limb | null = null;
  private lastRoot: Limb | null = null;
  private returning = false;
  private selectSlow = -1;
  private overviewSlow = -1;
  private cardRefresh = 0;
  private hudRefresh = 0;
  private overviewRefresh = 0;
  private biteNoticeAt = new Map<number, number>();
  private actionEnabled = new Map<string, boolean>();
  readonly lunge: LimbLunge;
  readonly coils = new WrapCoils();

  constructor(private d: LimbControlDeps) {
    const g = this.g;
    const forest = d.forest;
    const ground = forest.ground;
    const trunk = forest.sapling.group.position.clone();
    const origin = new THREE.Vector3(trunk.x, ground(trunk.x, trunk.z), trunk.z);
    this.field = new UndergroundField(g.Underground, origin, ground);
    this.soil = new SoilCreatures(g.SoilCreatures, this.field, (g.Underground.Seed ^ SOIL_SEED_SALT) >>> 0, ground);
    const trunkRadius = d.data.tuning.World.SaplingTrunkRadius * UE_TO_M;
    this.network = new LimbNetwork(g, origin, trunkRadius, ground);
    this.tunnels = new TunnelNetwork(g.Tunnels, ground);
    this.dirt = new DirtVolume(g.Dirt, ground, this.field.areaFloorY);
    this.groundDamage = new GroundDamage(g.GroundDamage, origin, g.Underground.RootAreaHalfExtent, ground);
    // The world's trees, giant trees and boulders can be broken (phase E).
    this.scenery = new SceneryBreaks(g.SceneryBreak, (x0, x1, z0, z1) => {
      const out: SceneryItem[] = forest.trees.treesIn(x0, x1, z0, z1).map((t) => ({ kind: 'tree', x: t.x, y: t.y, z: t.z, size: t.height, leafy: t.kind !== 2 }));
      for (const r of forest.decor.itemsIn('Boulders', x0, x1, z0, z1)) out.push({ kind: 'rock', x: r.x, y: r.y, z: r.z, size: r.size, color: r.color });
      for (const r of forest.decor.itemsIn('Giants', x0, x1, z0, z1)) out.push({ kind: 'giant', x: r.x, y: r.y, z: r.z, size: r.size, leafy: true });
      return out;
    });
    this.walk = new WalkSpace(g.WalkSpace, {
      ground,
      dugAir: (p) => this.dirt.isAir(p) || this.tunnels.openAt(p),
      opening: (x, z) => this.groundDamage.isHole(x, z) || this.caves.mouths().some((m) => Math.hypot(x - m.x, z - m.z) < m.r),
    });
    this.sceneryView = new SceneryBreakView(this.scenery, forest.trees, forest.decor, ground);
    forest.root.add(this.sceneryView.group);
    const daySeconds = () => worldTuning.DayNight.DaySeconds + worldTuning.DayNight.NightSeconds;
    // Caves: placed after the nests, clear of them; mouths away from props and ponds.
    this.caves = new CaveSystem(g.Caves, this.field, this.dirt, ground, () => [
      ...forest.props.map((p) => ({ x: p.root.position.x, z: p.root.position.z, r: 0.6 })),
      ...forest.creatureWorld.ponds.map((p) => ({ x: p.x, z: p.z, r: p.radius + g.Caves.PondClearance - g.Caves.PropClearance })),
    ]);
    this.nests = new NestSystem(g.Nests, g.SoilCreatures, this.field, this.soil, this.dirt, this.tunnels, ground, daySeconds, (text) => d.toast(text));
    const rootSpace = this.field.rootSpace(g.Roots.SurfaceMaxHeight);
    const branchSpace = createSurfaceSpace(ground, g.Branches.MinGroundClearance, g.Branches.MaxHeight, () => []);
    const vineSpace = createSurfaceSpace(ground, g.Vines.MinGroundClearance, g.Vines.MaxHeight, () => []);
    // Digging Roots: a root that may dig deeper gets a space with a lower floor (one cached per depth).
    const deepSpaces = new Map<number, GrowthSpace>();
    const rootSpaceFor = (limb?: Limb): GrowthSpace => {
      const extra = limb?.extraDepth ?? 0;
      if (extra <= 0) return rootSpace;
      let s = deepSpaces.get(extra);
      if (!s) deepSpaces.set(extra, (s = this.field.rootSpace(g.Roots.SurfaceMaxHeight, extra)));
      return s;
    };
    const space = (k: LimbKind, limb?: Limb): GrowthSpace => (k === 'root' ? rootSpaceFor(limb) : k === 'vine' ? vineSpace : branchSpace);
    this.network.createStarting(space);
    this.ctx = { resources: d.tree().resources, rootReachBonus: 0, boostFactor: g.BranchTypes.Mana.TransferSpeedFactor, space };

    const surfaceItems: SurfaceItem[] = forest.interactables.map((it, i) => {
      const prop = forest.props[i];
      return { interactable: it, root: prop.root, home: prop.root.position.clone(), body: prop instanceof Creature ? prop : undefined };
    });
    this.world = {
      data: d.data,
      growth: g,
      network: this.network,
      field: this.field,
      soil: this.soil,
      tree: d.tree,
      surfaceItems,
      worldTime: () => d.clock.worldTime,
      message: (text) => d.toast(text),
      wisp: (from, gained) => d.wisp([from.x, from.y, from.z], gained),
      surfaceCreatures: () => {
        const out: { it: (typeof forest.interactables)[number]; pos: THREE.Vector3 }[] = [];
        forest.props.forEach((p, i) => {
          const it = forest.interactables[i];
          if (p instanceof Creature && it.isAvailable()) out.push({ it, pos: p.root.position });
        });
        return out;
      },
      motesNear: (p, r) => forest.motesNear(p, r),
      treeLevel: () => d.treeLevel?.() ?? 1,
      boostTarget: () => (this.lastRoot && this.network.limbs.includes(this.lastRoot) && !this.lastRoot.sealed ? this.lastRoot : (this.network.ofKind('root').find((l) => !l.sealed) ?? null)),
      ground,
    };
    this.branchTypes = new BranchTypeSystem(this.world);
    this.lunge = new LimbLunge(g.Lunge);
    d.scene.add(this.coils.group);
    forest.creatureWorld.lure = (x, z) => this.branchTypes.lure(x, z);
    // Underground sources under ponds, plants and the map's trees (user 2026-12-06).
    const waters = surfaceItems.filter((s) => s.interactable.id.startsWith('water_'));
    const ponds = forest.creatureWorld.ponds.map((p) => {
      const w = waters.reduce<SurfaceItem | null>((b, s) => (!b || Math.hypot(s.home.x - p.x, s.home.z - p.z) < Math.hypot(b.home.x - p.x, b.home.z - p.z) ? s : b), null);
      return { x: p.x, z: p.z, radius: p.radius, name: w?.interactable.definition?.DisplayName ?? 'pond' };
    });
    const half = g.Underground.RootAreaHalfExtent;
    const trees = forest.trees.treesIn(origin.x - half, origin.x + half, origin.z - half, origin.z + half);
    placeLinkedSources(this.field, g.LinkedSources, ground, ponds, surfaceItems, trees);

    const hl = d.data.tuning.Interaction.HighlightColor;
    this.visuals = new GrowthScene(d.scene, d.sceneAtmosphere, forest.root, this.network, this.field, this.soil, g, ground, new THREE.Color(hl.R, hl.G, hl.B), this.tunnels, this.dirt, this.nests, this.caves, this.groundDamage);
    this.controlCamera = new ControlCamera(d.camera, g.Camera, ground);
    this.input = new LimbInput(g.Input.JoystickDeadzone);

    // ---- UI
    const hudEl = d.hud.element;
    this.markers = new SenseMarkers(hudEl);
    this.card = new LimbCard(hudEl, { action: (id) => this.cardAction(id), close: () => this.deselect() });
    this.controlHud = new ControlHud(hudEl, hudEl, g.Input.JoystickRadius, {
      joystick: (x, y) => this.input.setJoystick(x, y),
      split: () => this.splitControlled(),
      combine: () => this.toggleCombine(),
      uncombine: () => this.uncombine(),
      stop: () => this.stopControlled(),
      exit: () => this.exitControl(),
      network: () => this.openOverview(),
      menu: () => this.openControlMenu(),
      cycle: (step) => this.cycle(step),
      action: (id) => this.runAction(id as LimbActionId),
    });
    this.overview = new NetworkOverview(hudEl, {
      select: (limb) => {
        this.overview.close();
        // The same card as in the tree view, even while steering (user 2026-12-12); Control stays as a shortcut.
        if (this.mode === 'control') this.openCardFor(limb);
        else this.select(limb);
      },
      control: (limb) => {
        this.overview.close();
        this.control(limb);
      },
      close: () => this.closeOverview(),
    });
    this.tapAct = new TapToAct(
      hudEl,
      {
        camera: d.camera,
        world: this.world,
        controlled: () => (this.mode === 'control' ? this.controlled : null),
        lengthLeft: (l) => this.network.maxLength(l, this.ctx.rootReachBonus, this.ctx.branchReachBonus ?? 0, this.ctx.vineReachBonus ?? 0) - l.length,
        runAction: (id) => this.runAction(id),
        skillPlans: (l, t) => d.skillPlans(l, t),
        runSkill: (id, t, o) => d.runSkill(id, t, o),
        setView: (yaw, pitch) => this.controlCamera.setView(yaw, pitch),
        toast: (text) => d.toast(text),
      },
      g.AutoGrow,
    );
    this.openButton = el('button', 'panel hit', hudEl);
    this.openButton.id = 'net-open';
    this.openButton.setAttribute('aria-label', 'Roots and branches');
    this.openButton.appendChild(createIcon('ConnectRoot', 44));
    el('span', '', this.openButton, 'Roots & Branches');
    onTap(this.openButton, () => this.openOverview());
  }

  // ---------------------------------------------------------------- state
  get controlling(): boolean {
    return this.mode === 'control';
  }

  /** Overlays that should block taps / looks in the tree view. */
  get modalOpen(): boolean {
    return this.overview.isOpen;
  }

  /** The limb card's element (app.ts moves it into the Tree Status sheet). */
  get cardElement(): HTMLElement {
    return this.card.element;
  }

  /** Hides the control HUD while a full-screen menu is over it (it is drawn above them). */
  coverHud(covered: boolean): void {
    const v = covered ? 'hidden' : '';
    if (this.controlHud.element.style.visibility !== v) {
      this.controlHud.element.style.visibility = v;
      if (covered) this.releaseInput();
    }
  }

  private alive(l: Limb | null): l is Limb {
    return !!l && this.network.limbs.includes(l);
  }

  private focusPoint(l: Limb): THREE.Vector3 {
    if (l.kind !== 'root') return l.tip().clone();
    const b = l.base();
    return new THREE.Vector3(b.x, this.d.forest.ground(b.x, b.z) + 0.05, b.z); // the visible flare
  }

  select(limb: Limb): void {
    if (this.mode !== 'tree') return;
    this.d.deselectObject();
    const t = this.d.data.tuning.Time;
    if (this.selectSlow < 0) this.selectSlow = this.d.clock.timeScale.push(t.SelectionTimeScale, t.SlowEaseSeconds);
    this.selected = limb;
    this.card.open(limb);
    const f = this.focusPoint(limb);
    this.d.rig.focusOn([f.x, f.y, f.z]);
    this.cardRefresh = 0;
    this.refreshCard();
    this.d.openMenu(limb.name);
  }

  /** Closes the limb card (another object was selected, or the card was closed). */
  deselect(): void {
    if (!this.selected && !this.card.isOpen) return;
    const wasSelected = this.selected !== null;
    this.selected = null;
    this.card.close();
    if (this.selectSlow >= 0) this.d.clock.timeScale.release(this.selectSlow);
    this.selectSlow = -1;
    if (wasSelected) this.d.rig.clearFocus();
    this.d.closeMenu();
  }

  /** Control HUD menu button: the Tree Status sheet with the steered limb's card first. */
  private openControlMenu(): void {
    const l = this.controlled;
    if (this.mode !== 'control' || !l) return;
    this.openCardFor(l);
  }

  /** While steering: any limb's card in the sheet (from the menu button or the Roots & Branches list). */
  private openCardFor(l: Limb): void {
    if (this.mode !== 'control') return;
    this.releaseInput();
    this.card.open(l);
    this.cardRefresh = 0;
    this.refreshCard();
    this.d.openMenu(l.name);
  }

  /** The sheet was closed (app.ts): let the limb go in the tree view; keep steering in control. */
  menuClosed(): void {
    if (this.mode === 'tree') this.deselect();
    else this.card.close();
  }

  control(limb: Limb): void {
    if (limb.sealed) {
      const kids = this.network.children(limb);
      this.d.toast(`${limb.name} has split - control ${kids.map((k) => k.name).join(' or ')}`);
      if (kids[0]) this.control(kids[0]);
      return;
    }
    const entering = this.mode !== 'control';
    this.deselect();
    this.d.deselectObject();
    if (this.controlled !== limb) {
      // Another member of the pile: steer the whole pile from it (user 2026-12-12); anything else ends the pile.
      if (!this.group.setSteer(limb)) this.group.clear();
      this.tapAct.reset();
      this.controlCamera.beginGlide();
      this.controlCamera.resetLook(limb);
    }
    this.controlled = limb;
    if (limb.kind === 'root') this.lastRoot = limb;
    this.mode = 'control';
    this.returning = false;
    this.input.enabled = true;
    if (entering) {
      this.controlHud.show(true);
      this.openButton.style.display = 'none';
      this.d.modeChanged(true);
    }
    this.hudRefresh = HUD_REFRESH_SECONDS;
  }

  exitControl(): void {
    if (this.mode !== 'control') return;
    const l = this.controlled;
    if (l) l.autoRetract = false;
    this.group.clear();
    this.tapAct.reset();
    this.controlled = null;
    this.mode = 'tree';
    this.input.enabled = false;
    this.input.reset();
    this.controlHud.show(false);
    this.markers.clear();
    this.controlCamera.beginGlide();
    this.returning = true;
    this.openButton.style.display = '';
    this.d.modeChanged(false);
    this.d.save();
  }

  private controllable(): Limb[] {
    const live = this.network.limbs.filter((l) => !l.sealed);
    return [...live.filter((l) => l.kind === 'root'), ...live.filter((l) => l.kind === 'branch'), ...live.filter((l) => l.kind === 'vine')];
  }

  cycle(step: number): void {
    const list = this.controllable();
    if (list.length === 0) return;
    const i = this.controlled ? list.indexOf(this.controlled) : -1;
    const next = list[(i + step + list.length * 2) % list.length];
    if (next && next !== this.controlled) this.control(next);
  }

  private splitControlled(): void {
    const l = this.controlled;
    if (!l) return;
    const r = this.network.split(l, this.ctx);
    if (!r.ok) {
      this.d.toast(r.reason);
      return;
    }
    this.d.toast(`${l.name} splits into ${r.children.map((c) => c.name).join(' and ')} · -${l.t.SplitEnergy} Energy`);
    this.control(r.children[0]);
  }

  private stopControlled(): void {
    const l = this.controlled;
    if (l) l.autoRetract = false;
    this.tapAct.cancel(this.tapAct.autoGrow.active ? 'Stopped growing' : '');
    this.controlHud.releaseAll();
    this.input.reset();
  }

  private openOverview(): void {
    if (this.overview.isOpen) return;
    this.controlHud.releaseAll();
    const t = this.d.data.tuning.Time;
    this.overviewSlow = this.d.clock.timeScale.push(t.SettingsTimeScale, t.SlowEaseSeconds);
    this.overview.open();
    this.overviewRefresh = OVERVIEW_REFRESH_SECONDS;
  }

  private closeOverview(): void {
    if (this.overviewSlow >= 0) this.d.clock.timeScale.release(this.overviewSlow);
    this.overviewSlow = -1;
  }

  // ---------------------------------------------------------------- actions
  private result(r: { ok: boolean; message: string }): void {
    if (r.message) this.d.toast(r.message);
    this.hudRefresh = HUD_REFRESH_SECONDS;
    this.cardRefresh = Ui.panelRefreshSeconds;
  }

  private runAction(id: LimbActionId): void {
    const l = this.controlled;
    if (!l) return;
    // Action motion: the tip shoots at the thing first, then the action runs (limbLunge.ts). Only for an action the
    // HUD shows as available, so a refused action does not move the limb.
    const target = isLungeAction(id) && this.actionEnabled.get(id) ? lungeTarget(l, id, this.world, this.g.Lunge) : null;
    this.lunge.start(l, target, () => this.doAction(l, id));
  }

  private doAction(l: Limb, id: LimbActionId): void {
    if (!this.network.limbs.includes(l)) return;
    const at = l.tip().clone(); // before the action (Break removes the rock, Grab may move things)
    let r: { ok: boolean; message: string };
    if (id === 'drip_essence' && this.pondDrip) r = this.pondDrip.run(l, id);
    else if (FRUIT_ACTIONS.has(id) && this.fruit) r = this.fruit.runLimb(l, id);
    else if (id === 'plant_seed') r = this.plantSeed(l);
    else if (isRootSurfaceAction(id)) r = runRootSurfaceAction(l, id, this.world);
    else if (isGrabAction(id)) r = runGrabAction(l, id, this.world);
    else if (isLinkedSourceAction(id)) r = runLinkedSourceAction(l, id, this.world, (from, res, n) => this.world.wisp(from, { Resource: res, Amount: n }));
    else r = TYPE_ACTIONS.has(id) ? this.branchTypes.run(l, id) : runLimbAction(l, id, this.world);
    this.result(r);
    const fx = isRootSurfaceAction(id) ? (SURFACE_FX[id] as LimbActionId) : id === 'source_absorb' ? 'absorb' : id === 'source_connect' ? 'connect' : id;
    if (r.ok) this.d.actionFx?.(fx, at);
    // The controlled root's tip glows and sheds crumbs for a moment (tipAura.ts).
    if (r.ok && l === this.controlled && l.kind === 'root' && (fx === 'sense' || fx === 'absorb' || fx === 'connect')) this.visuals.tipAura.pulse();
  }

  private cardAction(id: string): void {
    const l = this.card.limb;
    if (!l) return;
    if (id.startsWith('type:')) {
      const type = id.slice(5) as (typeof TYPE_CHOICES)[number];
      const r = setBranchType(l, type, this.world);
      this.d.toast(r.message);
      if (r.ok) this.card.choosingType = false;
      this.refreshCard();
      return;
    }
    switch (id) {
      case 'control':
        this.control(l);
        return;
      case 'uncombine':
        this.uncombineLimb(l);
        this.refreshCard();
        return;
      case 'split': {
        if (l === this.controlled) {
          this.splitControlled(); // steering moves on to the first new tip (and the sheet closes)
          return;
        }
        const r = this.network.split(l, this.ctx);
        this.d.toast(r.ok ? `${l.name} splits into ${r.children.map((c) => c.name).join(' and ')} · -${l.t.SplitEnergy} Energy` : r.reason);
        break;
      }
      case 'retract': {
        const why = this.network.retractBlock(l);
        if (why) this.d.toast(why);
        else if (l.length <= (l.parent ? 0 : l.t.MinLength) + 1e-3) this.d.toast(`${l.name} is as short as it can be`);
        else {
          l.autoRetract = true;
          this.d.toast(`${l.name} pulls back (heals as it goes)`);
        }
        break;
      }
      case 'stop':
        l.autoRetract = false;
        break;
      case 'taproot':
        if (l.kind === 'root' && this.taprootUnlocked() && !l.inTaproot) {
          this.network.taprootId = l.id;
          this.network.applyMods();
          this.d.toast(`${l.name} is now the Taproot`);
          this.d.save();
        }
        break;
      case 'inspect':
        this.card.showDetails = !this.card.showDetails;
        break;
      case 'type':
        this.card.choosingType = true;
        break;
      case 'back':
        this.card.choosingType = false;
        break;
      case 'drip_essence':
        if (this.pondDrip) this.result(this.pondDrip.run(l, id));
        break;
      default:
        break;
    }
    this.refreshCard();
  }

  // ---------------------------------------------------------------- text
  private kindLabel(l: Limb): string {
    if (l.kind === 'root') return 'Root';
    if (l.kind === 'vine') return 'Vine';
    return l.type === 'none' ? 'Branch' : `${BRANCH_TYPE_LABEL[l.type]} Branch`;
  }

  /** "Root 1a", "Branch 2 · Fruit" (the name already says root / branch). */
  private fullName(l: Limb): string {
    return l.kind === 'branch' && l.type !== 'none' ? `${l.name} · ${BRANCH_TYPE_LABEL[l.type]}` : l.name;
  }

  private statusWord(l: Limb): string {
    if (l.autoRetract && !l.withered) return 'Pulling back';
    if (l.type === 'fruit' && l.kind === 'branch' && !l.sealed) {
      const pct = Math.floor(l.fruit * 100);
      return `${ACTIVITY_LABEL[l.activity] ?? l.activity} · fruit ${pct >= 100 ? 'ripe' : `${pct}%`}`;
    }
    return ACTIVITY_LABEL[l.activity] ?? l.activity;
  }

  private lengthText(l: Limb): string {
    return `${fmt1(l.length)} / ${fmt1(this.network.maxLength(l, this.ctx.rootReachBonus, this.ctx.branchReachBonus ?? 0, this.ctx.vineReachBonus ?? 0))} m`;
  }

  private refreshCard(): void {
    const l = this.card.limb;
    if (!l || !this.card.isOpen) return;
    const res = this.d.tree().resources;
    const t = l.t;
    const lines = [
      `Length ${this.lengthText(l)} · ${cm(l.baseRadius)} cm thick`,
      `Health ${fmt1(l.health)} / ${fmt1(l.maxHealth)} · ${fmt1(growthSpeed(l, this.ctx.boostFactor))} m/s · ${fmt1(costPerMetre(t, l.baseRadius))} Energy/m`,
    ];
    if (l.kind === 'root') lines.push(`Absorb x${absorbEfficiency(l).toFixed(2)} · Deep Roots +${Math.round(this.ctx.rootReachBonus * 100)}%`);
    if (l.inTaproot) {
      const combo = this.network.taprootCombo(l);
      lines.push(`Taproot · ${fmt1(this.network.tipDepth(l))} m deep · absorb +${Math.round((l.absorbFactor - 1) * 100)}% · health +${Math.round((l.healthFactor - 1) * 100)}%${combo > 1 ? ` · combined ×${combo.toFixed(2)}` : ''}`);
    }
    if (l.kind === 'root' && l.extraDepth > 0) lines.push(`Digging Roots · digs to ${fmt1(this.field.t.MaxDepth + l.extraDepth)} m`);
    else lines.push(`Leaves ${this.branchTypes.totalLeaves()} (+${this.branchTypes.leafRegenPerSecond().toFixed(2)} Energy/s total)`);
    if (this.card.showDetails) {
      lines.push(`Tips ${this.network.tipCount(l.kind)} / ${this.network.maxTips(l.kind)} · all ${l.kind}s ${fmt1(this.network.totalLength(l.kind))} m`);
      const conn = l.connection !== null ? this.field.byId(l.connection) : undefined;
      if (conn) lines.push(`Tapped into ${conn.label}`);
      if (l.held) lines.push(`Holding ${l.held.source === 'underground' ? (this.field.byId(l.held.id)?.label ?? 'something') : 'a surface item'}`);
    }
    const actions: LimbCardAction[] = [];
    if (this.card.choosingType && l.kind === 'branch') {
      for (const type of TYPE_CHOICES) {
        const lock = typeLockReason(type, this.world);
        const detail = lock || (l.type === type ? 'Current type' : TYPE_HINT[type]);
        actions.push({ id: `type:${type}`, label: BRANCH_TYPE_LABEL[type], detail, icon: BRANCH_TYPE_ICON[type], enabled: !lock });
      }
      actions.push({ id: 'back', label: 'Back', detail: 'Keep it as it is', icon: 'Close', enabled: true });
    } else {
      const sealedWhy = l.sealed ? `Split - control ${this.network.children(l).map((k) => k.name).join(' / ')}` : '';
      actions.push({ id: 'control', label: 'Control', detail: sealedWhy || (this.group.has(l) ? 'Steer the whole pile from this one' : 'Steer the tip yourself'), icon: 'View', enabled: true });
      if (this.group.has(l)) {
        const main = l === this.group.main;
        actions.push({ id: 'uncombine', label: main ? 'Uncombine all' : 'Uncombine', detail: main ? `All ${this.group.size} go back home` : 'This one goes back home', icon: 'Close', enabled: true });
      }
      const splitWhy = this.network.splitBlock(l, res);
      actions.push({ id: 'split', label: 'Split', detail: splitWhy || `Two thinner tips · ${t.SplitEnergy} Energy`, icon: 'ConnectRoot', enabled: !splitWhy });
      if (l.autoRetract) actions.push({ id: 'stop', label: 'Stop', detail: 'Stop pulling back', icon: 'Close', enabled: true });
      else {
        const why = this.network.retractBlock(l);
        actions.push({ id: 'retract', label: 'Retract', detail: why || 'Pull back and heal', icon: 'Absorb', enabled: !why });
      }
      actions.push({ id: 'inspect', label: this.card.showDetails ? 'Less' : 'Inspect', detail: this.card.showDetails ? 'Hide details' : 'More numbers', icon: 'Inspect', enabled: true });
      if (l.kind === 'root' && this.taprootUnlocked()) {
        const isTap = this.network.taprootId === l.id;
        const detail = isTap ? 'This root is the Taproot' : l.inTaproot ? 'Split from the Taproot' : this.network.taprootId !== null ? 'Move the Taproot here' : 'Grows deep: more health, absorbs more the deeper it is';
        actions.push({ id: 'taproot', label: isTap ? 'Taproot' : 'Make Taproot', detail, icon: 'ConnectRoot', enabled: !l.inTaproot });
      }
      if (l.kind === 'branch') actions.push({ id: 'type', label: 'Type', detail: `Now: ${BRANCH_TYPE_LABEL[l.type]}`, icon: BRANCH_TYPE_ICON[l.type], enabled: true });
      if (this.pondDrip) actions.push(...this.pondDrip.actions(l));
    }
    this.card.render({
      title: l.name,
      category: `${this.kindLabel(l).toUpperCase()} · ${this.statusWord(l)}`,
      icon: l.kind === 'root' ? 'ConnectRoot' : BRANCH_TYPE_ICON[l.type],
      body: lines.join('\n'),
      actions,
    });
  }

  private refreshControlHud(): void {
    const l = this.controlled;
    if (!l) return;
    const res = this.d.tree().resources;
    const t = l.t;
    const g = l.group;
    const perM = g ? g.energyPerMetre : costPerMetre(t, l.baseRadius);
    const combo = g ? `Combined: ${g.size} limbs · ×${g.strength} damage · +${fmt1(g.lengthRate)} m per m · ` : '';
    const heldIt = l.carrying !== null ? this.world.surfaceItems.find((x) => x.interactable.index === l.carrying)?.interactable : null;
    const holding = heldIt ? `Holding ${heldIt.definition?.DisplayName ?? ''}${heldIt.getLevel() > 0 ? ` L${heldIt.getLevel()}` : ''} · struggle ${Math.round(l.struggle * 100)}%${l.choking ? ` · choking (${fmt1(heldIt.getHealth())} HP)` : ''} · ` : '';
    const line = `${holding}${combo}${this.lengthText(l)} · ${fmt1(perM)} Energy/m · HP ${fmt1(l.health)}/${fmt1(l.maxHealth)} · ${this.statusWord(l)}`;
    this.controlHud.setCombine(this.group.picking, this.group.size, !this.group.main || this.group.main === l);
    let warn = l.blockReason;
    if (!warn && l.withered) warn = 'Withered - pull it back to heal';
    if (!warn && res.get('NatureEnergy') < 0.05) warn = 'No Nature Energy - growth stopped';
    const splitWhy = this.network.splitBlock(l, res);
    const tips = `${this.network.tipCount(l.kind)}/${this.network.maxTips(l.kind)} tips`;
    const auto = this.tapAct.status();
    this.controlHud.setStatus(`${this.fullName(l)} · ${auto || tips}`, line, warn, !splitWhy, splitWhy);
    const nest = l.kind === 'root' ? this.nests.nestAt(l.tip()) : null;
    const cave = l.kind === 'root' && !nest ? this.caves.caveAt(l.tip()) : null;
    this.controlHud.setNest(nest ? this.nests.describe(nest) : cave ? this.caves.describe(cave, l.tip()) : null);
    this.tapAct.refresh();
    const views =
      l.kind === 'root'
        ? [...rootActions(l, this.world), ...linkedSourceViews(l, this.world), ...rootSurfaceActions(l, this.world)]
        : l.kind === 'vine'
          ? [...grabActions(l, this.world), ...branchGrabActions(l, this.world)] // vines grab like branches; no branch types / pond drip
          : [...grabActions(l, this.world), ...branchGrabActions(l, this.world), ...this.branchTypes.actions(l), ...(this.pondDrip?.actions(l) ?? [])];
    if (this.fruit) views.push(...this.fruit.actions(l));
    views.push(...this.seedActions(l));
    const list: ControlAction[] = views.map((v) => ({ id: v.id, label: v.label, detail: v.detail, icon: v.icon, enabled: v.enabled }));
    this.actionEnabled = new Map(list.map((a) => [a.id, a.enabled]));
    this.controlHud.setActions(list);
  }

  private refreshOverview(): void {
    const now = this.d.clock.worldTime;
    // Sub-limbs right under the limb they split from, indented (user 2026-12-06).
    const rows: NetworkRow[] = treeOrder(this.network.limbs).map((l) => ({
      limb: l,
      depth: limbDepth(l),
      title: this.fullName(l),
      detail: `${this.lengthText(l)} · HP ${fmt1(l.health)}/${fmt1(l.maxHealth)} · ${this.statusWord(l)}${l.inTaproot ? ' · Taproot' : ''}`,
      warn: l.withered || l.health < l.maxHealth * 0.5,
    }));
    const tips = this.network.limbs.filter((l) => !l.sealed).map((l) => l.tip());
    const reach = this.g.Roots.ReachRadius * 2;
    const objects = this.field.objects.filter((o) => !o.gone && (o.sensedUntil > now || tips.some((p) => p.distanceTo(o.pos) <= o.radius + reach)));
    const summary =
      `Roots ${this.network.tipCount('root')}/${this.network.maxTips('root')} tips · ${fmt1(this.network.totalLength('root'))} m\n` +
      `Branches ${this.network.tipCount('branch')}/${this.network.maxTips('branch')} tips · ${this.branchTypes.totalLeaves()} leaves` +
      (this.network.vineCount() > 0 ? `\nVines ${this.network.tipCount('vine')}/${this.network.maxTips('vine')} tips · ${fmt1(this.network.totalLength('vine'))} m` : '');
    const origin = this.network.limbs[0]?.base() ?? new THREE.Vector3();
    let extent = 0;
    for (const l of this.network.limbs) for (const p of l.points) extent = Math.max(extent, Math.hypot(p.x - origin.x, p.z - origin.z));
    const mapRadius = Math.min(Math.max(extent * MAP_MARGIN, MAP_MIN_RADIUS), this.g.Underground.RootAreaHalfExtent);
    this.overview.render(this.network.limbs, rows, objects, this.selected ?? this.controlled, summary, mapRadius);
  }

  // ---------------------------------------------------------------- input
  /** Tree view tap: closest limb under the screen point (null if none). */
  pickAt(x: number, y: number, w: number, h: number): { limb: Limb; distance: number } | null {
    const ndc = new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1);
    const ray = new THREE.Raycaster();
    this.d.camera.updateMatrixWorld();
    ray.setFromCamera(ndc, this.d.camera);
    return this.visuals.pick(ray.ray);
  }

  /** Control-mode tap: opens the tap-to-act card for what is under the finger. */
  tapControl(x: number, y: number, w: number, h: number): boolean {
    if (this.mode !== 'control') return false;
    if (this.group.picking && this.controlled) {
      const hit = this.pickAt(x, y, w, h)?.limb ?? this.nearestOnScreen(this.controlled, x, y, w, h);
      if (hit) this.d.toast(this.group.toggle(this.controlled, hit));
      else this.d.toast('Tap another limb to combine it (or Done)');
      this.group.apply((l) => this.network.limbs.includes(l));
      this.hudRefresh = 0;
      return true;
    }
    return this.tapAct.tap(x, y, w, h);
  }

  /** Combine picking: the same-kind limb whose path passes closest to the tap on screen, within
   *  CombinePickFraction of the screen height (thin branches are hard to hit exactly). */
  private nearestOnScreen(lead: Limb, x: number, y: number, w: number, h: number): Limb | null {
    this.d.camera.updateMatrixWorld();
    const v = new THREE.Vector3();
    let best: Limb | null = null;
    let bestD = h * CombinePick.screenFraction;
    for (const l of this.network.limbs) {
      if (l === lead || l.kind !== lead.kind || l.sealed) continue;
      for (const p of l.points) {
        v.copy(p).project(this.d.camera);
        if (v.z >= 1) continue;
        const d = Math.hypot((v.x * 0.5 + 0.5) * w - x, (-v.y * 0.5 + 0.5) * h - y);
        if (d < bestD) {
          bestD = d;
          best = l;
        }
      }
    }
    return best;
  }

  /** Combine button: tap-to-add on / off. */
  private toggleCombine(): void {
    const l = this.controlled;
    if (!l) return;
    this.group.picking = !this.group.picking;
    if (this.group.picking) {
      const same = this.network.limbs.filter((o) => o !== l && o.kind === l.kind && !o.sealed && !o.withered).length;
      this.d.toast(same > 0 ? `Tap other ${l.kind === 'branch' ? 'branches' : `${l.kind}s`} to combine them with ${l.name} · tap Done when finished` : `No other ${l.kind} to combine with`);
    }
    this.hudRefresh = 0;
  }

  /** Uncombine button: the limb you steer goes back home (on the main limb: every member does). */
  private uncombine(): void {
    if (this.controlled) this.uncombineLimb(this.controlled);
  }

  /** `l` leaves the pile and pulls back to where it joined; on the main the whole pile ends. If it was the steered
   *  limb (not the main), steering goes back to the main. */
  private uncombineLimb(l: Limb): void {
    if (!this.group.has(l)) return;
    const main = this.group.main;
    this.d.toast(this.group.leave(l));
    if (l === this.controlled && main && main !== l && this.alive(main)) this.control(main);
    this.hudRefresh = 0;
  }

  /** Top of the joystick (UI units), for placing the skill bar above it in control mode. */
  get joystickTop(): number {
    return this.controlHud.joystickTop;
  }

  /** Returns true when the drag was used here (control mode). */
  look(dx: number, dy: number, h: number): boolean {
    if (this.mode !== 'control') return false;
    const rig = this.d.rig;
    const invertY = lookInvertY(rig.invertY); // drag up = look down (DragLook)
    this.controlCamera.addLookDrag(dx, dy, h, this.d.data.tuning.Camera.DegreesPerScreenHeight, rig.sensitivity, invertY);
    return true;
  }

  releaseInput(): void {
    this.controlHud.releaseAll();
    this.input.reset();
  }

  // ---------------------------------------------------------------- frame
  /** World time: growth, effects, soil creatures, branch types. */
  updateWorld(dt: number): void {
    const ug = this.d.tree().upgrades;
    this.ctx.rootReachBonus = ug.bonus('RootReach');
    this.ctx.branchReachBonus = ug.bonus('BranchReach');
    this.ctx.vineReachBonus = ug.bonus('VineReach');
    this.network.mods = limbMods((e) => ug.bonus(e));
    // Creeping Vines: one vine on the trunk per level (bought levels sprout at once; vines are never removed).
    while (this.network.vineCount() < this.network.mods.vineCount) this.network.addVine(this.ctx.space('vine'));
    this.network.applyMods();
    this.group.apply((l) => this.network.limbs.includes(l));
    let steer = NO_STEER;
    if (this.mode === 'control' && this.controlled) {
      // Left / right turn the view; growing heads toward where the view points.
      const s = this.input.steer();
      const kt = this.controlled.t;
      this.controlCamera.turnView(s.turn, s.vertical, dt, kt.TurnRateDeg, kt.PitchRateDeg);
      steer = this.tapAct.step(dt, s) ?? { forward: s.forward, turn: 0, vertical: 0, aim: this.controlCamera.aim };
    }
    const lunging = this.lunge.limb;
    this.lunge.step(dt, this.network, this.ctx);
    // The limb you steer never pulls back out of existence: you leave it when you leave it (user 2026-12-12).
    if (steer.forward < 0 && this.controlled) steer = { ...steer, floor: this.controlled.parent ? this.g.Path.SteeredStubLength : 0 };
    const follow = this.followInputs(steer.forward);
    for (const l of [...this.network.limbs]) {
      if (!this.network.limbs.includes(l)) continue;
      const r = this.network.step(l, l === lunging ? NO_STEER : l === this.controlled ? steer : (follow.get(l) ?? NO_STEER), dt, this.ctx);
      if (follow.has(l) && /^Max length/.test(l.blockReason)) {
        // Out of length on the way: it leaves the pile and goes back home.
        this.d.toast(`${l.name} ran out of length · ${this.group.leave(l)}`);
      }
      if (r.removed) this.limbRemoved(l);
      else if (l.autoRetract && l.length <= (l.parent ? 0 : l.t.MinLength) + 1e-3) {
        l.autoRetract = false;
        this.d.toast(`${l.name} is pulled back`);
      }
    }
    this.tunnels.update(this.network.limbs);
    this.dirt.update(this.network.limbs);
    this.groundDamage.update(this.network.limbs);
    this.scenery.update(this.network.limbs);
    tickLimbEffects(this.world, dt);
    tickRootSurface(this.world, dt);
    tickGrab(this.world, dt);
    tickLinkedSources(this.world, dt);
    this.nests.update(dt, this.network);
    this.caves.update(); // after the nests' first placement
    this.soil.update(dt, this.network, (c, limb) => {
      const now = this.d.clock.realTime;
      if (now - (this.biteNoticeAt.get(limb.id) ?? -Infinity) < BITE_NOTICE_SECONDS) return;
      this.biteNoticeAt.set(limb.id, now);
      this.d.toast(limb.withered ? `${limb.name} withered - pull it back to heal` : `A ${c.label} bites ${limb.name} (HP ${fmt1(limb.health)})`);
    });
    this.branchTypes.tick(dt);
  }

  /** The members not being steered grow for real toward their place on the coil round the steered limb (pileFollow.ts). */
  private followInputs(steerForward: number): Map<Limb, SteerInput> {
    const out = new Map<Limb, SteerInput>();
    if (steerForward < -0.05 && this.group.steer === this.controlled) {
      // Pulling the pile back: every member comes back with it, down to where it joined (user 2026-12-12).
      for (const { limb } of this.group.followers()) out.set(limb, { forward: steerForward, turn: 0, vertical: 0, floor: Math.max(this.group.joinedLength(limb), limb.parent ? this.g.Path.SteeredStubLength : 0) });
      this.group.restartFollow();
      return out;
    }
    for (const { limb, state } of this.group.followers()) {
      const share = state.host.bulkStrands > 1 ? BraidLook.coreShare : 1;
      const target = followTarget(GROWTH.Combine, state, limb, share);
      if (target) out.set(limb, { forward: 1, turn: 0, vertical: 0, toward: target, speedScale: GROWTH.Combine.FollowSpeedScale });
    }
    return out;
  }

  private limbRemoved(l: Limb): void {
    if (l.carrying !== null) letGo(l, this.world);
    if (this.selected === l) this.deselect();
    if (this.controlled === l) {
      // Never out to the tree (user 2026-12-12): steer the parent, else a sibling tip, else another limb of its kind.
      const parent = l.parent && this.alive(l.parent) ? l.parent : null;
      const next = parent && !parent.sealed ? parent : (parent && this.network.children(parent).find((k) => !k.sealed)) || this.network.limbs.find((o) => o.kind === l.kind && !o.sealed) || null;
      this.d.toast(`${l.name} is pulled back into ${parent ? parent.name : 'the trunk'}${next ? ` · steering ${next.name}` : ''}`);
      if (next) this.control(next);
      else this.exitControl();
    }
  }

  /** Real time, after the tree-view rig wrote its pose: control camera / return glide. */
  updateCamera(realDt: number): void {
    if (this.mode === 'control' && this.controlled) this.controlCamera.update(realDt, this.controlled);
    else if (this.returning) this.returning = this.controlCamera.update(realDt, null);
    this.controlHud.setFade(this.controlCamera.fade);
  }

  /** Wrapped soil creatures and surface animals, for the coils drawn around them. */
  private coilTargets(): CoilTarget[] {
    const out: CoilTarget[] = [];
    for (const l of this.network.limbs) {
      const thickness = l.tipRadius() * WrapCoilLook.thicknessScale;
      if (l.wrapping !== null) {
        const c = this.soil.byId(l.wrapping);
        if (c?.alive) out.push({ key: l.id, centre: c.pos, radius: WrapCoilLook.soilRadius, thickness });
      } else if (l.surfaceWrap !== null || l.carrying !== null) {
        const idx = l.surfaceWrap ?? l.carrying;
        const it = this.world.surfaceItems.find((x) => x.interactable.index === idx)?.interactable;
        if (it) out.push({ key: l.id, centre: new THREE.Vector3(...it.focusPoint()), radius: Math.min(it.selectRadius, WrapCoilLook.surfaceMaxRadius) * WrapCoilLook.surfaceFit, thickness });
      }
    }
    return out;
  }

  /** Another light under the ground when no root is steered (the spirit down in a tunnel, connected underground phase 2). */
  underLight: (() => THREE.Vector3 | null) | null = null;

  /** Real time, after lighting: visuals, underground atmosphere, HUD. */
  updateVisual(realDt: number, realTime: number, viewportHeightPx: number): void {
    const cam = this.d.camera;
    const tip = this.controlled && this.controlled.kind === 'root' ? this.controlled.tip() : (this.underLight?.() ?? null);
    this.visuals.update(realTime, this.controlled, this.mode === 'tree' ? this.selected : null, this.branchTypes.barriers);
    this.coils.update(this.coilTargets(), realTime);
    this.sceneryView.update(realTime);
    const depth = this.d.forest.ground(cam.position.x, cam.position.z) - cam.position.y;
    this.visuals.atmosphere.setViewport(viewportHeightPx, cam.fov);
    this.visuals.atmosphere.inCave = depth > 0 && !!this.caves.caveAt(cam.position) && this.dirt.isAir(cam.position);
    this.visuals.atmosphere.apply(cam, depth, tip, realTime);
    this.visuals.xray.update(cam, cam.position.y + depth, this.visuals.atmosphere.blend);

    if (this.selected && !this.alive(this.selected)) this.deselect();
    if (this.card.limb && !this.alive(this.card.limb)) this.deselect();
    if (this.card.isOpen) {
      this.cardRefresh += realDt;
      if (this.cardRefresh >= Ui.panelRefreshSeconds) {
        this.cardRefresh = 0;
        this.refreshCard();
      }
    }
    if (this.selected && this.mode === 'tree') {
      const f = this.focusPoint(this.selected);
      this.d.rig.updateFocusPoint([f.x, f.y, f.z]);
    }
    if (this.mode === 'control') {
      this.hudRefresh += realDt;
      if (this.hudRefresh >= HUD_REFRESH_SECONDS) {
        this.hudRefresh = 0;
        this.refreshControlHud();
      }
    }
    if (this.overview.isOpen) {
      this.overviewRefresh += realDt;
      if (this.overviewRefresh >= OVERVIEW_REFRESH_SECONDS) {
        this.overviewRefresh = 0;
        this.refreshOverview();
      }
    }
    this.updateMarkers();
  }

  private updateMarkers(): void {
    const cam = this.d.camera;
    const list: SenseMarker[] = [];
    const now = this.d.clock.worldTime;
    if (this.visuals.atmosphere.blend > 0.5) {
      for (const o of this.field.objects) {
        if (o.gone || o.sensedUntil <= now) continue;
        const dist = Math.min(o.pos.distanceTo(cam.position), MARKER_FAR);
        list.push({ pos: o.pos, label: `${o.label} ${dist.toFixed(0)} m`, kind: 'buried' });
      }
    }
    for (const s of this.branchTypes.sensed) {
      if (!s.it.isAvailable()) continue;
      const lv = s.it.getLevel();
      list.push({ pos: s.pos, label: `${s.it.definition?.DisplayName ?? 'Creature'}${lv > 0 ? ` Lv ${lv}` : ''} ${s.dist.toFixed(0)} m`, kind: 'creature' });
    }
    const hud = this.d.hud;
    if (list.length === 0) this.markers.clear();
    else this.markers.update(list, cam, hud.widthUnits, hud.heightUnits);
  }

  /** Call on resize. */
  layout(clockBottom: number): void {
    const hud = this.d.hud;
    const L = hud.layout;
    this.controlHud.layout(hud.widthUnits, hud.heightUnits, hud.scale, L.safe, L.resourcePanel.x + L.resourcePanel.w);
    this.openButton.style.left = `${L.resourcePanel.x}px`;
    this.openButton.style.top = `${clockBottom + HudMetrics.gap}px`;
    this.openButton.style.width = `${L.resourcePanel.w}px`;
  }

  /** Step 5: spirit fruit on Fruit / Spirit branches (needs Life Essence, so app.ts attaches it). */
  attachSpirit(t: EssenceTuning, host: SpiritHost): void {
    this.branchTypes.spirit = new SpiritFruitSystem(this.world, t, host);
  }

  /** Linked underground sources (user 2026-12-06): essence aquifers need the ponds and Life Essence. */
  attachLinkedSources(ponds: LinkedPonds, essence: LifeEssence): void {
    linkedWorld.ponds = ponds;
    linkedWorld.essence = essence;
    this.visuals.objects.golden = (o) => o.link?.type === 'pond' && (ponds.ponds[o.link.pond]?.essence ?? 0) > 0;
  }

  /** Step 5b: Drip Essence from a branch over a pond. */
  pondDrip: PondDripSystem | null = null;
  attachPondDrip(t: EssenceTuning, host: PondDripHost): void {
    this.pondDrip = new PondDripSystem(t, host);
  }

  /** Fruit: drop stocked fruit from a branch tip; roots drink Spirit Blooms. */
  fruit: FruitActions | null = null;
  attachFruit(f: FruitActions): void {
    this.fruit = f;
  }

  /** Seed Nurture: buried seeds are kept; branches plant them from the tip. */
  seeds: SeedNurture | null = null;
  attachSeeds(s: SeedNurture): void {
    this.seeds = s;
    this.world.keepSeed = () => s.keepSeed();
  }

  private seedActions(l: Limb): LimbActionView[] {
    const s = this.seeds;
    if (!s || l.kind !== 'branch' || l.sealed || s.level <= 0) return [];
    const tip = l.tip();
    const why = l.withered ? 'Withered - pull it back to heal' : s.plantBlock(tip.x, tip.z);
    return [{ id: 'plant_seed', label: 'Plant Seed', detail: why || `${s.stock} in stock · a helper tree in ${s.t.GrowDays} days`, icon: 'Seed', enabled: !why }];
  }

  private plantSeed(l: Limb): { ok: boolean; message: string } {
    const s = this.seeds;
    if (!s) return { ok: false, message: '' };
    const tip = l.tip();
    const why = s.plantBlock(tip.x, tip.z);
    if (why || !s.plant(tip.x, tip.y, tip.z)) return { ok: false, message: why };
    this.d.save();
    return { ok: true, message: `${l.name} lets a seed fall` };
  }

  /** Taproot (upgrade) bought: roots get a Make Taproot button. */
  private taprootUnlocked(): boolean {
    const ug = this.d.tree().upgrades;
    return ug.bonus('TaprootDepth') > 0 || ug.bonus('TaprootHealth') > 0;
  }

  // ---------------------------------------------------------------- save
  toSave(): GrowthSaveData {
    return { limbs: this.network.toSave(), underground: this.field.toSave(), taproot: this.network.taprootId, tunnels: this.tunnels.toSave(), dirt: this.dirt.toSave(), nests: this.nests.toSave(), caves: this.caves.toSave(), ground: this.groundDamage.toSave(), scenery: this.scenery.toSave() };
  }

  restore(s: GrowthSaveData | undefined): void {
    if (!s) return;
    this.scenery.restore(s.scenery);
    this.field.restore(s.underground);
    if (!this.network.restore(s.limbs)) return;
    this.network.taprootId = typeof s.taproot === 'number' ? s.taproot : null;
    this.tunnels.restore(s.tunnels);
    this.dirt.restore(s.dirt);
    this.nests.restore(s.nests);
    this.caves.restore(s.caves);
    this.groundDamage.restore(s.ground);
    // Held / connected things that no longer exist are let go.
    for (const l of this.network.limbs) {
      if (l.connection !== null && !this.field.byId(l.connection)) l.connection = null;
      if (l.held?.source === 'underground' && !this.field.byId(l.held.id)) l.held = null;
      this.network.updateActivity(l);
    }
  }

  // ---------------------------------------------------------------- test hooks
  debugInfo(): object {
    const res = this.d.tree().resources;
    return {
      mode: this.mode,
      controlled: this.controlled?.id ?? null,
      selected: this.selected?.id ?? null,
      energy: res.get('NatureEnergy'),
      blend: this.visuals.atmosphere.blend,
      overview: this.overview.isOpen,
      card: this.card.isOpen,
      gliding: this.controlCamera.gliding,
      limbs: this.network.limbs.map((l) => ({
        id: l.id,
        name: l.name,
        kind: l.kind,
        type: l.type,
        length: l.length,
        tip: l.tip().toArray(),
        activity: l.activity,
        sealed: l.sealed,
        withered: l.withered,
        held: l.held,
        block: l.blockReason,
      })),
    };
  }

  /** Screen point (CSS px) of a limb's flare / tip, or null when off screen. */
  debugLimbScreenPoint(id: number, where: 'focus' | 'tip' = 'focus'): { x: number; y: number } | null {
    const l = this.network.byId(id);
    if (!l) return null;
    this.d.camera.updateMatrixWorld();
    const p = (where === 'tip' ? l.tip().clone() : this.focusPoint(l)).project(this.d.camera);
    if (p.z >= 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight };
  }

  /** Test-only: moves the nearest object of a kind next to the controlled tip (to reach it quickly). */
  debugBringNear(kind: string): boolean {
    const l = this.controlled;
    if (!l) return false;
    const tip = l.tip();
    const ahead = new THREE.Vector3(Math.cos((l.yaw * Math.PI) / 180), 0, Math.sin((l.yaw * Math.PI) / 180));
    if (l.kind === 'root') {
      const o = this.field.nearest(tip, 1e3, (x) => x.kind === kind && !x.gone);
      if (!o) return false;
      this.field.moveTo(o.obj, tip.clone().addScaledVector(ahead, o.obj.radius + 0.12));
      return true;
    }
    const i = this.d.forest.interactables.findIndex((it) => it.id === kind && it.isAvailable());
    if (i < 0) return false;
    const root = this.d.forest.props[i].root;
    const p = tip.clone().addScaledVector(ahead, 0.3);
    root.position.set(p.x, this.d.forest.ground(p.x, p.z), p.z);
    root.updateMatrixWorld(true);
    return true;
  }
}

const TYPE_HINT: Record<string, string> = {
  thorn: 'Strike creatures, thorn barrier',
  fruit: 'Grows fruit that lures creatures',
  mana: 'Draws Mana from motes, boosts roots',
  sensory: 'Feels creatures approaching',
  spirit: 'Slowly grows a spirit fruit',
};
