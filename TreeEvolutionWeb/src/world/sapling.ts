// The player's sapling (port of ATreePawn's visuals): bark + leaves from the C++ generator, and a
// crown glow pulse in the resource's colour whenever the tree gains something.
import * as THREE from 'three';
import type { TreeMaterial } from '../render/materials';
import { dynamicMesh } from '../render/meshAdapter';
import type { TreeCoreWasm } from '../wasm/coreBridge';
import type { WorldTuning } from '../data/types';

const SAPLING_SEED_SALT = 0x5a9; // same as ATreePawn
const CROWN_WISP_TARGET = 0.75; // wisps fly into this fraction of the crown height

export class Sapling {
  readonly group = new THREE.Group();
  readonly crownTop: THREE.Vector3;
  private materials: TreeMaterial[] = [];
  private pulseRemaining = 0;
  private pulseColor = new THREE.Color();

  constructor(core: TreeCoreWasm, w: WorldTuning, groundY: number, private pulseSeconds: number) {
    const built = core.buildSapling(w.SaplingHeight, w.SaplingTrunkRadius, w.SaplingBranches, w.SaplingRoots, (w.Seed ^ SAPLING_SEED_SALT) >>> 0);
    if (built.bark) {
      const bark = dynamicMesh(built.bark, 'surface', this.materials);
      bark.castShadow = true;
      bark.receiveShadow = true;
      this.group.add(bark);
    }
    if (built.leaves) {
      const leaves = dynamicMesh(built.leaves, 'foliage', this.materials);
      leaves.castShadow = true;
      this.group.add(leaves);
    }
    this.group.position.set(0, groundY, 0);
    this.crownTop = new THREE.Vector3(...built.crownTop);
  }

  get trunk(): [number, number, number] {
    const p = this.group.position;
    return [p.x, p.y, p.z];
  }

  crownWorld(): THREE.Vector3 {
    return this.crownTop.clone().multiplyScalar(CROWN_WISP_TARGET).add(this.group.position);
  }

  playGainPulse(color: THREE.Color): void {
    this.pulseColor.copy(color);
    this.pulseRemaining = this.pulseSeconds;
  }

  /** Real time. */
  update(realDt: number): void {
    if (this.pulseRemaining <= 0) return;
    this.pulseRemaining = Math.max(0, this.pulseRemaining - realDt);
    const amount = this.pulseSeconds > 0 ? Math.sin(Math.PI * (1 - this.pulseRemaining / this.pulseSeconds)) : 0;
    for (const m of this.materials) {
      m.params.highlight.value = amount;
      m.params.highlightColor.value.copy(this.pulseColor);
    }
  }
}
