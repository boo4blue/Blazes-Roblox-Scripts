// The glow of an essence pond (Step 5b): a soft gold sheen on the water and light motes rising off
// it, both brighter the more essence the pond holds. Hidden while a pond has none. Real time.
import * as THREE from 'three';
import { PondGlowLook as L } from '../config/webTuning';

export interface GlowPond {
  x: number;
  z: number;
  radius: number;
  /** Water surface height (m). */
  y: number;
}

interface PondVisual {
  disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  motes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  seeds: Float32Array; // per mote: angle, radius fraction, phase
  base: GlowPond;
}

export class PondGlow {
  readonly group = new THREE.Group();
  private visuals: PondVisual[] = [];

  constructor(ponds: GlowPond[]) {
    this.group.name = 'pond-glow';
    const color = new THREE.Color(L.color);
    for (const p of ponds) {
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(p.radius * 0.97, 48),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p.x, p.y + L.discLift, p.z);
      disc.renderOrder = 2;
      disc.visible = false;
      const seeds = new Float32Array(L.motes * 3);
      const pos = new Float32Array(L.motes * 3);
      for (let i = 0; i < L.motes; i++) {
        seeds[i * 3] = Math.random() * Math.PI * 2;
        seeds[i * 3 + 1] = Math.sqrt(Math.random()) * 0.9;
        seeds[i * 3 + 2] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const motes = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color, size: L.moteSize, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      motes.frustumCulled = false;
      motes.visible = false;
      this.group.add(disc, motes);
      this.visuals.push({ disc, motes, seeds, base: p });
    }
  }

  /** strengths[i] in 0..1 per pond (0 hides it). */
  update(strengths: number[], realTime: number): void {
    const pulse = 1 - L.pulseDepth + L.pulseDepth * Math.sin(realTime * Math.PI * 2 * L.pulseHz);
    this.visuals.forEach((v, i) => {
      const s = Math.max(0, Math.min(1, strengths[i] ?? 0));
      const on = s > 0;
      v.disc.visible = on;
      v.motes.visible = on;
      if (!on) return;
      v.disc.material.opacity = L.discOpacity * s * pulse;
      v.motes.material.opacity = Math.min(1, 0.35 + 0.65 * s);
      const pos = v.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
      const b = v.base;
      for (let k = 0; k < L.motes; k++) {
        const a = v.seeds[k * 3];
        const r = v.seeds[k * 3 + 1] * b.radius;
        const rise = ((realTime * L.moteSpeed) / L.moteRise + v.seeds[k * 3 + 2]) % 1;
        pos.setXYZ(k, b.x + Math.cos(a + rise) * r, b.y + rise * L.moteRise, b.z + Math.sin(a + rise) * r);
      }
      pos.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const v of this.visuals) {
      v.disc.geometry.dispose();
      v.disc.material.dispose();
      v.motes.geometry.dispose();
      v.motes.material.dispose();
    }
  }
}
