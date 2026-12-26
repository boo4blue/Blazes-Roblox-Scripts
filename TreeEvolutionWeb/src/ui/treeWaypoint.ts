// The way back to the tree while the player steers the Spirit Servant (user 2026-12-06: "add a waypoint back
// to the tree when you are the spirit"): a marker over the trunk with its distance when the trunk is on
// screen, else an arrow at the screen edge pointing toward it, with the distance. UI units; numbers:
// spiritEyesTuning.json Waypoint.
import * as THREE from 'three';
import type { SpiritEyesTuning } from '../data/spiritEyesTypes';
import { el, setText } from './dom';

export class TreeWaypoint {
  readonly element: HTMLElement;
  private arrow: HTMLElement;
  private text: HTMLElement;
  private readonly v = new THREE.Vector3();
  /** Where it was drawn last (UI units), for labels to keep clear of; null while hidden. */
  rect: { x0: number; x1: number; y0: number; y1: number } | null = null;

  constructor(
    parent: HTMLElement,
    private t: SpiritEyesTuning['Waypoint'],
  ) {
    this.element = el('div', 'tree-waypoint', parent);
    this.element.id = 'tree-waypoint';
    this.element.style.color = t.Color;
    this.arrow = el('div', 'tw-arrow', this.element);
    this.text = el('div', 'tw-text', this.element);
    this.element.style.display = 'none';
  }

  /** trunk: its foot; distance: m from her (or her body) to it. */
  update(trunk: THREE.Vector3, distance: number, camera: THREE.PerspectiveCamera, widthUnits: number, heightUnits: number): void {
    camera.updateMatrixWorld();
    const p = this.v.set(trunk.x, trunk.y + this.t.MarkerHeight, trunk.z).project(camera);
    const behind = p.z > 1;
    let x = behind ? -p.x : p.x;
    let y = behind ? -p.y : p.y;
    const off = behind || Math.abs(x) > 1 || Math.abs(y) > 1;
    if (off) {
      // Behind her: to the side it is nearer (pinned to the bottom it would hide under the buttons).
      if (behind) x = x >= 0 ? 1 : -1;
      const k = 1 / Math.max(Math.abs(x), Math.abs(y), 1e-6);
      x *= k;
      y *= k;
    }
    const m = this.t.EdgeMargin;
    const top = off ? this.t.TopReserve : m;
    const bottom = off ? this.t.BottomReserve : m;
    const sx = Math.min(Math.max((x * 0.5 + 0.5) * widthUnits, m), widthUnits - m);
    const sy = Math.min(Math.max((-y * 0.5 + 0.5) * heightUnits, top), heightUnits - bottom);
    this.element.style.display = '';
    this.element.style.transform = `translate(${sx}px, ${sy}px)`;
    this.rect = { x0: sx - 90, x1: sx + 90, y0: sy - 40, y1: sy + 50 };
    this.element.classList.toggle('edge', off);
    // Off screen the arrow points from the screen centre toward the trunk; on screen it points down at it.
    const deg = off ? (Math.atan2(-y, x) * 180) / Math.PI : 90;
    this.arrow.style.transform = `translateX(-50%) rotate(${deg}deg)`;
    setText(this.text, `Tree · ${Number.isFinite(distance) ? distance.toFixed(0) : '?'} m`);
  }

  hide(): void {
    this.element.style.display = 'none';
    this.rect = null;
  }
}
