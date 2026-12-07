// Broken trees and rocks (digging overhaul phase E; game/surface/sceneryBreaks.ts): hides the broken ones in the
// scenery (WorldTrees / AreaDecor), tips a copy of each broken tree over away from the blow, and when it lands
// bursts it into wood chunks and leaves; a broken rock shatters into chunks and dust at once. Pieces fly, spin,
// bounce on the ground and shrink away. One pooled InstancedMesh (the oldest piece is reused when it is full).
// Numbers: SceneryBreakLook (webTuning.ts).
import * as THREE from 'three';
import { SceneryBreakLook as L } from '../../config/webTuning';
import type { SceneryBreak, SceneryBreaks, SceneryItem } from '../../game/surface/sceneryBreaks';
import type { AreaDecor } from '../terrain/areaDecor';
import type { WorldTrees } from '../terrain/worldDecor';
import { SeededRandom } from '../random';

interface Piece {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  rot: THREE.Euler;
  size: number;
  age: number;
  life: number;
  leaf: boolean;
  /** Shape: wood splinters are long, leaves flat, rock pieces round. */
  shape: THREE.Vector3;
}

interface Falling {
  group: THREE.Group;
  item: SceneryItem;
  /** Horizontal fall direction (unit). */
  dir: THREE.Vector3;
  axis: THREE.Vector3;
  age: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const WOOD_SHAPE = new THREE.Vector3(...L.woodShape);
const LEAF_SHAPE = new THREE.Vector3(...L.leafShape);
const ROCK_SHAPE = new THREE.Vector3(1, 1, 1);

export class SceneryBreakView {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly pieces: (Piece | null)[] = [];
  private readonly falling: Falling[] = [];
  private next = 0;
  private seen = -1;
  private lastTime: number | null = null;
  private readonly rng = new SeededRandom(L.seed);
  /** Pieces flying now / trees falling now / breaks shown so far (tests). */
  live = 0;
  shown = 0;
  get fallingNow(): number {
    return this.falling.length;
  }

