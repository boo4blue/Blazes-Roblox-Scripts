// Dirt mounds where roots break through the ground (game/growth/rootCrossings.ts): one low dome of soil per
// crossing, as wide as MoundWidth x the root's radius (never below MoundMinRadius), rebuilt only when the
// crossings change. Look numbers: GrowthLook.mound* (config/webTuning.ts).
import * as THREE from 'three';
import { GrowthLook } from '../../config/webTuning';
import { createMaterial } from '../../render/materials';
import type { RootCrossing } from '../../game/growth/rootCrossings';

function moundGeometry(): THREE.BufferGeometry {
  // Unit dome (radius 1, height 1), lighter on top, darker at the rim.
  const g = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const top = new THREE.Color(GrowthLook.moundTop);
  const rim = new THREE.Color(GrowthLook.moundRim);
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.copy(rim).lerp(top, Math.min(Math.max(pos.getY(i), 0), 1));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class DirtMounds {
  readonly mesh: THREE.InstancedMesh;
  private key = '';
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();

  constructor() {
    this.mesh = new THREE.InstancedMesh(moundGeometry(), createMaterial('surface').material, GrowthLook.maxMounds);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  /** Number of mounds shown (tests). */
  get count(): number {
    return this.mesh.count;
  }

  /** Mound size (m) for a root of this radius. */
  static size(radius: number): { width: number; height: number } {
    const L = GrowthLook;
    const width = Math.max(L.moundMinRadius, radius * L.moundWidth);
    return { width, height: width * L.moundHeightRatio };
  }

  update(crossings: RootCrossing[]): void {
    const key = crossings.map((c) => `${c.point.x.toFixed(2)},${c.point.z.toFixed(2)},${c.radius.toFixed(4)}`).join('|');
    if (key === this.key) return;
    this.key = key;
    let n = 0;
    for (const c of crossings) {
      if (n >= GrowthLook.maxMounds) break;
      const { width, height } = DirtMounds.size(c.radius);
      // A little below the ground so the rim blends into the grass.
      this.m.compose(c.point.clone().setY(c.point.y - height * 0.15), this.q, this.s.set(width, height, width));
      this.mesh.setMatrixAt(n++, this.m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
