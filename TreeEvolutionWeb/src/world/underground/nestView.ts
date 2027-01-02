// Nest details (underground system phase 3; game/underground/nests.ts): the anthill — a crumbly dirt mound with a
// dark hole on the ground where an ant nest's exit shaft comes up (seen from above and below) — and a clutch of
// pale eggs on the floor of each breeding nest's queen hall (gone once its queen is dead). The halls themselves are
// the nest's dirt chamber (dirtView.ts); the bugs are drawn by undergroundObjects.ts. Rebuilt when the nests change.
// Numbers: NestLook (webTuning.ts).
import * as THREE from 'three';
import { NestLook as L } from '../../config/webTuning';
import type { NestSystem } from '../../game/underground/nests';
import { SeededRandom } from '../random';
import { valueNoise3 } from '../../game/underground/dirtVolume';

/** Rounded, crater-topped mound with soft lumps (smooth noise of the position, so the lathe seam closes). */
function anthillGeometry(seed: number): THREE.BufferGeometry {
  const profile = L.anthillProfile.map(([r, y]) => new THREE.Vector2(r * L.anthillRadius, y * L.anthillHeight));
  const g = new THREE.LatheGeometry(profile, L.anthillSegments);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 1 + L.anthillLumps * valueNoise3(x * L.lumpScale, y * L.lumpScale, z * L.lumpScale, seed);
    pos.setXYZ(i, x * k, y * (2 - k), z * k);
  }
  g.computeVertexNormals();
  return g;
}

export class NestView {
  /** Always shown (the anthill stands on the surface). */
  readonly group = new THREE.Group();
  /** Underground-only details (eggs). */
  readonly under = new THREE.Group();
  private readonly dirtMat = new THREE.MeshLambertMaterial({ color: L.anthill, side: THREE.DoubleSide });
  private readonly holeMat = new THREE.MeshBasicMaterial({ color: L.hole });
  private readonly eggMat = new THREE.MeshLambertMaterial({ color: L.egg, emissive: L.eggGlow });
  private readonly eggGeo = new THREE.SphereGeometry(L.eggSize, 8, 6).scale(1, 0.75, 1.35);
  private readonly holeGeo = new THREE.CircleGeometry(L.anthillRadius * L.holeFraction, 12).rotateX(-Math.PI / 2);
  private seen = -1;
  anthills = 0;
  eggs = 0;

  constructor(private readonly nests: NestSystem) {
    this.group.add(this.under);
  }

  update(): void {
    if (this.nests.version === this.seen) return;
    this.seen = this.nests.version;
    for (const g of [this.group, this.under]) {
      for (const c of [...g.children]) {
        if (c === this.under) continue;
        g.remove(c);
        if (c instanceof THREE.Mesh && c.geometry !== this.holeGeo && c.geometry !== this.eggGeo) c.geometry.dispose();
      }
    }
    this.anthills = 0;
    this.eggs = 0;
    for (const n of this.nests.nests) {
      if (n.top) {
        const hill = new THREE.Mesh(anthillGeometry(n.id * 31 + 7), this.dirtMat);
        hill.position.copy(n.top);
        hill.position.y -= L.sink;
        const hole = new THREE.Mesh(this.holeGeo, this.holeMat);
        hole.position.set(0, L.anthillProfile[1][1] * L.anthillHeight - L.holeDrop, 0);
        hill.add(hole);
        this.group.add(hill);
        this.anthills++;
      }
      if (!n.cleared && !n.queenDead) {
        const q = this.nests.queenHall(n);
        const r = n.chamber.spec.halls[1]?.[3] ?? 1;
        const mesh = new THREE.InstancedMesh(this.eggGeo, this.eggMat, L.eggs);
        const rng = new SeededRandom(n.id * 131 + 3);
        const m = new THREE.Matrix4();
        const quat = new THREE.Quaternion();
        for (let i = 0; i < L.eggs; i++) {
          const a = rng.range(-Math.PI, Math.PI);
          const d = r * rng.range(0.3, 0.62); // round the queen
          const p = new THREE.Vector3(q.x + Math.cos(a) * d, 0, q.z + Math.sin(a) * d);
          // Rest on the hall's floor (a ball of radius r round q), a little sunk in.
          const fx = p.x - q.x;
          const fz = p.z - q.z;
          p.y = q.y - Math.sqrt(Math.max(0, r * r - fx * fx - fz * fz)) * 0.92 + L.eggSize * 0.5;
          quat.setFromEuler(new THREE.Euler(rng.range(-0.4, 0.4), rng.range(-Math.PI, Math.PI), rng.range(-0.4, 0.4)));
          m.compose(p, quat, new THREE.Vector3(1, 1, 1).multiplyScalar(rng.range(0.8, 1.2)));
          mesh.setMatrixAt(i, m);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        this.under.add(mesh);
        this.eggs += L.eggs;
      }
    }
  }
}
