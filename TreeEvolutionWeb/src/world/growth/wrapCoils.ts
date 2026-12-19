// The coil of a wrapping limb (user 2026-12-06): when a root wraps a soil creature or a surface animal, a few loops
// of root wind around it fast (WrapCoil.windSeconds) and stay on it, following it, until it is released or dies.
// One mesh per wrap from a shared unit helix; the wind-up shows by growing the index draw range. Real time.
import * as THREE from 'three';
import { GrowthLook, WrapCoilLook as L } from '../../config/webTuning';
import { createMaterial } from '../../render/materials';

export interface CoilTarget {
  key: number; // limb id
  centre: THREE.Vector3;
  radius: number; // of the wrapped creature
  thickness: number; // the limb's tip radius
}

const SEGMENTS_PER_TURN = 24;
const SIDES = 6;

/** A helix around the y axis (radius r, height h, `turns` loops) as a tube of radius `thick`, root-coloured. */
function helix(turns: number, r: number, h: number, thick: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const n = turns * SEGMENTS_PER_TURN;
  for (let i = 0; i <= n; i++) {
    const a = (i / SEGMENTS_PER_TURN) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, (i / n - 0.5) * h, Math.sin(a) * r));
  }
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, thick, SIDES, false);
  const col = new Float32Array(g.getAttribute('position').count * 3);
  const base = new THREE.Color(GrowthLook.rootBase);
  const tip = new THREE.Color(GrowthLook.rootTip);
  const c = new THREE.Color();
  for (let k = 0; k < col.length / 3; k++) {
    c.copy(base).lerp(tip, (Math.floor(k / (SIDES + 1)) / n) * 0.6);
    col.set([c.r, c.g, c.b], k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class WrapCoils {
  readonly group = new THREE.Group();
  private readonly coils = new Map<number, { mesh: THREE.Mesh; since: number }>();
  private readonly material = createMaterial('surface').material;

  /** Coils for the current wraps; new ones wind up from realTime. */
  update(targets: CoilTarget[], realTime: number): void {
    const live = new Set(targets.map((t) => t.key));
    for (const [key, c] of this.coils) {
      if (live.has(key)) continue;
      this.group.remove(c.mesh);
      c.mesh.geometry.dispose();
      this.coils.delete(key);
    }
    for (const t of targets) {
      let c = this.coils.get(t.key);
      if (!c) {
        const tube = helix(L.turns, t.radius * L.radiusScale, t.radius * L.heightScale, Math.max(L.minThickness, t.thickness));
        const mesh = new THREE.Mesh(tube, this.material);
        mesh.castShadow = true;
        this.group.add(mesh);
        c = { mesh, since: realTime };
        this.coils.set(t.key, c);
      }
      c.mesh.position.copy(t.centre);
      const wound = Math.min(1, (realTime - c.since) / L.windSeconds);
      const index = c.mesh.geometry.index!;
      c.mesh.geometry.setDrawRange(0, Math.max(3, Math.floor((index.count * wound) / 3) * 3));
    }
  }

  get count(): number {
    return this.coils.size;
  }
}
