// Step 6c: simple visual effects for creature abilities. A puff is a soft sphere that swells and
// fades (Kick, Dash, Soar, Glow Dust); a ring lies on the ground and pulses (Lure Light); a hole is a
// dark disc on the ground (Burrow). Colours come from the ability tuning. Real time.
import * as THREE from 'three';
import type { AbilityDef } from '../data/beastTypes';

type Kind = 'puff' | 'ring' | 'hole';

interface Effect {
  mesh: THREE.Mesh;
  kind: Kind;
  age: number;
  seconds: number;
  radius: number;
  peak: number; // opacity at its strongest
}

const PUFF_OPACITY = 0.08; // a faint additive glow; the particles (fx/) carry the effect
const RING_OPACITY = 0.5;
const HOLE_OPACITY = 0.85;
const RING_WIDTH = 0.12; // fraction of the radius
const RING_PULSE_HZ = 1.2;
const GROUND_LIFT = 0.03; // m: keeps flat effects off the ground (no z-fighting)
const FADE_FRACTION = 0.25; // rings and holes fade over this last part of their life

export class AbilityFx {
  readonly group = new THREE.Group();
  private effects: Effect[] = [];
  private sphere = new THREE.SphereGeometry(1, 16, 12);
  private disc = new THREE.CircleGeometry(1, 24);
  private ring = new THREE.RingGeometry(1 - RING_WIDTH, 1, 40);

  constructor(private ground: (x: number, z: number) => number) {}

  /** Starts the effect for an ability used at (x, y, z). */
  play(def: AbilityDef, x: number, y: number, z: number, radius: number, seconds: number): void {
    const kind: Kind = def.Id === 'burrow' ? 'hole' : def.Id === 'lure_light' ? 'ring' : 'puff';
    const color = new THREE.Color(def.Color[0], def.Color[1], def.Color[2]);
    const peak = kind === 'hole' ? HOLE_OPACITY : kind === 'ring' ? RING_OPACITY : PUFF_OPACITY;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: peak,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: kind === 'puff' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const geo = kind === 'puff' ? this.sphere : kind === 'ring' ? this.ring : this.disc;
    const mesh = new THREE.Mesh(geo, mat);
    if (kind === 'puff') mesh.position.set(x, y + radius * 0.5, z);
    else {
      mesh.position.set(x, this.ground(x, z) + GROUND_LIFT, z);
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.setScalar(radius);
    }
    mesh.renderOrder = 2;
    this.group.add(mesh);
    this.effects.push({ mesh, kind, age: 0, seconds: Math.max(seconds, 0.05), radius, peak });
  }

  update(dt: number): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.age += dt;
      const k = e.age / e.seconds;
      const mat = e.mesh.material as THREE.MeshBasicMaterial;
      if (k >= 1) {
        this.group.remove(e.mesh);
        mat.dispose();
        this.effects.splice(i, 1);
        continue;
      }
      const fade = k > 1 - FADE_FRACTION ? (1 - k) / FADE_FRACTION : 1;
      if (e.kind === 'puff') {
        e.mesh.scale.setScalar(e.radius * (0.3 + 0.7 * Math.sqrt(k)));
        mat.opacity = e.peak * (1 - k);
      } else if (e.kind === 'ring') {
        e.mesh.scale.setScalar(e.radius * (0.92 + 0.08 * Math.sin(e.age * Math.PI * 2 * RING_PULSE_HZ)));
        mat.opacity = e.peak * fade;
      } else mat.opacity = e.peak * fade;
    }
  }

  get count(): number {
    return this.effects.length;
  }
}
