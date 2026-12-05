// Particle effects: the spirit's light motes and halo, and the fused form's flames and embers.
import * as THREE from 'three';
import { T } from './tuning.js';
import { radialTex } from './geo.js';

const glow = radialTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.7)'], [1, 'rgba(255,255,255,0)']]);

function points(n, color, size) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  const m = new THREE.PointsMaterial({ color, size, map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}

/** Gold motes drifting up around the spirit, plus a soft halo behind her head. `anchor` is a group at her feet. */
export function spiritFx(anchor) {
  const motes = points(T.motes, 0xffe7a8, 0.035); anchor.add(motes);
  const seeds = Array.from({ length: T.motes }, () => ({ a: Math.random() * 6.28, r: 0.25 + Math.random() * 0.35, y: Math.random() * 1.8, s: 0.08 + Math.random() * 0.15 }));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff0c0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.set(0.75, 0.75, 1); halo.position.set(0, 1.44, -0.16); anchor.add(halo);
  const light = new THREE.PointLight(0xffe2a0, 0.6, 2.2, 2); light.position.set(0, 1.1, 0.4); anchor.add(light);
  return (dt, t) => {
    const a = motes.geometry.attributes.position;
    seeds.forEach((s, i) => { s.y += s.s * dt; if (s.y > 1.9) s.y = 0; s.a += dt * 0.3; a.setXYZ(i, Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r); });
    a.needsUpdate = true; halo.material.opacity = 0.3 + 0.08 * Math.sin(t * 1.3);
  };
}

/** Flames licking up from the ground and embers rising around the fused form. Returns { group, update }. */
export function fireFx() {
  const group = new THREE.Group();
  const flameTex = radialTex([[0, 'rgba(255,240,180,1)'], [0.3, 'rgba(255,140,40,0.8)'], [0.7, 'rgba(200,40,10,0.3)'], [1, 'rgba(120,10,0,0)']]);
  const flames = Array.from({ length: T.flames }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.userData = { a: (i / T.flames) * Math.PI * 2, ph: Math.random() * 6.28, r: 0.33 + Math.random() * 0.1 }; group.add(s); return s;
  });
  const embers = points(T.embers, 0xff8a3a, 0.03); group.add(embers);
  const seeds = Array.from({ length: T.embers }, () => ({ a: Math.random() * 6.28, r: 0.2 + Math.random() * 0.4, y: Math.random() * 1.8, s: 0.3 + Math.random() * 0.4 }));
  const light = new THREE.PointLight(0xff7a2a, 1.6, 2.5, 2); light.position.set(0, 0.6, 0.35); group.add(light);
  const update = (dt, t) => {
    for (const f of flames) {
      const u = f.userData, k = 0.5 + 0.5 * Math.sin(t * 5 + u.ph);
      f.position.set(Math.cos(u.a + t * 0.4) * u.r, 0.12 + 0.1 * k, Math.sin(u.a + t * 0.4) * u.r);
      f.scale.set(0.16 + 0.05 * k, 0.32 + 0.18 * k, 1); f.material.opacity = 0.55 + 0.35 * k;
    }
    const a = embers.geometry.attributes.position;
    seeds.forEach((s, i) => { s.y += s.s * dt; if (s.y > 1.9) { s.y = 0; s.a = Math.random() * 6.28; } a.setXYZ(i, Math.cos(s.a + s.y) * s.r, s.y, Math.sin(s.a + s.y) * s.r); });
    a.needsUpdate = true; light.intensity = 1.3 + 0.4 * Math.sin(t * 9);
  };
  return { group, update };
}
