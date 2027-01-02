// The player's sapling (port of ATreePawn's visuals): bark + leaves from the C++ generator (given the
// stylised foliage look by saplingFoliage.ts), and a
// crown glow pulse in the resource's colour whenever the tree gains something.
// Advanced Tree Evolution part 4: rebuild(form) regenerates the tree at a new size / build, tints the
// bark and leaves, and adds the form's add-on meshes (treeAddons.ts). setGrowScale squashes the body
// (not the group) for the grow animation, so positions and the trunk base never move.
import * as THREE from 'three';
import type { TransitionTuning } from '../data/formTypes';
import type { WorldTuning } from '../data/types';
import type { TreeForm } from '../game/treeForm';
import type { TreeMaterial } from '../render/materials';
import { dynamicMesh } from '../render/meshAdapter';
import type { MeshArrays, TreeCoreWasm } from '../wasm/coreBridge';
import { FoliageWind } from '../config/webTuning';
import { createMaterial, withLeafPicture } from '../render/materials';
import { saplingLeafCards, withNearFade } from './saplingLeafCards';
import { leafCardTexture } from './terrain/treeShapes';
import { stylizeBark, stylizeLeaves } from './saplingFoliage';
import { TreeAddons } from './treeAddons';

const SAPLING_SEED_SALT = 0x5a9; // same as ATreePawn
const CROWN_WISP_TARGET = 0.75; // wisps fly into this fraction of the crown height

function tinted(m: MeshArrays, tint: [number, number, number]): MeshArrays {
  if (tint[0] === 1 && tint[1] === 1 && tint[2] === 1) return m;
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i++) colors[i] = Math.min(1, m.colors[i] * tint[i % 3]);
  return { ...m, colors };
}

export class Sapling {
  readonly group = new THREE.Group();
  /** Local crown top (the same object for the tree's whole life; rebuild updates it). */
  readonly crownTop = new THREE.Vector3();
  private body = new THREE.Group();
  private materials: TreeMaterial[] = [];
  private addons: TreeAddons | null = null;
  private pulseRemaining = 0;
  private pulseColor = new THREE.Color();
  private readonly seed: number;
  private formKey = '';
  /** Height (m) of the tree as built. */
  heightM: number;

  constructor(
    private core: TreeCoreWasm,
    w: WorldTuning,
    groundY: number,
    private pulseSeconds: number,
  ) {
    this.seed = (w.Seed ^ SAPLING_SEED_SALT) >>> 0;
    this.group.add(this.body);
    this.group.position.set(0, groundY, 0);
    this.heightM = 0;
    this.build(w.SaplingHeight, w.SaplingTrunkRadius, w.SaplingBranches, w.SaplingRoots, null, null);
  }

  private clear(): void {
    for (const c of [...this.body.children]) {
      if (c instanceof THREE.Mesh) c.geometry.dispose();
      c.removeFromParent();
    }
    this.addons?.dispose();
    this.addons = null;
    for (const m of this.materials) m.material.dispose();
    this.materials = [];
  }

  private build(heightCm: number, radiusCm: number, branches: number, roots: number, form: TreeForm | null, tr: TransitionTuning | null): void {
    const built = this.core.buildSapling(heightCm, radiusCm, branches, roots, this.seed);
    const bark = built.bark && form ? tinted(built.bark, form.barkTint) : built.bark;
    const leaves = built.leaves && form ? tinted(built.leaves, form.leafTint) : built.leaves;
    if (bark) {
      const mesh = dynamicMesh(bark, 'surface', this.materials, FoliageWind.saplingScale);
      stylizeBark(mesh.geometry);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.body.add(mesh);
    }
    if (leaves) {
      const mesh = dynamicMesh(leaves, 'foliage', this.materials, FoliageWind.saplingScale);
      stylizeLeaves(mesh.geometry);
      // Drawn as leaf-picture clusters like the forest (saplingLeafCards.ts); the flat core leaves are not shown.
      const cards = saplingLeafCards(mesh.geometry, this.seed);
      if (cards) {
        mesh.geometry.dispose();
        mesh.geometry = cards;
        this.materials.pop()?.material.dispose(); // dynamicMesh's plain leaf material, replaced
        const tm = createMaterial('foliage', false, true, FoliageWind.saplingScale);
        withLeafPicture(tm, leafCardTexture());
        withNearFade(tm.material);
        this.materials.push(tm);
        mesh.material = tm.material;
      }
      mesh.castShadow = true;
      this.body.add(mesh);
    }
    if (form && tr && form.addons.length) {
      this.addons = new TreeAddons(form, built.bark, built.leaves, this.seed, this.materials, tr);
      this.body.add(this.addons.group);
    }
    this.crownTop.set(...built.crownTop);
    this.heightM = this.crownTop.y;
    this.applyPulse();
  }

  /** Regenerates the tree for `form` (no-op if it is already that form). Returns true if it changed. */
  rebuild(form: TreeForm, tr: TransitionTuning): boolean {
    if (form.key === this.formKey) return false;
    this.formKey = form.key;
    this.clear();
    this.build(form.heightCm, form.trunkRadiusCm, form.branches, form.roots, form, tr);
    return true;
  }

  /** Frees the meshes and materials (the evolution screen's preview tree, part 5). */
  dispose(): void {
    this.clear();
    this.group.removeFromParent();
  }

  /** Grow animation: (1, 1) = full size. */
  setGrowScale(girth: number, height: number): void {
    this.body.scale.set(girth, height, girth);
  }

  /** Add-on pieces by kind (test hook). */
  get addonCounts(): Record<string, number> {
    return { ...(this.addons?.counts ?? {}) };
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

  private applyPulse(): void {
    const amount = this.pulseSeconds > 0 && this.pulseRemaining > 0 ? Math.sin(Math.PI * (1 - this.pulseRemaining / this.pulseSeconds)) : 0;
    for (const m of this.materials) {
      m.params.highlight.value = amount;
      m.params.highlightColor.value.copy(this.pulseColor);
    }
  }

  /** Real time. */
  update(realDt: number, realTime = 0): void {
    this.addons?.update(realTime);
    if (this.pulseRemaining <= 0) return;
    this.pulseRemaining = Math.max(0, this.pulseRemaining - realDt);
    this.applyPulse();
  }
}
