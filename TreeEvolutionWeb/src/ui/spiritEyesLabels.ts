// Spirit Eyes labels (game/spiritEyes.ts): one coloured name tag over each monster and resource object she
// sees, in UI units, following it every frame. Only what is in front of the camera and on screen is drawn
// (an edge full of tags would hide the view); the scan picks the nearest ones, monsters first, and a label that
// would cover one already placed is skipped (sizes estimated from tuning: no layout reads per frame).
import * as THREE from 'three';
import type { EyesMark } from '../game/spiritEyes';
import { el, setText } from './dom';

export class SpiritEyesLabels {
  readonly element: HTMLElement;
  private pool: HTMLElement[] = [];
  private readonly v = new THREE.Vector3();

  constructor(
    parent: HTMLElement,
    private size: { LabelCharWidth: number; LabelHeight: number },
  ) {
    this.element = el('div', '', parent);
    this.element.id = 'spirit-eyes';
  }

  /** keepClear: screen boxes (UI units) no label may cover, such as the tree waypoint. */
  update(marks: EyesMark[], camera: THREE.PerspectiveCamera, widthUnits: number, heightUnits: number, keepClear: { x0: number; x1: number; y0: number; y1: number }[] = []): void {
    while (this.pool.length < marks.length) {
      const n = el('div', 'se-label', this.element);
      el('div', 'se-dot', n);
      el('div', 'se-text', n);
      this.pool.push(n);
    }
    camera.updateMatrixWorld();
    const placed = [...keepClear];
    this.pool.forEach((node, i) => {
      const m = marks[i];
      if (!m) {
        node.style.display = 'none';
        return;
      }
      const [x, y, z] = m.it.focusPoint();
      const p = this.v.set(x, y + m.it.selectRadius, z).project(camera);
      if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) {
        node.style.display = 'none';
        return;
      }
      const sx = (p.x * 0.5 + 0.5) * widthUnits;
      const sy = (-p.y * 0.5 + 0.5) * heightUnits;
      const half = (m.text.length * this.size.LabelCharWidth) / 2;
      const r = { x0: sx - half, x1: sx + half, y0: sy - this.size.LabelHeight, y1: sy };
      if (placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0)) {
        node.style.display = 'none';
        return;
      }
      placed.push(r);
      node.style.display = '';
      node.style.transform = `translate(${sx}px, ${sy}px)`;
      node.style.color = m.color;
      node.dataset.kind = m.kind;
      node.dataset.index = String(m.it.index);
      setText(node.lastElementChild as HTMLElement, m.text);
    });
  }

  clear(): void {
    for (const n of this.pool) n.style.display = 'none';
  }
}
