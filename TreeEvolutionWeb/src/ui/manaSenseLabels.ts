// Mana Sense labels (game/manaSense.ts): a two-line tag over each monster the tree reads — name, level, power and
// distance in its strength colour, then HP / MP / ST numbers. Seen ones are drawn only when on screen; ones felt
// through a root or branch (pinned) stay on the screen edge when off screen or behind the camera, with a "◂ / ▸"
// hint. A label that would cover one already placed is skipped (sizes estimated from tuning: no layout reads).
import * as THREE from 'three';
import type { ManaSenseTuning } from '../data/manaSenseTypes';
import type { SenseMark } from '../game/manaSense';
import { el, setText } from './dom';

/** UI units kept between a label and the screen's side. */
const SIDE_PAD = 8;

type Box = { x0: number; x1: number; y0: number; y1: number };

export class ManaSenseLabels {
  readonly element: HTMLElement;
  private pool: { root: HTMLElement; title: HTMLElement; stats: HTMLElement }[] = [];
  private readonly v = new THREE.Vector3();

  constructor(
    parent: HTMLElement,
    private t: Pick<ManaSenseTuning, 'LabelCharWidth' | 'LabelHeight' | 'EdgeMargin' | 'TopReserve' | 'BottomReserve'>,
  ) {
    this.element = el('div', '', parent);
    this.element.id = 'mana-sense';
  }

  update(marks: SenseMark[], camera: THREE.PerspectiveCamera, W: number, H: number, keepClear: Box[] = []): void {
    while (this.pool.length < marks.length) {
      const root = el('div', 'ms-label', this.element);
      const box = el('div', 'ms-box', root);
      this.pool.push({ root, title: el('div', 'ms-title', box), stats: el('div', 'ms-stats', box) });
    }
    camera.updateMatrixWorld();
    const placed = [...keepClear];
    const t = this.t;
    this.pool.forEach((n, i) => {
      const m = marks[i];
      if (!m) {
        n.root.style.display = 'none';
        return;
      }
      const [x, y, z] = m.it.focusPoint();
      const p = this.v.set(x, y + m.it.selectRadius, z).project(camera);
      const behind = p.z > 1;
      const inside = !behind && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
      if (!inside && !m.pinned) {
        n.root.style.display = 'none';
        return;
      }
      let sx = (p.x * 0.5 + 0.5) * W;
      let sy = (-p.y * 0.5 + 0.5) * H;
      let edge = '';
      if (!inside) {
        // Behind the camera the projection mirrors: flip it so the label sits on the side the monster is.
        if (behind) {
          sx = W - sx;
          sy = H - sy;
        }
        const minX = t.EdgeMargin;
        const maxX = W - t.EdgeMargin;
        const minY = t.TopReserve + t.LabelHeight;
        const maxY = H - t.BottomReserve;
        if (behind || sx < minX || sx > maxX) edge = sx < W / 2 ? '◂ ' : '▸ ';
        sx = Math.min(Math.max(sx, minX), maxX);
        sy = Math.min(Math.max(sy, minY), maxY);
      }
      const chars = Math.max(m.title.length + edge.length, m.stats.length);
      const half = (chars * t.LabelCharWidth) / 2;
      // The whole box stays on screen (a monster at the side would cut its label off).
      sx = Math.min(Math.max(sx, half + SIDE_PAD), W - half - SIDE_PAD);
      const r = { x0: sx - half, x1: sx + half, y0: sy - t.LabelHeight, y1: sy };
      if (placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0)) {
        n.root.style.display = 'none';
        return;
      }
      placed.push(r);
      n.root.style.display = '';
      n.root.style.transform = `translate(${sx}px, ${sy}px)`;
      n.root.style.color = m.color;
      n.root.dataset.index = String(m.it.index);
      n.root.dataset.pinned = String(m.pinned);
      n.root.dataset.edge = String(!inside);
      setText(n.title, edge + m.title);
      setText(n.stats, m.stats);
    });
  }

  clear(): void {
    for (const n of this.pool) n.root.style.display = 'none';
  }
}
