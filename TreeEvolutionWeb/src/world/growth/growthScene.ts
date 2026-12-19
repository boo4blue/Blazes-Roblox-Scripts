// Everything drawn for Step 2: one tube mesh per root / branch (added and removed as the network
// changes), leaves / thorns / fruit / barriers, the buried objects and soil creatures, and the
// underground atmosphere. Also ray-picks limbs for taps and pulses the selected one.
import * as THREE from 'three';
import { GrowthLook, LimbPick, RootBarkLook, TunnelTrailLook } from '../../config/webTuning';
import { pickLimb } from '../../game/growth/limbPick';
import type { GrowthTuning } from '../../data/growthTypes';
import type { Barrier } from '../../game/growth/branchTypes';
import type { Limb } from '../../game/growth/limb';
import type { LimbNetwork } from '../../game/growth/limbNetwork';
import type { Atmosphere } from '../../render/atmosphere';
import { UndergroundAtmosphere } from '../underground/undergroundAtmosphere';
import { UndergroundObjects } from '../underground/undergroundObjects';
import type { UndergroundField } from '../underground/undergroundField';
import type { SoilCreatures } from '../underground/soilCreatures';
import { LimbDecor } from './limbDecor';
import { DirtMounds } from './dirtMounds';
import { findRootCrossings, type RootCrossing } from '../../game/growth/rootCrossings';
import { LimbMesh, type LimbLook } from './limbMesh';
import { RootHairs } from './rootHairs';
import { TipAura } from './tipAura';
import { tunnelTrailMaterial, tunnelTrailMesh } from './tunnelTrail';
import { TunnelView } from '../underground/tunnelView';
import type { TunnelNetwork } from '../../game/underground/tunnelNetwork';
import type { DirtVolume } from '../../game/underground/dirtVolume';
import { DirtView } from '../underground/dirtView';
import type { NestSystem } from '../../game/underground/nests';
import { NestView } from '../underground/nestView';
import { XrayView } from '../underground/xrayView';
import type { CaveSystem } from '../../game/underground/caves';
import { CaveView } from '../underground/caveView';
import { CollapseView } from '../underground/collapseView';
import { GroundDamageMask } from '../../render/groundDamageMask';
import { LimbBraid } from './limbBraid';
import { HoleCollars } from './holeCollars';
import type { GroundDamage } from '../../game/surface/groundDamage';

function look(base: number, tip: number): LimbLook {
  return {
    sides: GrowthLook.tubeSides,
    baseColor: new THREE.Color(base),
    tipColor: new THREE.Color(tip),
    witheredColor: new THREE.Color(GrowthLook.withered),
    youngLength: GrowthLook.youngLength,
    tipPointLength: GrowthLook.tipPointLength,
    wiggleAmplitude: GrowthLook.wiggleAmplitude,
    wiggleSpeed: GrowthLook.wiggleSpeed,
    wiggleRings: GrowthLook.wiggleRings,
  };
}

export class GrowthScene {
  readonly group = new THREE.Group();
  readonly atmosphere: UndergroundAtmosphere;
  private readonly meshes = new Map<number, LimbMesh>();
  /** Combined parts drawn as twisting strands (limbBraid.ts), by limb id. */
  private readonly braids = new Map<number, LimbBraid>();
  // "Dirty water" overhaul phase C: tunnel trails around roots (underground only), root hairs, the tip aura.
  private readonly trails = new Map<number, THREE.Mesh>();
  private readonly trailGroup = new THREE.Group();
  private readonly trailMaterial = tunnelTrailMaterial();
  readonly hairs = new RootHairs();
  readonly tipAura = new TipAura();
  /** Open tunnels roots left (underground system phase 1). */
  readonly tunnelView: TunnelView;
  readonly dirtView: DirtView;
  readonly nestView: NestView;
  /** Every dug part seen faintly through the ground (connected underground phase 4). */
  readonly xray: XrayView;
  /** Cave mouths: terrain holes + rock rings (phase 4). */
  readonly caveView: CaveView;
  readonly collapseView: CollapseView;
  readonly damageMask: GroundDamageMask;
  private lastTime = -1;
  private readonly decor: LimbDecor;
  readonly mounds = new DirtMounds();
  /** Dirt walls and lips round root holes in the ground (no flat seam). */
  readonly collars: HoleCollars;
  /** Where roots cross the ground this frame (one dirt mound each). */
  crossings: RootCrossing[] = [];
  private rootKey = '';
  readonly objects: UndergroundObjects;
  private readonly rootLook: LimbLook = { ...look(GrowthLook.rootBase, GrowthLook.rootTip), bark: RootBarkLook };
  private readonly branchLook = look(GrowthLook.branchBase, GrowthLook.branchTip);
  private readonly vineLook = look(GrowthLook.vineBase, GrowthLook.vineTip);
  private readonly highlightColor: THREE.Color;
  private readonly ground: (x: number, z: number) => number;

