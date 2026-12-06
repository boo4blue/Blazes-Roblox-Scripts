// Everything drawn for Step 2: one tube mesh per root / branch (added and removed as the network
// changes), leaves / thorns / fruit / barriers, the buried objects and soil creatures, and the
// underground atmosphere. Also ray-picks limbs for taps and pulses the selected one.
import * as THREE from 'three';
import { GrowthLook } from '../../config/webTuning';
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

const PICK_PAD = 0.06; // m added to a limb's radius when picking (thin tips stay tappable)
const PICK_MAX_DISTANCE = 30; // m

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
  private readonly decor: LimbDecor;
  readonly mounds = new DirtMounds();
  /** Where roots cross the ground this frame (one dirt mound each). */
  crossings: RootCrossing[] = [];
  private rootKey = '';
  readonly objects: UndergroundObjects;
  private readonly rootLook = look(GrowthLook.rootBase, GrowthLook.rootTip);
  private readonly branchLook = look(GrowthLook.branchBase, GrowthLook.branchTip);
  private readonly vineLook = look(GrowthLook.vineBase, GrowthLook.vineTip);
  private readonly highlightColor: THREE.Color;
  private readonly ground: (x: number, z: number) => number;
  private readonly segA = new THREE.Vector3();
  private readonly segB = new THREE.Vector3();
  private readonly closest = new THREE.Vector3();
  private readonly onRay = new THREE.Vector3();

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
  ) {
    this.highlightColor = highlight.clone();
    this.decor = new LimbDecor(g.Branches, g.BranchTypes, g.Vines.LeafSpacing);
    this.objects = new UndergroundObjects(field, soil, ground);
    this.group.add(this.decor.group);
    this.group.add(this.mounds.mesh);
    this.ground = ground;
    scene.add(this.group);
    scene.add(this.objects.group);
    this.atmosphere = new UndergroundAtmosphere(scene, sceneAtmosphere, g.Atmosphere, this.objects.group, surfaceGroup, g.Underground.DustParticles, {
      subsoil: g.Underground.MinDepth + g.Underground.Layers.TopsoilDepth,
      deep: g.Underground.MinDepth + g.Underground.Layers.SubsoilDepth,
    });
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
      }
      const searching = l === controlled && !l.sealed && !l.withered && (l.activity === 'idle' || l.activity === 'growing');
      m.update(searching ? realTime : -1);
      const p = m.material.params;
      const lit = selected !== null && (l === selected || isDescendant(l, selected));
      p.highlight.value = lit ? 0.35 + 0.35 * Math.sin(realTime * GrowthLook.selectedPulseSpeed) : 0;
      p.highlightColor.value.copy(this.highlightColor);
    }
    for (const [id, m] of this.meshes) {
      if (alive.has(id)) continue;
      this.group.remove(m.mesh);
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
      this.mounds.update(this.crossings);
    }
    this.objects.update();
  }

  /** Closest limb whose tube the screen ray passes near, with the distance along the ray. */
  pick(ray: THREE.Ray): { limb: Limb; distance: number } | null {
    let best: { limb: Limb; distance: number } | null = null;
    for (const l of this.network.limbs) {
      const n = l.points.length;
      for (let i = 1; i < n; i++) {
        this.segA.copy(l.points[i - 1]);
        this.segB.copy(l.points[i]);
        const d2 = ray.distanceSqToSegment(this.segA, this.segB, this.onRay, this.closest);
        const r = l.radiusAt(i / (n - 1)) + PICK_PAD;
        if (d2 > r * r) continue;
        const along = this.onRay.distanceTo(ray.origin);
        if (along > PICK_MAX_DISTANCE) continue;
        if (!best || along < best.distance) best = { limb: l, distance: along };
      }
    }
    return best;
  }
}

function isDescendant(l: Limb, ancestor: Limb): boolean {
  for (let p = l.parent; p; p = p.parent) if (p === ancestor) return true;
  return false;
}
