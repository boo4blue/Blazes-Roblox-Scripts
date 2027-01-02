// Builds the clearing (port of AForestDirector): terrain, merged decor chunks, interactable props,
// creatures, the sapling and magic motes. Geometry comes from the C++ core via WebAssembly. Web only:
// the open world around it (terrain/*: the land and its named areas, its terrain chunks, the
// Greenwood trees and the areas' decor), whose ground matches the core's exactly inside the core
// terrain square.
import * as THREE from 'three';
import type { QualityLevel, QualityPreset } from '../config/webTuning';
import { Render } from '../config/webTuning';
import type { DataStore } from '../data/dataStore';
import { CORE_HALF, WORLD, worldGrid } from '../data/worldTypes';
import type { GameClock } from '../game/clock';
import { Interactable } from '../game/interactable';
import { staticMesh } from '../render/meshAdapter';
import { isCreature, PROP_DEFINITION_IDS, UE_TO_M, type LayoutKey, type Placement, type TreeCoreWasm } from '../wasm/coreBridge';
import { Creature, type CreatureWorld } from './creature';

import { AREA_LIFE } from '../data/areaLifeTypes';
import { AreaPopulation } from './areaLife/areaPopulation';
import { InteractableProp } from './interactableProp';
import { createMoteField } from './moteField';
import { Sapling } from './sapling';
import { AreaDecor, caveMouthSpot } from './terrain/areaDecor';
import { GroundCover } from './terrain/groundCover';
import { MireLandmarks } from './terrain/landmarks/mire';
import { GlowdeepLandmarks } from './terrain/landmarks/glowdeep';
import { HawkCliffsLandmarks } from './terrain/landmarks/hawkcliffs';
import { MonkeyCrownLandmarks } from './terrain/landmarks/monkeycrown';
import { MistveilLandmarks } from './terrain/landmarks/mistveil';
import { SilkhollowLandmarks } from './terrain/landmarks/silkhollow';
import { ElderGroveLandmarks } from './terrain/landmarks/eldergrove';
import { ClearingLandmarks } from './terrain/landmarks/clearing';
import { planLake, planStream, WaterBodies } from './water/waterBodies';
import { buildWaterView } from './water/waterView';
import { strongestArea, type Area } from './terrain/areas';
import { TerrainChunks } from './terrain/terrainChunks';
import { WorldTrees, type ClearSpot } from './terrain/worldDecor';
import { GrassField, grassFieldOn } from './terrain/grassField';
import { groundGrassMaterial } from '../render/groundGrassLook';
import { GrassField as GrassFieldTuning } from '../config/webTuning';

const GRASS_PUSH = GrassFieldTuning.push;
import { planShadeTrees, type AvoidSpot } from './terrain/clearingShadeTrees';
import { createLand } from './terrain/worldHeight';

/** Decor kinds thinned out on weaker quality presets (they never affect prop positions). */
const THINNED_DECOR: LayoutKey[] = ['GrassClumps', 'SmallFerns', 'TinyFlowerPatches'];
const CORE_TREES_REPLACED: LayoutKey[] = ['BroadleafTrees', 'ConiferTrees'];

interface CulledChunk {
  object: THREE.Object3D;
  centre: THREE.Vector3;
  cull: number; // m
}

const UNDER_DRAW_DEPTH = 0.05; // m under the ground at which a creature counts as down in a dug space (drawn underground)

export class Forest {
  readonly root = new THREE.Group();
  readonly sapling: Sapling;
  readonly props: InteractableProp[] = [];
  readonly interactables: Interactable[] = [];
  /** Surface objects hideSurface hid this frame. */
  private readonly hiddenUnder: THREE.Object3D[] = [];
  private readonly keepUnder = new Set<THREE.Object3D>();
  readonly layoutSignature: string;
  /** Ground height (m) at x, z. */
  readonly ground: (x: number, z: number) => number;
  /** Shared with every creature (Step 2 sets its lure hook). */
  readonly creatureWorld: CreatureWorld;
  /** Web: the open-world terrain and trees around the core square. */
  readonly terrain: TerrainChunks;
  readonly trees: WorldTrees;
  readonly decor: AreaDecor;
  readonly cover: GroundCover;
  /** Breath-of-the-Wild-style grass blades (High / Medium). */
  readonly grass: GrassField;
  readonly mire: MireLandmarks;
  readonly mistveil: MistveilLandmarks;
  readonly glowdeep: GlowdeepLandmarks;
  readonly monkeyCrown: MonkeyCrownLandmarks;
  readonly hawkCliffs: HawkCliffsLandmarks;
  readonly silkhollow: SilkhollowLandmarks;
  readonly elderGrove: ElderGroveLandmarks;
  readonly clearing: ClearingLandmarks;
  /** Web: the lake and the stream of the open world (step C). */
  readonly water: WaterBodies;
  /** The named areas of the open world. */
  readonly areas: Area[];
  /** Web: the areas' animals and bosses (step C part 4); their slots follow the layout's props. */
  readonly population: AreaPopulation;
  private culled: CulledChunk[] = [];
  /** Time saved up by props out of view, which update every Render.culledPropUpdateEvery frames. */
  private owed: { world: number; real: number }[] = [];
  private frame = 0;
  private motes: ReturnType<typeof createMoteField>;

