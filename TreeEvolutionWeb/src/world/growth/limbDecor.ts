// Leaves along every branch, thorns on Thorn branches, the fruit on Fruit branches and thorn
// barriers on the ground, each drawn as one InstancedMesh. Leaf / thorn placement is recomputed
// only when a branch's shape or type changes.
import * as THREE from 'three';
import { FoliageWind, GrowthLook, SaplingFoliage } from '../../config/webTuning';
import type { BranchTuning, BranchTypeTuning } from '../../data/growthTypes';
import type { Barrier } from '../../game/growth/branchTypes';
import type { Limb } from '../../game/growth/limb';
import { isSpirit } from '../../game/growth/spiritFruit';
import { ESSENCE } from '../../data/essenceTypes';
import { createMaterial } from '../../render/materials';

const GOLDEN = 2.39996; // radians between successive leaves
const LEAF_TILT = 0.7; // radians the leaf lifts off the branch
const FRUIT_HANG = 1.6; // fruit hangs this many fruit radii below the tip

function leafGeometry(size: number): THREE.BufferGeometry {
  // A pointed leaf blade in the XY plane, base at the origin, pointing along +Y.
  const w = size * 0.42;
  const pos = new Float32Array([0, 0, 0, w, size * 0.45, 0, 0, size, 0, -w, size * 0.45, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  const c = new THREE.Color(GrowthLook.leafColor);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([c.r * 0.7, c.g * 0.7, c.b * 0.7, c.r, c.g, c.b, c.r * 1.1, c.g * 1.1, c.b * 1.1, c.r, c.g, c.b]), 3));
  g.setAttribute('wind', new THREE.BufferAttribute(new Float32Array([0, 0.6, 1, 0.6]), 1));
  // Stylised foliage (render/foliageShader.ts): shade each leaf as part of a rounded volume behind it.
  g.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array([1, 1, 1, 1]), 1));
  const back = -size * SaplingFoliage.branchLeafClumpOffset;
  g.setAttribute('clump', new THREE.BufferAttribute(new Float32Array([0, size * 0.4, back, 0, size * 0.4, back, 0, size * 0.4, back, 0, size * 0.4, back]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function coloured(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Point and unit tangent at a distance along a limb's path. */
function sampleAt(pts: THREE.Vector3[], dist: number, outP: THREE.Vector3, outT: THREE.Vector3): boolean {
  let left = dist;
  for (let i = 1; i < pts.length; i++) {
    const seg = pts[i].distanceTo(pts[i - 1]);
    if (seg < 1e-9) continue;
    if (left <= seg) {
      outT.subVectors(pts[i], pts[i - 1]).normalize();
      outP.copy(pts[i - 1]).addScaledVector(outT, left);
      return true;
    }
    left -= seg;
  }
  return false;
}

export class LimbDecor {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh;
  private readonly thorns: THREE.InstancedMesh;
  private readonly fruit: THREE.InstancedMesh;
  private readonly barrier: THREE.InstancedMesh;
  private key = '';
  private barrierKey = '';
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly side = new THREE.Vector3();

  constructor(
    private b: BranchTuning,
    private types: BranchTypeTuning,
    private vineLeafSpacing = b.LeafSpacing,
  ) {
    const L = GrowthLook;
    this.leaves = new THREE.InstancedMesh(leafGeometry(b.LeafSize), createMaterial('foliage', false, true, FoliageWind.branchLeafScale).material, L.maxLeaves);
    this.thorns = new THREE.InstancedMesh(coloured(new THREE.ConeGeometry(0.012, b.ThornLength, 5), L.thornColor), createMaterial('surface').material, L.maxThorns);
    this.fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), L.maxFruit);
    this.barrier = new THREE.InstancedMesh(
      coloured(new THREE.ConeGeometry(0.035, L.barrierThornHeight, 5), L.thornColor),
      createMaterial('surface').material,
      L.maxBarriers * L.barrierThorns,
    );
    for (const im of [this.leaves, this.thorns, this.fruit, this.barrier]) {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true;
      this.group.add(im);
    }
    this.fruit.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(L.maxFruit * 3), 3);
  }

  /** Lush Canopy: extra leaves per metre (fraction); spacing = LeafSpacing / (1 + this). */
  leafDensity = 0;

  update(limbs: Limb[], barriers: Barrier[]): void {
    const key = this.leafDensity + '#' + limbs.filter((l) => l.kind !== 'root').map((l) => `${l.id}:${l.version}:${l.type}:${l.withered ? 1 : 0}`).join('|');
    if (key !== this.key) {
      this.key = key;
      this.placeLeavesAndThorns(limbs);
    }
    this.placeFruit(limbs);
    const bKey = barriers.map((b) => `${b.pos.x.toFixed(2)},${b.pos.z.toFixed(2)}`).join('|');
    if (bKey !== this.barrierKey) {
      this.barrierKey = bKey;
      this.placeBarriers(barriers);
    }
  }

  private placeLeavesAndThorns(limbs: Limb[]): void {
    const L = GrowthLook;
    let leaves = 0;
    let thorns = 0;
    for (const l of limbs) {
      if (l.kind === 'root' || l.withered) continue;
      const len = l.length;
      // Leaves (vines: their own spacing, smaller leaves, no Lush Canopy)
      const vine = l.kind === 'vine';
      const spacing = vine ? this.vineLeafSpacing : this.b.LeafSpacing / (1 + this.leafDensity);
      const size = vine ? L.vineLeafScale : 1;
      for (let k = 0; (k + 0.5) * spacing < len && leaves < L.maxLeaves; k++) {
        const d = (k + 0.5) * spacing;
        if (!sampleAt(l.points, d, this.p, this.t)) break;
        const r = l.radiusAt(d / len);
        const angle = k * GOLDEN + l.id;
        this.side.set(Math.cos(angle), 0, Math.sin(angle));
        this.side.addScaledVector(this.t, -this.side.dot(this.t));
        if (this.side.lengthSq() < 1e-6) this.side.set(0, 1, 0);
        this.side.normalize();
        // Leaf points outward (side), lifted toward the branch direction.
        const dir = this.side.clone().multiplyScalar(Math.cos(LEAF_TILT)).addScaledVector(this.t, Math.sin(LEAF_TILT)).normalize();
        this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        const growth = Math.min(1, (len - d) / (spacing * 2)); // young leaves near the tip are smaller
        const sc = (0.45 + 0.55 * growth) * size;
        this.p.addScaledVector(this.side, r);
        this.m.compose(this.p, this.q, this.s.set(sc, sc, sc));
        this.leaves.setMatrixAt(leaves++, this.m);
      }
      // Thorns
      if (l.type !== 'thorn') continue;
      for (let k = 0; (k + 0.5) * this.b.ThornSpacing < len && thorns < L.maxThorns; k++) {
        const d = (k + 0.5) * this.b.ThornSpacing;
        if (!sampleAt(l.points, d, this.p, this.t)) break;
        const angle = k * 2.1 + l.id * 0.7;
        this.side.set(Math.cos(angle), Math.sin(angle * 1.3) * 0.5, Math.sin(angle));
        this.side.addScaledVector(this.t, -this.side.dot(this.t)).normalize();
        this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.side.clone().addScaledVector(this.t, 0.35).normalize());
        this.p.addScaledVector(this.side, l.radiusAt(d / len) + this.b.ThornLength * 0.4);
        this.m.compose(this.p, this.q, this.s.set(1, 1, 1));
        this.thorns.setMatrixAt(thorns++, this.m);
      }
    }
    this.leaves.count = leaves;
    this.thorns.count = thorns;
    this.leaves.instanceMatrix.needsUpdate = true;
    this.thorns.instanceMatrix.needsUpdate = true;
  }

  private placeFruit(limbs: Limb[]): void {
    const L = GrowthLook;
    const unripe = new THREE.Color(L.fruitUnripe);
    const ripe = new THREE.Color(L.fruitRipe);
    const spiritUnripe = new THREE.Color(L.spiritUnripe);
    const spiritRipe = new THREE.Color(L.spiritRipe);
    const c = new THREE.Color();
    let n = 0;
    for (const l of limbs) {
      if (l.kind !== 'branch' || (l.type !== 'fruit' && l.type !== 'spirit') || l.sealed || l.withered || n >= L.maxFruit) continue;
      const spirit = isSpirit(l);
      const r = (spirit ? ESSENCE.SpiritFruit.Radius : this.types.Fruit.FruitRadius) * (0.3 + 0.7 * l.fruit);
      const tip = l.tip();
      this.p.set(tip.x, tip.y - r * FRUIT_HANG, tip.z);
      this.m.compose(this.p, this.q.identity(), this.s.set(r, r * 1.1, r));
      this.fruit.setMatrixAt(n, this.m);
      if (spirit) c.copy(spiritUnripe).lerp(spiritRipe, l.fruit);
      else c.copy(unripe).lerp(ripe, l.fruit);
      if (l.fruit >= 1) c.multiplyScalar(1 + (spirit ? L.spiritGlow : L.fruitGlow));
      this.fruit.setColorAt(n, c);
      n++;
    }
    this.fruit.count = n;
    this.fruit.instanceMatrix.needsUpdate = true;
    if (this.fruit.instanceColor) this.fruit.instanceColor.needsUpdate = true;
  }

  private placeBarriers(barriers: Barrier[]): void {
    const L = GrowthLook;
    let n = 0;
    for (const b of barriers.slice(0, L.maxBarriers)) {
      for (let k = 0; k < L.barrierThorns; k++) {
        const a = (k / L.barrierThorns) * Math.PI * 2;
        const rad = this.types.Thorn.BarrierRadius * (k % 2 === 0 ? 1 : 0.8);
        this.p.set(b.pos.x + Math.cos(a) * rad, b.pos.y + L.barrierThornHeight * 0.4, b.pos.z + Math.sin(a) * rad);
        this.side.set(Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35).normalize();
        this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.side);
        this.m.compose(this.p, this.q, this.s.set(1, 1, 1));
        this.barrier.setMatrixAt(n++, this.m);
      }
    }
    this.barrier.count = n;
    this.barrier.instanceMatrix.needsUpdate = true;
  }
}
