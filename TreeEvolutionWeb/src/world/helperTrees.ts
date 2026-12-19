// Seed Nurture visuals: a falling seed (small brown ball) and helper trees that grow from a sprout to
// full size over their grow time (small stylised pines from treeShapes.ts with the foliage look; the crown
// brightens once grown, as it starts giving regen). Rebuilt when SeedNurture.version changes; scale and
// sway every frame.
import * as THREE from 'three';
import { FoliageWind, HelperTreeLook as L, TreeShape } from '../config/webTuning';
import type { SeedNurture } from '../game/seedNurture';
import { createMaterial, withLeafPicture } from '../render/materials';
import { buildTree, leafCardTexture, type TreePalette } from './terrain/treeShapes';

function palette(crown: number): TreePalette {
  const c = new THREE.Color(crown);
  const t = new THREE.Color(L.trunkColor);
  return { trunk: [t.r, t.g, t.b], low: [c.r * 0.55, c.g * 0.6, c.b * 0.7], high: [c.r * 1.2, c.g * 1.15, c.b * 0.9] };
}

export class HelperTreesView {
  readonly group = new THREE.Group();
  private trees = new THREE.Group();
  private seeds = new THREE.Group();
  private built = -1;
  /** [growing, grown][variant] */
  private treeGeo = [L.crownColor, L.grownCrownColor].map((c) => Array.from({ length: L.variants }, (_, v) => buildTree('conifer', 'near', v, palette(c))));
  private treeMat = TreeShape.leafPuffs
    ? createMaterial('foliage', false, true, FoliageWind.helperScale).material
    : withLeafPicture(createMaterial('foliage', false, true, FoliageWind.helperScale), leafCardTexture()); // canopies are leaf cards
  private seedGeo = new THREE.SphereGeometry(L.seedRadius, 8, 6);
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
      const geo = this.treeGeo[this.s.isGrown(h) ? 1 : 0][h.id % L.variants];
      const tree = new THREE.Mesh(geo, this.treeMat);
      tree.scale.setScalar(L.height);
      tree.rotation.y = h.id * 2.4;
      tree.castShadow = true;
      tree.receiveShadow = true;
      t.add(tree);
      this.trees.add(t);
    }
  }
}