  constructor(
    scene: THREE.Scene,
    sceneAtmosphere: Atmosphere,
    surfaceGroup: THREE.Object3D,
    private network: LimbNetwork,
    field: UndergroundField,
    soil: SoilCreatures,
    g: GrowthTuning,
    ground: (x: number, z: number) => number,
    highlight: THREE.Color,
    tunnels: TunnelNetwork,
    dirt: DirtVolume,
    nests: NestSystem,
    caves: CaveSystem,
    groundDamage: GroundDamage,
  ) {
    this.nestView = new NestView(nests);
    this.caveView = new CaveView(caves, ground);
    this.tunnelView = new TunnelView(tunnels);
    this.dirtView = new DirtView(dirt, ground);
    this.collapseView = new CollapseView(dirt);
    this.damageMask = new GroundDamageMask(groundDamage, ground);
    this.collars = new HoleCollars(groundDamage, ground);
    this.highlightColor = highlight.clone();
    this.decor = new LimbDecor(g.Branches, g.BranchTypes, g.Vines.LeafSpacing);
    this.objects = new UndergroundObjects(field, soil, ground);
    this.group.add(this.decor.group);
    this.group.add(this.mounds.mesh, this.collars.mesh);
    this.group.add(this.trailGroup, this.hairs.lines, this.tipAura.group, this.tunnelView.group, this.dirtView.group, this.dirtView.above, this.nestView.group, this.caveView.group, this.collapseView.group);
    this.ground = ground;
    scene.add(this.group);
    scene.add(this.objects.group);
    this.xray = new XrayView([this.dirtView.group, this.dirtView.above, this.tunnelView.group, this.trailGroup], ground);
    scene.add(this.xray.group);
    this.atmosphere = new UndergroundAtmosphere(scene, sceneAtmosphere, g.Atmosphere, this.objects.group, surfaceGroup, g.Underground.DustParticles, {
      subsoil: g.Underground.MinDepth + g.Underground.Layers.TopsoilDepth,
      deep: g.Underground.MinDepth + g.Underground.Layers.SubsoilDepth,
    });
  }

  /** Strands of a combined part: made when it has one, dropped when it is pulled back past it. */
  private updateBraid(l: Limb, m: LimbMesh, realTime: number): void {
    let b = this.braids.get(l.id);
    if (l.bulkFrom < 0 || l.bulkStrands < 2) {
      if (b) {
        this.group.remove(b.mesh);
        b.dispose();
        this.braids.delete(l.id);
      }
      return;
    }
    if (!b) {
      b = new LimbBraid(l, l.kind === 'root' ? this.rootLook : l.kind === 'vine' ? this.vineLook : this.branchLook);
      b.mesh.userData.limbId = l.id;
      this.braids.set(l.id, b);
      this.group.add(b.mesh);
    }
    // While the pile is live the members' real strands coil round it, so the drawn braid is hidden (user 2026-12-12).
    b.mesh.visible = m.mesh.visible && !l.inPile;
    if (b.mesh.visible) b.update(realTime);
    const from = m.material.params;
    const to = b.material.params;
    to.highlight.value = from.highlight.value;
    to.highlightColor.value.copy(from.highlightColor.value);
  }