  constructor(core: TreeCoreWasm, private data: DataStore, clock: GameClock, quality: QualityPreset, level: QualityLevel) {
    const w = data.tuning.World;
    const values = {} as Record<LayoutKey, number>;
    for (const key of Object.keys(w) as (keyof typeof w)[]) (values as Record<string, number>)[key] = w[key];
    for (const key of THINNED_DECOR) values[key] = Math.round(w[key] * quality.grassFraction);
    // The grass field (terrain/grassField.ts) grows the clearing's grass too on High / Medium.
    if (grassFieldOn(level)) values.GrassClumps = 0;
    // The core's own forest ring (its old faceted tree shapes) is replaced by the stylised Greenwood trees,
    // which now start at WORLD.Trees.Inner (worldDecor.ts): the core places none.
    for (const key of CORE_TREES_REPLACED) values[key] = 0;
    const placements = core.generateLayout(values);
    // ':areas1': the open world's area animals arrived (step C part 4): older saves start over once.
    this.layoutSignature = `${w.Seed}:${placements.length}:areas1`;
    const land = createLand((x, z) => core.groundHeight(x, z), WORLD);
    const ground = land.height;
    this.ground = ground;
    const grid = worldGrid(WORLD, CORE_HALF);
    this.terrain = new TerrainChunks(grid, WORLD.Grid, land, quality.drawDistance);
    this.root.add(this.terrain.group);
    const cave = caveMouthSpot(WORLD, land.areas);
    const stream = cave ? planStream(WORLD.Water, cave, ground, WORLD.Shape.HollowEnd) : null;
    // Built before the trees: canyon walls, gardens, root arches and the stone ring keep trees off.
    this.clearing = new ClearingLandmarks(WORLD, land, stream);
    this.elderGrove = new ElderGroveLandmarks(WORLD, land);
    const keepClear: ClearSpot[] = [...(cave ? [[cave.x, cave.z, WORLD.Decor.CaveMouth.KeepClear] as ClearSpot] : []), ...this.clearing.clearSpots, ...this.elderGrove.clearSpots];
    // A few shade trees inside the clearing, off its ponds and props (clearingShadeTrees.ts).
    const avoid: AvoidSpot[] = [
      ...core.ponds().map((p): AvoidSpot => [p.x, p.z, p.radius]),
      ...placements.filter((p) => !isCreature(p.kind)).map((p): AvoidSpot => [p.position[0], p.position[2], p.radius]),
      ...keepClear,
    ];
    const shade = planShadeTrees(WORLD.Trees, land, avoid);
    this.trees = new WorldTrees(WORLD.Trees, WORLD.Greenwood.Trees, land, grid, level, quality.shadows, keepClear, shade);
    this.root.add(this.trees.group);
    this.areas = land.areas;
    this.decor = new AreaDecor(WORLD, land, grid, level, quality.shadows);
    this.root.add(this.decor.group);
    const lake = planLake(WORLD.Water, land.areas, ground);
    this.water = new WaterBodies(lake, stream, ground);
    const wet = (x: number, z: number) => this.water.near(x, z, 0) !== null || this.clearing.inGarden(x, z);
    this.grass = new GrassField(WORLD, land, wet, level);
    this.root.add(this.grass.group);
    this.cover = new GroundCover(WORLD, land, wet, level, this.grass.enabled);
    this.root.add(this.cover.group);
    this.mire = new MireLandmarks(WORLD, land, lake);
    this.mistveil = new MistveilLandmarks(WORLD, land);
    this.glowdeep = new GlowdeepLandmarks(WORLD, land, stream, cave);
    this.monkeyCrown = new MonkeyCrownLandmarks(WORLD, land);
    this.hawkCliffs = new HawkCliffsLandmarks(WORLD, land);
    this.silkhollow = new SilkhollowLandmarks(WORLD, land);
    this.root.add(this.mire.group, this.mistveil.group, this.glowdeep.group, this.monkeyCrown.group, this.hawkCliffs.group);
    this.root.add(this.silkhollow.group, this.elderGrove.group, this.clearing.group);
    this.root.add(buildWaterView(WORLD.Water, lake, stream, ground));

    // Terrain (receives shadows, casts none).
    const terrainMesh = core.buildTerrain();
    if (terrainMesh) {
      const terrain = staticMesh(terrainMesh, 'surface');
      terrain.material = groundGrassMaterial(); // the ground painted as grass (render/groundGrassLook.ts)
      terrain.receiveShadow = true;
      this.root.add(terrain);
    }

    // Decor chunks: small decor is distance-culled, the forest wall casts shadows.
    const chunkCount = core.buildChunks(w.SmallChunkSize, w.SmallCullDistance, w.TreeSectors, w.TreeLowDetailDistance);
    for (let i = 0; i < chunkCount; i++) {
      const c = core.readChunk(i);
      const group = new THREE.Group();
      group.position.set(...c.origin);
      const small = c.cullDistance > 0;
      for (const [m, kind] of [[c.surface, 'surface'], [c.foliage, 'foliage']] as const) {
        if (!m) continue;
        const mesh = staticMesh(m, kind);
        mesh.castShadow = !small;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      this.root.add(group);
      if (small) this.culled.push({ object: group, centre: new THREE.Vector3(...c.origin), cull: c.cullDistance });
    }
    core.freeChunks();

    // Sapling at the clearing centre.
    const interaction = data.tuning.Interaction;
    this.sapling = new Sapling(core, w, ground(0, 0), interaction.GainPulseSeconds);
    this.root.add(this.sapling.group);

    // Props and creatures.
    const highlight = new THREE.Color(interaction.HighlightColor.R, interaction.HighlightColor.G, interaction.HighlightColor.B);
    const creatureWorld: CreatureWorld = (this.creatureWorld = {
      ground,
      clearingRadius: w.ClearingRadius * UE_TO_M,
      ponds: core.ponds(),
      tree: this.sapling.group.position.clone(),
      roam: { radius: WORLD.Walk.Radius, maxClimb: Math.tan((WORLD.Walk.MaxSlopeDeg * Math.PI) / 180) },
    });
    const propCull = w.PropCullDistance * UE_TO_M;
    for (const p of placements) {
      const meshes = core.buildProp(p.index, interaction.MinSelectRadius);
      const prop = isCreature(p.kind)
        ? new Creature(p, meshes, data.tuning.Creatures, creatureWorld, propCull)
        : new InteractableProp(p, meshes, interaction.RegrowSeconds, propCull);
      const it = this.makeInteractable(p, PROP_DEFINITION_IDS[p.kind], prop, clock);
      prop.bind(it, highlight, interaction.HighlightPulseSpeed);
      this.root.add(prop.root);
      this.props.push(prop);
      this.interactables.push(it);
    }

    // The areas' animals: every slot exists from the start (stable save keys); unused ones stay hidden.
    this.population = new AreaPopulation(AREA_LIFE, land.areas, ground, creatureWorld, data.tuning.Creatures, propCull);
    for (const s of this.population.slots) {
      const it = this.makeInteractable(s.creature.placement, s.definitionId, s.creature, clock);
      s.it = it;
      s.creature.bind(it, highlight, interaction.HighlightPulseSpeed);
      this.root.add(s.creature.root);
      this.props.push(s.creature);
      this.interactables.push(it);
    }

    this.motes = createMoteField(w.MagicMotes, w.MagicMoteRadius, w.Seed, ground);
    this.root.add(this.motes.points);
  }

  private makeInteractable(p: Placement, definitionId: string, prop: InteractableProp, clock: GameClock): Interactable {
    return new Interactable(
      p.index,
      definitionId,
      this.data,
      clock,
      () => prop.focusPoint(),
      prop.selectRadius,
      () => {
        const o = prop.root.position;
        return [o.x, o.y, o.z];
      },
      p.radius,
    );
  }

  /** Id of the named area (x, z) mostly belongs to, or null in the plain forest / the clearing. */
  areaAt(x: number, z: number): string | null {
    return strongestArea(this.areas, x, z)?.t.Id ?? null;
  }

  /** Magic motes whose resting spot is within r of p (they drift ~0.4 m around it). */
  motesNear(p: THREE.Vector3, r: number): number {
    const a = this.motes.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const r2 = r * r;
    let n = 0;
    for (let i = 0; i < a.count; i++) {
      const dx = a.getX(i) - p.x;
      const dy = a.getY(i) - p.y;
      const dz = a.getZ(i) - p.z;
      if (dx * dx + dy * dy + dz * dz <= r2) n++;
    }
    return n;
  }

  /** Point size for motes depends on the projection (call on resize / FOV change). */
  setViewport(heightPx: number, fovDeg: number): void {
    const focalPx = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.motes.uniforms.uScale.value = Render.moteGlowScale * 2 * UE_TO_M * focalPx;
    this.mire.glow.setScale(focalPx);
    this.mistveil.glow.setScale(focalPx);
    this.glowdeep.glow.setScale(focalPx);
    this.elderGrove.glow.setScale(focalPx);
  }

  /** The camera is deep underground (UndergroundAtmosphere): everything on the surface is hidden for this frame,
   *  except the creatures down in the dug spaces (connected underground phase 3), which stay drawn. Shown again at
   *  the start of the next update, so the culling and the props' update cadence read the same as before. */
  hideSurface(hidden: boolean): void {
    this.showSurface();
    if (!hidden) return;
    const keep = this.underRoots(); // once per frame (it asks the ground height for every creature)
    for (const c of this.root.children) {
      if (!c.visible || keep.has(c)) continue;
      c.visible = false;
      this.hiddenUnder.push(c);
    }
  }

  private showSurface(): void {
    for (const o of this.hiddenUnder) o.visible = true;
    this.hiddenUnder.length = 0;
  }

  private underRoots(): Set<THREE.Object3D> {
    const s = this.keepUnder;
    s.clear();
    for (const p of this.props) {
      if (!(p instanceof Creature)) continue;
      const r = p.root.position;
      // Walking the dug spaces, or a wild flyer hovering down a cave mouth (it does not take the walk steps).
      if (p.under.under || r.y < this.ground(r.x, r.z) - UNDER_DRAW_DEPTH) s.add(p.root);
    }
    return s;
  }

  /** Fight slow-mo (game/bulletTime.ts): per-creature multiplier on the world dt (you at full speed, foes by speed). */
  dtScale: ((it: Interactable) => number) | null = null;

  update(worldDt: number, worldTime: number, realDt: number, realTime: number): void {
    this.showSurface();
    const every = Math.max(1, Render.culledPropUpdateEvery);
    this.frame++;
    for (let i = 0; i < this.props.length; i++) {
      const it = this.interactables[i];
      if (it.isDormant()) continue; // hidden with no comeback (e.g. an unused area slot)
      const prop = this.props[i];
      let wdt = worldDt;
      let rdt = realDt;
      if (!prop.root.visible && !it.selected) {
        // Out of view: save the time up and catch up on this prop's turn (spread over the frames).
        const o = (this.owed[i] ??= { world: 0, real: 0 });
        o.world += worldDt;
        o.real += realDt;
        if ((this.frame + i) % every !== 0) continue;
        wdt = o.world;
        rdt = o.real;
        o.world = 0;
        o.real = 0;
      } else if (this.owed[i] && (this.owed[i].world > 0 || this.owed[i].real > 0)) {
        wdt += this.owed[i].world;
        rdt += this.owed[i].real;
        this.owed[i].world = 0;
        this.owed[i].real = 0;
      }
      if (this.dtScale) wdt *= this.dtScale(it);
      it.tick(wdt);
      prop.update(wdt, worldTime, rdt, realTime);
    }
    this.sapling.update(realDt, realTime);
    this.motes.uniforms.uTime.value = worldTime;
  }

  /** Creatures on the ground near the camera, nearest first, as grass pushers (x, feet y, z, radius). */
  private grassPushers(cam: THREE.Vector3): [number, number, number, number][] {
    const push = GRASS_PUSH;
    const out: [number, number, number, number, number][] = [];
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      if (!(prop instanceof Creature) || !prop.root.visible || this.interactables[i].isDormant()) continue;
      const p = prop.root.position;
      const d = p.distanceToSquared(cam);
      if (d > push.reach * push.reach) continue;
      if (p.y - this.ground(p.x, p.z) > push.feet) continue; // flying
      out.push([p.x, p.y, p.z, push.radius, d]);
    }
    out.sort((a, b) => a[4] - b[4]);
    return out.map(([x, y, z, r]) => [x, y, z, r]);
  }

  /** Once the camera has its final place this frame (after a possessed creature moved and the camera
   *  followed): distance culling, terrain detail and the trees near it. */
  updateView(camera: THREE.Camera): void {
    const cam = camera.position;
    this.terrain.update(cam.x, cam.z);
    this.trees.update(cam.x, cam.z);
    this.decor.update(cam.x, cam.z);
    this.cover.update(cam.x, cam.z);
    this.grass.update(cam.x, cam.z);
    if (this.grass.enabled) this.grass.setPushers(this.grassPushers(cam));
    for (const c of this.culled) c.object.visible = c.centre.distanceToSquared(cam) < c.cull * c.cull;
    for (let i = 0; i < this.props.length; i++) {
      const prop = this.props[i];
      prop.root.visible = !this.interactables[i].isDormant() && prop.root.position.distanceToSquared(cam) < prop.cullDistance * prop.cullDistance;
    }
  }
}
