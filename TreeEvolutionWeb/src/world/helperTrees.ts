// Seed Nurture visuals: a falling seed (small brown ball) and helper trees that grow from a sprout to
// full size over their grow time (a trunk and two stacked cones; the crown brightens once grown, as
// it starts giving regen). Rebuilt when SeedNurture.version changes; scale and sway every frame.
import * as THREE from 'three';
import { HelperTreeLook as L } from '../config/webTuning';
import type { SeedNurture } from '../game/seedNurture';

export class HelperTreesView {
  readonly group = new THREE.Group();
  private trees = new THREE.Group();
  private seeds = new THREE.Group();
  private built = -1;
  private trunkGeo = new THREE.CylinderGeometry(L.trunkRadius * 0.7, L.trunkRadius, L.trunkHeight, 7);
  private crownGeo = new THREE.ConeGeometry(L.crownRadius, L.crownHeight, 10);
  private seedGeo = new THREE.SphereGeometry(L.seedRadius, 8, 6);
  private trunkMat = new THREE.MeshLambertMaterial({ color: L.trunkColor });
  private crownMat = new THREE.MeshLambertMaterial({ color: L.crownColor });
  private grownMat = new THREE.MeshLambertMaterial({ color: L.grownCrownColor });
  private seedMat = new THREE.MeshLambertMaterial({ color: L.seedColor });

  constructor(
    private s: SeedNurture,
    private ground: (x: number, z: number) => number,
  ) {
    this.group.name = 'helper-trees';
    this.group.add(this.trees, this.seeds);
  }

  update(realTime: number): void {
    if (this.built !== this.s.version) this.rebuild();
    this.s.trees.forEach((h, i) => {
      const g = this.trees.children[i];
      if (!g) return;
      const k = L.sproutScale + (1 - L.sproutScale) * this.s.progress(h);
      g.scale.setScalar(k);
      g.rotation.z = THREE.MathUtils.degToRad(L.swayDeg) * Math.sin(realTime * Math.PI * 2 * L.swayHz + h.id);
    });
    // Falling seeds: one mesh each, reused.
    while (this.seeds.children.length < this.s.falling.length) this.seeds.add(new THREE.Mesh(this.seedGeo, this.seedMat));
    this.seeds.children.forEach((m, i) => {
      const f = this.s.falling[i];
      m.visible = !!f;
      if (f) m.position.set(f.x, f.y, f.z);
    });
  }

  private rebuild(): void {
    this.built = this.s.version;
    this.trees.clear();
    for (const h of this.s.trees) {
      const t = new THREE.Group();
      t.position.set(h.x, this.ground(h.x, h.z), h.z);
      const trunk = new THREE.Mesh(this.trunkGeo, this.trunkMat);
      trunk.position.y = L.trunkHeight / 2;
      const crownMat = this.s.isGrown(h) ? this.grownMat : this.crownMat;
      const low = new THREE.Mesh(this.crownGeo, crownMat);
      low.position.y = L.trunkHeight * 0.75;
      const top = new THREE.Mesh(this.crownGeo, crownMat);
      top.position.y = L.trunkHeight * 0.75 + L.crownHeight * 0.45;
      top.scale.setScalar(0.75);
      t.add(trunk, low, top);
      this.trees.add(t);
    }
  }
}
