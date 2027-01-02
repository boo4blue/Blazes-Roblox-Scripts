// Draws the items lying in the world (game/items/worldItems.ts, phase B): a small glowing model per item that
// spins and bobs just above the ground so it is easy to spot. HUD Vision glasses: two lens rings and a bridge.
import * as THREE from 'three';
import type { ItemId, ItemVisualTuning } from '../data/itemTypes';
import type { WorldItem } from '../game/items/worldItems';

function glassesModel(color: THREE.Color): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x22313a, emissive: color, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.4 });
  const lens = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true, opacity: 0.45 });
  const ring = new THREE.TorusGeometry(0.075, 0.012, 8, 24);
  const disc = new THREE.CircleGeometry(0.07, 20);
  for (const side of [-1, 1]) {
    const r = new THREE.Mesh(ring, mat);
    r.position.x = side * 0.095;
    g.add(r);
    const d = new THREE.Mesh(disc, lens);
    d.position.x = side * 0.095;
    g.add(d);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.16), mat);
    arm.position.set(side * 0.17, 0.02, -0.08);
    g.add(arm);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.012), mat);
  bridge.position.y = 0.03;
  g.add(bridge);
  return g;
}

const MODELS: Record<ItemId, (c: THREE.Color) => THREE.Group> = { hud_vision: glassesModel };

export class WorldItemView {
  readonly group = new THREE.Group();
  private shown = new Map<number, THREE.Group>();
  private color: THREE.Color;

  constructor(
    private t: ItemVisualTuning,
    private ground: (x: number, z: number) => number,
  ) {
    this.color = new THREE.Color(t.GlowColor);
    this.group.name = 'world-items';
  }

  update(items: readonly WorldItem[], time: number): void {
    const keep = new Set(items.map((w) => w.key));
    for (const [k, m] of this.shown) {
      if (keep.has(k)) continue;
      this.group.remove(m);
      this.shown.delete(k);
    }
    for (const w of items) {
      let m = this.shown.get(w.key);
      if (!m) {
        m = MODELS[w.item](this.color);
        this.shown.set(w.key, m);
        this.group.add(m);
      }
      const bob = Math.sin(time * this.t.BobPerSecond + w.key) * this.t.BobHeight;
      m.position.set(w.x, this.ground(w.x, w.z) + this.t.GroundLift + this.t.BobHeight + bob, w.z);
      m.rotation.y = time * this.t.SpinPerSecond + w.key;
    }
  }
}
