// A glowing road gate (web only, Phase C): two posts, a lintel and a pulsing ring on the ground. Used at the
// forest edge (it leads to the world map) and for each area's gate on the map. Glow pulses at PulsePerSecond.
import * as THREE from 'three';
import type { ForestGateTuning } from '../data/worldMapTypes';

export class RoadGate {
  readonly group = new THREE.Group();
  private ringMat: THREE.MeshBasicMaterial;
  private glowMat: THREE.MeshStandardMaterial;
  private phase = 0;

  constructor(
    private g: ForestGateTuning,
    color: string = g.Color,
    ringRadius: number = g.TriggerRadius,
  ) {
    const c = new THREE.Color(color);
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.85 });
    this.glowMat = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2, roughness: 0.4 });
    const post = new THREE.CylinderGeometry(g.PostRadius, g.PostRadius * 1.2, g.ArchHeight, 10);
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(post, wood);
      p.position.set((side * g.ArchWidth) / 2, g.ArchHeight / 2, 0);
      p.castShadow = true;
      this.group.add(p);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(g.PostRadius * 1.6, 12, 8), this.glowMat);
      cap.position.set((side * g.ArchWidth) / 2, g.ArchHeight + g.PostRadius, 0);
      this.group.add(cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(g.ArchWidth + g.PostRadius * 4, g.PostRadius * 1.6, g.PostRadius * 2.2), wood);
    lintel.position.y = g.ArchHeight - g.PostRadius;
    lintel.castShadow = true;
    this.group.add(lintel);
    const band = new THREE.Mesh(new THREE.BoxGeometry(g.ArchWidth, g.PostRadius * 0.6, g.PostRadius * 2.4), this.glowMat);
    band.position.y = g.ArchHeight - g.PostRadius * 2.4;
    this.group.add(band);
    this.ringMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(ringRadius * 0.78, ringRadius, 40), this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.group.add(ring);
    const light = new THREE.PointLight(c, 6, ringRadius * 6, 2);
    light.position.y = g.ArchHeight * 0.6;
    this.group.add(light);
  }

  /** Stands the gate at (x, y, z), its opening facing `heading` (radians, direction cos / sin in x / z). */
  place(x: number, y: number, z: number, heading: number): void {
    this.group.position.set(x, y, z);
    this.group.rotation.y = -heading + Math.PI / 2;
  }

  update(dt: number): void {
    this.phase += dt * this.g.PulsePerSecond;
    const k = 0.5 + 0.5 * Math.sin(this.phase);
    this.ringMat.opacity = 0.35 + 0.45 * k;
    this.glowMat.emissiveIntensity = 0.8 + 0.9 * k;
  }
}
