// Falling dirt (digging overhaul phase C; game/underground/dirtVolume.ts `takeCollapses`): when a lump of dirt is cut
// off and falls apart, its points burst into tumbling dirt chunks and a puff of fine dust that drop, spin, shrink and
// vanish. One pooled InstancedMesh (chunks and dust share it; the oldest piece is reused when the pool is full).
// Numbers: CollapseLook (webTuning.ts).
import * as THREE from 'three';
import { CollapseLook as L, DirtLook } from '../../config/webTuning';
import type { Collapse, DirtVolume } from '../../game/underground/dirtVolume';
import { SeededRandom } from '../random';

interface Piece {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  rot: THREE.Euler;
  size: number;
  age: number;
  life: number;
}

export class CollapseView {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly pieces: (Piece | null)[] = [];
  private next = 0;
  private readonly rng = new SeededRandom(L.seed);
  /** Pieces flying now (tests). */
  live = 0;
  /** Collapses shown so far (tests). */
  shown = 0;

  constructor(private readonly dirt: DirtVolume) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    // A faint glow of their own: lumps often fall at the edge of the tip's light.
    const mat = new THREE.MeshLambertMaterial({ flatShading: true, emissive: new THREE.Color(DirtLook.light).multiplyScalar(L.glow) });
    this.mesh = new THREE.InstancedMesh(geo, mat, L.pool);
    this.mesh.frustumCulled = false; // pieces fly anywhere; the pool is small
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    const c = new THREE.Color(DirtLook.light);
    for (let i = 0; i < L.pool; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, c);
      this.pieces.push(null);
    }
    this.group.add(this.mesh);
  }

  update(dt: number): void {
    for (const c of this.dirt.takeCollapses()) this.spawn(c);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let live = 0;
    let changed = false;
    const step = Math.min(dt, 0.1);
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      if (!p) continue;
      changed = true;
      p.age += step;
      if (p.age >= p.life) {
        this.pieces[i] = null;
        this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        continue;
      }
      live++;
      p.vel.y -= L.gravity * step;
      p.vel.multiplyScalar(Math.max(0, 1 - L.drag * step));
      p.pos.addScaledVector(p.vel, step);
      p.rot.x += p.spin.x * step;
      p.rot.y += p.spin.y * step;
      p.rot.z += p.spin.z * step;
      const t = p.age / p.life;
      const k = t < L.shrinkFrom ? 1 : 1 - (t - L.shrinkFrom) / (1 - L.shrinkFrom);
      s.setScalar(p.size * Math.max(0, k));
      this.mesh.setMatrixAt(i, m.compose(p.pos, q.setFromEuler(p.rot), s));
    }
    this.live = live;
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }

  private spawn(c: Collapse): void {
    this.shown++;
    const r = this.rng;
    const n = c.points.length;
    const chunks = Math.min(L.chunksMax, Math.max(L.chunksMin, Math.round(n * L.chunksPerPoint)));
    const dust = Math.min(L.dustMax, Math.max(L.dustMin, Math.round(n * L.dustPerPoint)));
    const light = new THREE.Color(DirtLook.light);
    const dark = new THREE.Color(DirtLook.dark);
    const col = new THREE.Color();
    const cell = 0.25;
    for (let k = 0; k < chunks + dust; k++) {
      const isDust = k >= chunks;
      const from = c.points[Math.floor(r.range(0, n)) % n];
      const out = from.clone().sub(c.center);
      const len = out.length();
      if (len > 1e-6) out.divideScalar(len);
      const speed = isDust ? L.dustSpeed : L.chunkSpeed;
      const piece: Piece = {
        pos: from.clone().add(new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).multiplyScalar(cell * 0.5)),
        vel: new THREE.Vector3(out.x + r.range(-1, 1), r.range(0, 1) * L.pop + out.y * 0.3, out.z + r.range(-1, 1)).multiplyScalar(speed),
        spin: new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).multiplyScalar(L.spin),
        rot: new THREE.Euler(r.range(0, 6.3), r.range(0, 6.3), r.range(0, 6.3)),
        size: isDust ? r.range(L.dustSizeMin, L.dustSizeMax) : r.range(L.chunkSizeMin, L.chunkSizeMax),
        age: 0,
        life: (isDust ? L.dustLife : L.chunkLife) * r.range(0.75, 1.25),
      };
      if (isDust) piece.vel.y *= 0.4; // dust hangs and drifts
      const i = this.next;
      this.next = (this.next + 1) % L.pool;
      this.pieces[i] = piece;
      col.copy(dark).lerp(light, isDust ? r.range(0.7, 1) : r.range(0.1, 0.8));
      if (isDust) col.multiplyScalar(L.dustBright);
      this.mesh.setColorAt(i, col);
    }
  }
}
