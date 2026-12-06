// Floating numbers over creatures: damage (red, "−1.3"), heals (green, "+0.4") and short words
// ("Stunned"). Pooled HUD labels that follow their 3D point, float up and fade. Real time.
import * as THREE from 'three';
import type { FxTuning } from '../data/fxTypes';
import { el } from './dom';

export type NumberKind = 'damage' | 'heal' | 'info';

interface Label {
  e: HTMLElement;
  at: THREE.Vector3;
  age: number;
  live: boolean;
  offset: number; // HUD units sideways, so stacked numbers do not overlap exactly
}

const POOL = 24;
const SIDE_STEP = 26; // HUD units between numbers spawned close together
const SIDE_CYCLE = 3;

export class FloatingNumbers {
  readonly element: HTMLElement;
  private labels: Label[] = [];
  private spawned = 0;
  private tmp = new THREE.Vector3();

  constructor(parent: HTMLElement, private t: FxTuning['Numbers']) {
    this.element = el('div', 'fnum-layer', parent);
    for (let i = 0; i < POOL; i++) {
      const e = el('div', 'fnum', this.element);
      e.style.fontSize = `${t.FontUnits}px`;
      this.labels.push({ e, at: new THREE.Vector3(), age: 0, live: false, offset: 0 });
    }
  }

  /** Shows `text` at world point (x, y, z). The oldest label is reused when all are busy. */
  show(text: string, kind: NumberKind, x: number, y: number, z: number): void {
    const l = this.labels.find((x) => !x.live) ?? this.labels.reduce((a, b) => (a.age > b.age ? a : b));
    l.live = true;
    l.age = 0;
    l.at.set(x, y, z);
    l.offset = ((this.spawned++ % SIDE_CYCLE) - 1) * SIDE_STEP;
    l.e.textContent = text;
    l.e.style.color = kind === 'damage' ? this.t.DamageColor : kind === 'heal' ? this.t.HealColor : this.t.InfoColor;
    l.e.style.display = 'block';
  }

  update(dt: number, camera: THREE.PerspectiveCamera, widthUnits: number, heightUnits: number): void {
    for (const l of this.labels) {
      if (!l.live) continue;
      l.age += dt;
      const k = l.age / this.t.Seconds;
      const p = this.tmp.copy(l.at).project(camera);
      const far = camera.position.distanceTo(l.at) > this.t.MaxDistance;
      if (k >= 1 || p.z >= 1 || far) {
        if (k >= 1) l.live = false;
        l.e.style.display = 'none';
        continue;
      }
      l.e.style.display = 'block';
      const x = (p.x * 0.5 + 0.5) * widthUnits + l.offset;
      const y = (-p.y * 0.5 + 0.5) * heightUnits - this.t.RiseUnits * (1 - Math.pow(1 - k, 2));
      const pop = k < 0.15 ? 0.7 + 2 * k : 1; // a quick pop when it appears
      l.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(2)})`;
      l.e.style.opacity = String(k > 0.6 ? (1 - k) / 0.4 : 1);
    }
  }

  get liveCount(): number {
    return this.labels.filter((l) => l.live).length;
  }

  texts(): string[] {
    return this.labels.filter((l) => l.live).map((l) => l.e.textContent ?? '');
  }
}
