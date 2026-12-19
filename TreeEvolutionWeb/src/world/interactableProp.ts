// A plant / rock / crystal / water / log / seed / ley mote in the world (port of
// AInteractableProp): mesh, selection sphere and visual reactions (shrink when drained, squash on
// collect, hide when harvested, regrow on respawn, ley motes bob).
import * as THREE from 'three';
import type { Interactable } from '../game/interactable';
import type { TreeMaterial } from '../render/materials';
import { dynamicMesh, SLOT_MATERIAL } from '../render/meshAdapter';
import type { Placement, PropMeshes } from '../wasm/coreBridge';
import { HighlightDriver } from './highlight';

const SQUASH_SECONDS = 0.35;
const SQUASH_AMOUNT = 0.12;
const DRAINED_SCALE = 0.82;
const FLOAT_BOB_M = 0.08;
const FLOAT_HZ = 0.35;
const REGROW_START_SCALE = 0.15;
const SHRINKING_KINDS = new Set(['Sunpetal', 'Dewfern', 'Thornberry', 'Glowcap', 'Puffball', 'SeedPod', 'LeyMote']);
const NO_SHADOW_KINDS = new Set(['Pond', 'Spring', 'LeyMote']);

const easeOut = (t: number, exp: number) => 1 - Math.pow(1 - t, exp);

export class InteractableProp {
  readonly root = new THREE.Group();
  readonly visual = new THREE.Group();
  readonly materials: TreeMaterial[] = [];
  readonly selectCenterLocal: THREE.Vector3;
  readonly selectRadius: number;
  readonly slotMeshes: (THREE.Mesh | null)[] = [];
  private highlight?: HighlightDriver;
  private squashRemaining = 0;
  // A short coloured flash (hits, heals): drives the highlight glow on top of selection.
  private flashLeft = 0;
  private flashSeconds = 1;
  private flashStrength = 0;
  private flashColor = new THREE.Color();
  private regrowElapsed = -1;
  private readonly shrinks: boolean;
  private readonly floats: boolean;
  private readonly floatPhase: number;
  interactable?: Interactable;

  constructor(readonly placement: Placement, meshes: PropMeshes, private regrowSeconds: number, cullDistance: number) {
    this.root.position.set(...placement.position);
    this.root.rotation.y = placement.rotationY;
    this.root.add(this.visual);
    meshes.slots.forEach((m, slot) => {
      this.slotMeshes[slot] = null;
      if (!m) return;
      const kind = meshes.materials?.[slot] ?? SLOT_MATERIAL[slot];
      const mesh = dynamicMesh(m, kind, this.materials);
      mesh.castShadow = !NO_SHADOW_KINDS.has(placement.kind) && kind !== 'water';
      mesh.receiveShadow = kind !== 'emissive';
      this.visual.add(mesh);
      this.slotMeshes[slot] = mesh;
    });
    this.selectCenterLocal = new THREE.Vector3(...meshes.selectCenter);
    this.selectRadius = meshes.selectRadius;
    this.shrinks = SHRINKING_KINDS.has(placement.kind);
    this.floats = placement.kind === 'LeyMote';
    this.floatPhase = (placement.seed % 1000) * 0.01;
    this.cullDistance = cullDistance;
    this.root.updateMatrixWorld(true);
  }

  readonly cullDistance: number;

  /** World position of the selection sphere centre. */
  focusPoint(): [number, number, number] {
    const p = this.selectCenterLocal.clone().applyMatrix4(this.root.matrixWorld);
    return [p.x, p.y, p.z];
  }

  bind(interactable: Interactable, highlightColor: THREE.Color, pulseSpeed: number): void {
    this.interactable = interactable;
    this.highlight = new HighlightDriver(this.materials, interactable, highlightColor, pulseSpeed);
    interactable.events.consumed = () => {
      this.visual.visible = false;
      this.regrowElapsed = -1;
    };
    interactable.events.respawned = () => {
      this.visual.visible = true;
      this.regrowElapsed = 0;
    };
    interactable.events.collected = (amount) => {
      if (amount > 0) this.squashRemaining = SQUASH_SECONDS;
    };
  }

  /** Glows in `color` for `seconds` (real time), fading out. */
  flash(color: [number, number, number], seconds: number, strength: number): void {
    this.flashColor.setRGB(color[0], color[1], color[2]);
    this.flashSeconds = Math.max(seconds, 1e-3);
    this.flashLeft = this.flashSeconds;
    this.flashStrength = strength;
  }

  update(worldDt: number, worldTime: number, realDt: number, realTime: number): void {
    this.highlight?.update(realTime);
    if (this.flashLeft > 0) {
      this.flashLeft = Math.max(0, this.flashLeft - realDt);
      const amount = (this.flashStrength * this.flashLeft) / this.flashSeconds;
      for (const m of this.materials) {
        if (amount < m.params.highlight.value) continue; // a stronger selection glow wins
        m.params.highlight.value = amount;
        m.params.highlightColor.value.copy(this.flashColor);
      }
    }
    const it = this.interactable;
    if (!it || it.isConsumed()) return;
    let scale = 1;
    if (this.shrinks) scale *= 1 + (DRAINED_SCALE - 1) * it.depletion();
    if (this.regrowElapsed >= 0) {
      this.regrowElapsed += worldDt;
      const t = Math.min(Math.max(this.regrowElapsed / Math.max(this.regrowSeconds, 0.01), 0), 1);
      scale *= REGROW_START_SCALE + (1 - REGROW_START_SCALE) * easeOut(t, 2);
      if (t >= 1) this.regrowElapsed = -1;
    }
    let sx = scale;
    let sy = scale;
    if (this.squashRemaining > 0) {
      this.squashRemaining = Math.max(0, this.squashRemaining - realDt);
      const wave = Math.sin(Math.PI * (1 - this.squashRemaining / SQUASH_SECONDS));
      sx *= 1 + SQUASH_AMOUNT * wave;
      sy *= 1 - SQUASH_AMOUNT * wave;
    }
    this.visual.scale.set(sx, sy, sx);
    if (this.floats) this.visual.position.y = FLOAT_BOB_M * Math.sin(2 * Math.PI * FLOAT_HZ * worldTime + this.floatPhase);
  }
}
