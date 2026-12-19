// On-screen markers for things the tree can feel but not see: buried objects marked by a root's
// Sense pulse (name + distance, shown through the soil) and creatures in range of a Sensory branch.
// Markers off-screen or behind the camera are pinned to the screen edge.
import * as THREE from 'three';
import { GrowthLook } from '../config/webTuning';
import { el, setText } from './dom';

export interface SenseMarker {
  pos: THREE.Vector3;
  label: string;
  kind: 'buried' | 'creature';
}

const EDGE_MARGIN = 70; // UI units
const MAX_MARKERS = 24;

export class SenseMarkers {
  readonly element: HTMLElement;
  private pool: HTMLElement[] = [];
  private readonly v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.element = el('div', '', parent);
    this.element.id = 'markers';
  }

  update(markers: SenseMarker[], camera: THREE.PerspectiveCamera, widthUnits: number, heightUnits: number): void {
    const shown = markers.slice(0, MAX_MARKERS);
    while (this.pool.length < shown.length) {
      const m = el('div', 'marker', this.element);
      el('div', 'mk-dot', m);
      el('div', 'mk-label', m);
      this.pool.push(m);
    }
    camera.updateMatrixWorld();
    this.pool.forEach((node, i) => {
      const m = shown[i];
      node.style.display = m ? '' : 'none';
      if (!m) return;
      const p = this.v.copy(m.pos).project(camera);
      const behind = p.z > 1;
      let x = p.x;
      let y = p.y;
      if (behind) {
        x = -x;
        y = -y;
      }
      const off = behind || Math.abs(x) > 1 || Math.abs(y) > 1;
      if (off) {
        const k = 1 / Math.max(Math.abs(x), Math.abs(y), 1e-6);
        x *= k;
        y *= k;
      }
      const sx = Math.min(Math.max((x * 0.5 + 0.5) * widthUnits, EDGE_MARGIN), widthUnits - EDGE_MARGIN);
      const sy = Math.min(Math.max((-y * 0.5 + 0.5) * heightUnits, EDGE_MARGIN), heightUnits - EDGE_MARGIN);
      node.style.transform = `translate(${sx}px, ${sy}px)`;
      node.style.color = m.kind === 'creature' ? GrowthLook.creatureMarkerColor : GrowthLook.senseMarkerColor;
      node.classList.toggle('edge', off);
      setText(node.lastElementChild as HTMLElement, m.label);
    });
  }

  clear(): void {
    for (const n of this.pool) n.style.display = 'none';
  }
}