  constructor(
    private readonly breaks: SceneryBreaks,
    private readonly trees: WorldTrees,
    private readonly decor: AreaDecor,
    private readonly ground: (x: number, z: number) => number,
  ) {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), L.pool);
    this.mesh.frustumCulled = false; // pieces fly anywhere; the pool is small
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    const c = new THREE.Color(L.wood);
    for (let i = 0; i < L.pool; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, c);
      this.pieces.push(null);
    }
    this.group.add(this.mesh);
    trees.hidden = (x, z) => breaks.isBroken('tree', x, z);
    decor.hidden = (kind, x, z) => (kind === 'Boulders' ? breaks.isBroken('rock', x, z) : kind === 'Giants' ? breaks.isBroken('giant', x, z) : false);
  }

  update(realTime: number): void {
    const dt = this.lastTime === null ? 0 : Math.min(0.1, Math.max(0, realTime - this.lastTime));
    this.lastTime = realTime;
    if (this.breaks.version !== this.seen) {
      this.seen = this.breaks.version;
      this.trees.refresh();
      this.decor.refresh();
    }
    for (const b of this.breaks.takeBreaks()) this.start(b);
    this.stepFalling(dt);
    this.stepPieces(dt);
  }

  private start(b: SceneryBreak): void {
    this.shown++;
    const it = b.item;
    if (it.kind === 'rock') {
      this.shatterRock(it);
      return;
    }
    const model = it.kind === 'tree' ? this.trees.model(it.x, it.z) : this.decor.model('Giants', it.x, it.z);
    const dir = new THREE.Vector3(it.x - b.from.x, 0, it.z - b.from.z);
    if (dir.lengthSq() < 1e-6) dir.set(Math.cos(it.x * 7.1 + it.z), 0, Math.sin(it.x * 7.1 + it.z)); // straight on: any way
    dir.normalize();
    if (!model) {
      this.burstTree(it, dir);
      return;
    }
    this.group.add(model);
    this.falling.push({ group: model, item: it, dir, axis: new THREE.Vector3().crossVectors(UP, dir).normalize(), age: 0 });
  }

  private stepFalling(dt: number): void {
    const max = (L.fallAngleDeg * Math.PI) / 180;
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.age += dt;
      const k = Math.min(1, f.age / L.fallSeconds);
      f.group.quaternion.setFromAxisAngle(f.axis, max * k * k); // speeds up like a real fall
      if (k < 1) continue;
      this.group.remove(f.group);
      this.falling.splice(i, 1);
      this.burstTree(f.item, f.dir);
    }
  }

  private height(it: SceneryItem): number {
    return it.kind === 'giant' ? it.size * L.giantHeight : it.size;
  }

  /** The landed tree breaks up along its length. */
  private burstTree(it: SceneryItem, dir: THREE.Vector3): void {
    const r = this.rng;
    const h = this.height(it);
    const grow = 1 + h * L.sizeGrow;
    const wood = new THREE.Color(L.wood);
    const dark = new THREE.Color(L.woodDark);
    const leaf = new THREE.Color(L.leaf);
    const dry = new THREE.Color(L.leafDry);
    const col = new THREE.Color();
    const leaves = it.leafy === false ? 0 : L.leafBits;
    for (let k = 0; k < L.woodChunks + leaves; k++) {
      const isLeaf = k >= L.woodChunks;
      // Wood along the whole trunk, leaves round the crown (its far half).
      const u = isLeaf ? r.range(0.5, 1) : r.range(0, 1);
      const x = it.x + dir.x * u * h;
      const z = it.z + dir.z * u * h;
      const pos = new THREE.Vector3(x, this.ground(x, z) + r.range(0.1, 0.6) * grow, z);
      const speed = isLeaf ? L.leafSpeed : L.chunkSpeed;
      const vel = new THREE.Vector3(r.range(-1, 1) + dir.x * 0.4, r.range(0.3, 1) * L.pop, r.range(-1, 1) + dir.z * 0.4).multiplyScalar(speed);
      const [s0, s1] = isLeaf ? L.leafSize : L.woodSize;
      col.copy(isLeaf ? leaf : dark).lerp(isLeaf ? dry : wood, r.range(0, 1));
      this.add(pos, vel, r.range(s0, s1) * grow, isLeaf ? L.leafLife : L.chunkLife, isLeaf, col, isLeaf ? LEAF_SHAPE : WOOD_SHAPE);
    }
  }

  private shatterRock(it: SceneryItem): void {
    const r = this.rng;
    const base = new THREE.Color(...(it.color ?? [0.45, 0.44, 0.42]));
    const col = new THREE.Color();
    const centre = new THREE.Vector3(it.x, it.y + it.size * 0.25, it.z);
    for (let k = 0; k < L.rockChunks + L.rockDust; k++) {
      const isDust = k >= L.rockChunks;
      const out = new THREE.Vector3(r.range(-1, 1), r.range(0, 1), r.range(-1, 1)).normalize();
      const pos = centre.clone().addScaledVector(out, it.size * 0.3 * r.range(0.2, 1));
      const vel = out.clone().multiplyScalar(isDust ? L.dustSpeed : L.chunkSpeed);
      vel.y += L.pop * (isDust ? 0.5 : 1);
      const [s0, s1] = isDust ? L.dustSize : L.rockSize;
      const size = isDust ? r.range(s0, s1) : r.range(s0, s1) * it.size;
      col.copy(base).multiplyScalar(isDust ? L.dustBright : r.range(L.rockShade[0], L.rockShade[1]));
      this.add(pos, vel, size, isDust ? L.dustLife : L.chunkLife, isDust, col, ROCK_SHAPE);
    }
  }

  private add(pos: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, light: boolean, col: THREE.Color, shape: THREE.Vector3): void {
    const r = this.rng;
    const i = this.next;
    this.next = (this.next + 1) % L.pool;
    this.pieces[i] = {
      pos,
      vel,
      spin: new THREE.Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).multiplyScalar(L.spin),
      rot: new THREE.Euler(r.range(0, 6.3), r.range(0, 6.3), r.range(0, 6.3)),
      size,
      age: 0,
      life: life * r.range(0.75, 1.25),
      leaf: light,
      shape,
    };
    this.mesh.setColorAt(i, col);
  }

  private stepPieces(dt: number): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    let live = 0;
    let changed = false;
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      if (!p) continue;
      changed = true;
      p.age += dt;
      if (p.age >= p.life) {
        this.pieces[i] = null;
        this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        continue;
      }
      live++;
      p.vel.y -= (p.leaf ? L.leafGravity : L.gravity) * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - (p.leaf ? L.leafDrag : L.drag) * dt));
      p.pos.addScaledVector(p.vel, dt);
      const floor = this.ground(p.pos.x, p.pos.z) + p.size * 0.5;
      if (p.pos.y < floor) {
        p.pos.y = floor;
        if (p.vel.y < 0) p.vel.y *= -L.bounce;
        p.vel.x *= L.slide;
        p.vel.z *= L.slide;
        p.spin.multiplyScalar(L.slide);
      }
      p.rot.x += p.spin.x * dt;
      p.rot.y += p.spin.y * dt;
      p.rot.z += p.spin.z * dt;
      const t = p.age / p.life;
      const k = t < L.shrinkFrom ? 1 : 1 - (t - L.shrinkFrom) / (1 - L.shrinkFrom);
      s.copy(p.shape).multiplyScalar(p.size * Math.max(0, k));
      this.mesh.setMatrixAt(i, m.compose(p.pos, q.setFromEuler(p.rot), s));
    }
    this.live = live;
    if (changed) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
  }
}
