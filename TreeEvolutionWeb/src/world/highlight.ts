// Applies the selection highlight pulse and the drained look to an object's materials.
import * as THREE from 'three';
import type { TreeMaterial } from '../render/materials';
import type { Interactable } from '../game/interactable';

const PULSE_BASE = 0.65;
const PULSE_RANGE = 0.35;

export class HighlightDriver {
  constructor(
    private materials: TreeMaterial[],
    private target: Interactable,
    private color: THREE.Color,
    private pulseSpeed: number,
  ) {}

  setMaterials(materials: TreeMaterial[]): void {
    this.materials = materials;
  }

  /** realTime drives the pulse so it stays lively in slow motion. */
  update(realTime: number): void {
    const amount = this.target.selected ? PULSE_BASE + PULSE_RANGE * Math.sin(realTime * this.pulseSpeed) : 0;
    const depletion = this.target.depletion();
    for (const m of this.materials) {
      m.params.highlight.value = amount;
      m.params.highlightColor.value.copy(this.color);
      m.params.depletion.value = depletion;
    }
  }
}
