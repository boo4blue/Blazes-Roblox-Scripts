// Resource wisps (port of AResourceWisp): a glowing orb in the resource's colour arcs from the
// object into the sapling's crown on real time. Pooled; one shared sphere geometry.
import * as THREE from 'three';
import { Render } from '../config/webTuning';

const ORB_RADIUS = 0.07; // m
const ARC_HEIGHT = 1.2; // m above the midpoint
const END_SCALE = 0.35;

const easeInOut = (t: number, exp: number) => (t < 0.5 ? 0.5 * Math.pow(2 * t, exp) : 1 - 0.5 * Math.pow(2 * (1 - t), exp));

interface Flight {
  mesh: THREE.Mesh;
  start: THREE.Vector3;
  control: THREE.Vector3;
  elapsed: number;
  duration: number;
  onArrive?: () => void;
}

export class WispSystem {
  private readonly geometry = new THREE.SphereGeometry(ORB_RADIUS, 12, 8);
  private flights: Flight[] = [];
  private pool: THREE.Mesh[] = [];

  constructor(private scene: THREE.Scene, private target: () => THREE.Vector3) {}

  launch(from: [number, number, number], color: THREE.Color, flightSeconds: number, delaySeconds: number, onArrive?: () => void): void {
    const mesh =
      this.pool.pop() ?? new THREE.Mesh(this.geometry, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false }));
    (mesh.material as THREE.MeshBasicMaterial).color.copy(color).multiplyScalar(Render.emissiveStrength * 0.6);
    mesh.visible = false;
    mesh.castShadow = false;
    const start = new THREE.Vector3(...from);
    const control = start.clone().add(this.target()).multiplyScalar(0.5);
    control.y += ARC_HEIGHT;
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.flights.push({ mesh, start, control, elapsed: -delaySeconds, duration: Math.max(flightSeconds, 0.05), onArrive });
  }

  update(realDt: number): void {
    const end = this.target();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    this.flights = this.flights.filter((f) => {
      f.elapsed += realDt;
      if (f.elapsed < 0) return true;
      f.mesh.visible = true;
      const t = Math.min(f.elapsed / f.duration, 1);
      const e = easeInOut(t, 2);
      a.lerpVectors(f.start, f.control, e);
      b.lerpVectors(f.control, end, e);
      f.mesh.position.lerpVectors(a, b, e);
      f.mesh.scale.setScalar(1 + (END_SCALE - 1) * t * t);
      if (t < 1) return true;
      this.scene.remove(f.mesh);
      this.pool.push(f.mesh);
      f.onArrive?.();
      return false;
    });
  }

  get active(): number {
    return this.flights.length;
  }
}