  /** Real time. controlled: tip wiggles; selected: pulses. */
  update(realTime: number, controlled: Limb | null, selected: Limb | null, barriers: Barrier[]): void {
    const alive = new Set<number>();
    for (const l of this.network.limbs) {
      alive.add(l.id);
      let m = this.meshes.get(l.id);
      if (!m) {
        m = new LimbMesh(l, l.kind === 'root' ? this.rootLook : l.kind === 'vine' ? this.vineLook : this.branchLook);
        m.mesh.userData.limbId = l.id;
        this.meshes.set(l.id, m);
        this.group.add(m.mesh);
        if (l.kind === 'root' && TunnelTrailLook.enabled) {
          const trail = tunnelTrailMesh(m.geometry, this.trailMaterial);
          this.trails.set(l.id, trail);
          this.trailGroup.add(trail);
        }
      }
      const searching = l === controlled && !l.sealed && !l.withered && (l.activity === 'idle' || l.activity === 'growing');
      m.update(searching ? realTime : -1);
      const p = m.material.params;
      const lit = selected !== null && (l === selected || isDescendant(l, selected));
      p.highlight.value = lit ? 0.35 + 0.35 * Math.sin(realTime * GrowthLook.selectedPulseSpeed) : 0;
      p.highlightColor.value.copy(this.highlightColor);
      this.updateBraid(l, m, realTime);
    }
    for (const [id, b] of this.braids) {
      if (alive.has(id)) continue;
      this.group.remove(b.mesh);
      b.dispose();
      this.braids.delete(id);
    }
    for (const [id, m] of this.meshes) {
      if (alive.has(id)) continue;
      this.group.remove(m.mesh);
      const trail = this.trails.get(id);
      if (trail) this.trailGroup.remove(trail);
      this.trails.delete(id);
      m.dispose();
      this.meshes.delete(id);
    }
    this.decor.leafDensity = this.network.mods.leafDensity;
    this.decor.update(this.network.limbs, barriers);
    const net = this.network;
    const rootKey = net.limbs.filter((l) => l.kind === 'root').map((l) => `${l.id}:${l.version}`).join('|') + '#' + net.trunkRadius;
    if (rootKey !== this.rootKey) {
      this.rootKey = rootKey;
      this.crossings = findRootCrossings(net.limbs, this.ground, net.origin, net.trunkRadius + GrowthLook.moundTrunkKeepOut);
      this.mounds.update(GrowthLook.rootMounds ? this.crossings : []);
    }
    this.objects.setExtraDepth(this.network.deepestExtra());
    this.collars.update();
    this.objects.update(realTime);
    // Underground-only extras (the atmosphere's blend is last frame's, a frame late at the surface is invisible).
    const under = this.atmosphere.blend > 0;
    this.trailGroup.visible = under && TunnelTrailLook.enabled;
    this.tunnelView.group.visible = under;
    this.tunnelView.update();
    this.dirtView.group.visible = under;
    this.dirtView.update();
    this.nestView.under.visible = under;
    this.nestView.update();
    this.caveView.update();
    const dt = this.lastTime < 0 ? 0 : realTime - this.lastTime;
    this.collapseView.update(dt);
    this.damageMask.update(dt);
    this.lastTime = realTime;
    this.hairs.lines.visible = under;
    this.hairs.update(this.network.limbs, realTime);
    const root = controlled && controlled.kind === 'root' && !controlled.withered ? controlled : null;
    const working = root !== null && (root.activity === 'growing' || root.activity === 'connected');
    this.tipAura.update(root ? root.tip() : null, working, realTime);
  }

  /** The limb a tap means (nearest, sub-limbs before their parent - limbPick.ts), with the distance along the ray. */
  pick(ray: THREE.Ray): { limb: Limb; distance: number } | null {
    return pickLimb(this.network.limbs, ray, LimbPick);
  }
}

function isDescendant(l: Limb, ancestor: Limb): boolean {
  for (let p = l.parent; p; p = p.parent) if (p === ancestor) return true;
  return false;
}
