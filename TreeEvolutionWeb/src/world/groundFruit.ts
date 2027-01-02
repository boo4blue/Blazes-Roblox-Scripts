// Draws fruit off the branch: fruit falling / lying on the ground (normal red, spirit glowing gold)
// and Spirit Blooms (a stem with a gold bulb that grows after planting and glows brighter the more
// Life Essence it holds). Positions are re-read every frame (falling fruit); the data is FruitStore.
import * as THREE from 'three';
import { GroundFruitLook as G, GrowthLook as L } from '../config/webTuning';
import type { FruitStore } from '../game/fruit/fruitStore';

export class GroundFruitView {
  readonly group = new THREE.Group();
  private fruit: THREE.InstancedMesh;
  private stems: THREE.InstancedMesh;
  private bulbs: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private normal = new THREE.Color(L.fruitRipe).multiplyScalar(1 + L.fruitGlow);
  private spirit = new THREE.Color(L.spiritRipe).multiplyScalar(1 + L.spiritGlow);
  private gold = new THREE.Color(L.spiritRipe);

  constructor(
    private store: FruitStore,
    private ground: (x: number, z: number) => number,
    private capacity: number,
  ) {
    this.group.name = 'ground-fruit';
    const lambert = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), lambert(), G.maxFruit);
    const stemGeo = new THREE.CylinderGeometry(G.stemRadius * 0.7, G.stemRadius, 1, 6);
    stemGeo.translate(0, 0.5, 0); // base at the origin, 1 m tall (scaled)
    this.stems = new THREE.InstancedMesh(stemGeo, new THREE.MeshLambertMaterial({ color: G.stemColor }), G.maxBlooms);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), lambert(), G.maxBlooms);
    for (const mesh of [this.fruit, this.stems, this.bulbs]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    // Make instanceColor exist before the first frame.
    this.fruit.setColorAt(0, this.normal);
    this.bulbs.setColorAt(0, this.gold);
  }

  update(realTime: number): void {
    const st = this.store;
    let n = 0;
    for (const f of st.ground) {
      if (n >= G.maxFruit) break;
      const r = st.radiusOf(f.spirit);
      this.p.set(f.x, f.y, f.z);
      this.m.compose(this.p, this.q.identity(), this.s.set(r, r * 1.1, r));
      this.fruit.setMatrixAt(n, this.m);
      this.fruit.setColorAt(n, f.spirit ? this.spirit : this.normal);
      n++;
    }
    this.fruit.count = n;
    this.fruit.instanceMatrix.needsUpdate = true;
    if (this.fruit.instanceColor) this.fruit.instanceColor.needsUpdate = true;

    const pulse = 1 - G.pulseDepth + G.pulseDepth * Math.sin(realTime * Math.PI * 2 * G.pulseHz);
    const grow = st.growSeconds();
    let b = 0;
    for (const bl of st.blooms) {
      if (b >= G.maxBlooms) break;
      const k = G.sproutScale + (1 - G.sproutScale) * Math.min(1, bl.growth / Math.max(grow, 1e-6));
      const y = this.ground(bl.x, bl.z);
      const h = G.stemHeight * k;
      this.p.set(bl.x, y, bl.z);
      this.m.compose(this.p, this.q.identity(), this.s.set(k, h, k));
      this.stems.setMatrixAt(b, this.m);
      const r = G.bulbRadius * k;
      this.p.set(bl.x, y + h + r * 0.6, bl.z);
      this.m.compose(this.p, this.q, this.s.set(r, r * 1.15, r));
      this.bulbs.setMatrixAt(b, this.m);
      const fill = st.isGrown(bl) ? Math.min(1, bl.essence / Math.max(this.capacity, 1e-6)) : 0;
      const glow = (G.bulbEmptyGlow + (G.bulbFullGlow - G.bulbEmptyGlow) * fill) * (st.isGrown(bl) ? pulse : 0);
      this.c.copy(this.gold).multiplyScalar(1 + glow);
      if (!st.isGrown(bl)) this.c.lerp(new THREE.Color(L.spiritUnripe), 1 - k);
      this.bulbs.setColorAt(b, this.c);
      b++;
    }
    this.stems.count = b;
    this.bulbs.count = b;
    this.stems.instanceMatrix.needsUpdate = true;
    this.bulbs.instanceMatrix.needsUpdate = true;
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
  }
}
