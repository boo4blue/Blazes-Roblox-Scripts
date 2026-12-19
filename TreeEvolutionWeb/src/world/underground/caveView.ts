// Cave mouths (underground system phase 4; game/underground/caves.ts): cuts the terrain hole at each mouth
// (render/groundHoles.ts) and rings it with half-buried rocks that hide the hole's edge. The cave itself (shaft,
// ramp, halls) is its dirt chamber, drawn by dirtView.ts (`above`). Rebuilt when the caves change. Always shown.
// Numbers: CaveLook (webTuning.ts).
import * as THREE from 'three';
import { CaveLook as L } from '../../config/webTuning';
import type { CaveSystem } from '../../game/underground/caves';
import { setGroundHoles } from '../../render/groundHoles';
import { SeededRandom } from '../random';

export class CaveView {
  readonly group = new THREE.Group();
  private readonly rockGeo = new THREE.DodecahedronGeometry(1, 0);
  private readonly rockMat = new THREE.MeshLambertMaterial({ vertexColors: false, flatShading: true });
  private mesh: THREE.InstancedMesh | null = null;
  private seen = -1;
  rocks = 0;

  constructor(
    private readonly caves: CaveSystem,
    private readonly ground: (x: number, z: number) => number,
  ) {}

  update(): void {
    if (this.caves.version === this.seen) return;
    this.seen = this.caves.version;
    setGroundHoles(this.caves.mouths().map((m) => ({ ...m, r: m.r * L.holeShrink })));
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
    }
    const n = this.caves.caves.length * L.rocks;
    this.rocks = n;
    if (n === 0) {
      this.mesh = null;
      return;
    }
    const mesh = new THREE.InstancedMesh(this.rockGeo, this.rockMat, n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const light = new THREE.Color(L.rock);
    const dark = new THREE.Color(L.rockDark);
    let i = 0;
    for (const cave of this.caves.caves) {
      const rng = new SeededRandom(cave.id * 7349 + 11);
      for (let k = 0; k < L.rocks; k++) {
        const a = ((k + rng.range(-0.3, 0.3)) / L.rocks) * Math.PI * 2;
        const size = rng.range(L.rockSizeMin, L.rockSizeMax);
        const ring = cave.radius * L.rockRing + size * 0.35;
        p.set(cave.mouth.x + Math.cos(a) * ring, 0, cave.mouth.z + Math.sin(a) * ring);
        p.y = this.ground(p.x, p.z) - size * L.rockSink;
        q.setFromEuler(e.set(rng.range(-0.5, 0.5), rng.range(-Math.PI, Math.PI), rng.range(-0.5, 0.5)));
        s.set(size * rng.range(0.9, 1.3), size * rng.range(0.6, 0.9), size * rng.range(0.9, 1.3));
        m.compose(p, q, s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, c.copy(dark).lerp(light, rng.next()));
        i++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mesh = mesh;
    this.group.add(mesh);
  }
}
