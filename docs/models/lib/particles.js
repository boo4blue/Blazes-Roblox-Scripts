// World-space particles for skills: one capped pool, drawn as two point clouds (glowing and plain) with the same
// sprite sheet and shader as the monsters' own particles. Emitters come from skills.json (src/skills/fx.js):
// sizes, speeds and distances in units of the caster's Size; dir is in the event's frame (+X toward the target).
import * as THREE from './three.js';
import { SPRITES, VERT, FRAG, getAtlas } from './fx.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (l) => l[Math.floor(Math.random() * l.length)];

export function createParticles(scene, cap) {
  const live = [], pools = {};
  for (const blend of ['add', 'normal']) {
    const geo = new THREE.BufferGeometry();
    const arr = { pos: new Float32Array(cap * 3), col: new Float32Array(cap * 4), sz: new Float32Array(cap), rot: new Float32Array(cap), tile: new Float32Array(cap) };
    geo.setAttribute('position', new THREE.BufferAttribute(arr.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(arr.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(arr.sz, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRot', new THREE.BufferAttribute(arr.rot, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aTile', new THREE.BufferAttribute(arr.tile, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uMap: { value: getAtlas() }, uScale: { value: 400 }, uGlow: { value: blend === 'add' ? 1.8 : 1 } } });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = blend === 'add' ? 5 : 4;
    scene.add(pts);
    pools[blend] = { geo, mat, ...arr };
  }
  const color = new THREE.Color();

  // frame: { origin: Vector3, fwd: Vector3 (flat), size, scale } ; e: emitter
  function origin(e, fr, out) {
    const s = fr.size, r = (e.radius ?? 0.1) * s * (fr.scale ?? 1);
    let ang = 0;
    switch (e.shape) {
      case 'ring': ang = Math.random() * Math.PI * 2; out.set(Math.cos(ang) * r, 0, Math.sin(ang) * r); break;
      case 'disc': { ang = Math.random() * Math.PI * 2; const d = Math.sqrt(Math.random()) * r; out.set(Math.cos(ang) * d, 0, Math.sin(ang) * d); break; }
      case 'sphere': { let x, y, z; do { x = rnd(-1, 1); y = rnd(-1, 1); z = rnd(-1, 1); } while (x * x + y * y + z * z > 1); out.set(x * r, y * r, z * r); break; }
      default: out.set(0, 0, 0);
    }
    return ang;
  }
  function spawn(e, fr) {
    if (live.length >= cap) return;
    const s = fr.size, k = fr.scale ?? 1, o = new THREE.Vector3(), ang = origin(e, fr, o);
    const side = new THREE.Vector3().crossVectors(fr.fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const toWorld = (v) => new THREE.Vector3().addScaledVector(fr.fwd, v.x).addScaledVector(new THREE.Vector3(0, 1, 0), v.y).addScaledVector(side, v.z);
    if (e.offset) o.add(toWorld(new THREE.Vector3(...e.offset)).multiplyScalar(s));
    const pos = fr.origin.clone().add(o);
    const d = e.radial && e.shape === 'ring' ? new THREE.Vector3(Math.cos(ang), (e.dir?.[1] ?? 0), Math.sin(ang)) : toWorld(new THREE.Vector3(...(e.dir ?? [0, 1, 0])));
    d.normalize();
    const r = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(e.spread ?? 0.3);
    const vel = d.add(r).normalize().multiplyScalar(rnd(...(e.speed ?? [0.1, 0.2])) * s);
    color.set(pick(e.colors));
    live.push({ blend: e.blend === 'add' ? 'add' : 'normal', p: pos, v: vel, age: 0, life: rnd(...(e.life ?? [0.5, 1])),
      s0: (e.size?.[0] ?? 0.05) * s * k, s1: (e.size?.[1] ?? 0.03) * s * k, c: [color.r, color.g, color.b], a: e.alpha ?? 1, rot: rnd(0, Math.PI * 2), spin: rnd(-1, 1) * (e.spin ?? 0),
      g: (e.gravity ?? 0) * s, drag: e.drag ?? 0, tile: Math.max(0, SPRITES.indexOf(e.sprite)), tw: !!e.twinkle, swirl: e.swirl ?? 0, pull: (e.pull ?? 0) * s, cx: fr.origin.x, cz: fr.origin.z, floor: fr.floor ?? -Infinity });
  }
  return {
    burst(e, fr) { const n = Math.round(e.count * (fr.mult ?? 1)); for (let i = 0; i < n; i++) spawn(e, fr); },
    // A running stream: call tick each frame while it lives.
    stream(e, frame) { let acc = 0; return { tick(dt, fr = frame) { acc += e.rate * dt * (fr.mult ?? 1); while (acc >= 1) { acc -= 1; spawn(e, fr); } } }; },
    count: () => live.length,
    clear() { live.length = 0; },
    update(dt, cam, renderer) {
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i]; q.age += dt;
        if (q.age >= q.life) { live.splice(i, 1); continue; }
        q.v.y += q.g * dt; q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        if (q.swirl) { const dx = q.p.x - q.cx, dz = q.p.z - q.cz, a = q.swirl * dt; q.p.x = q.cx + dx * Math.cos(a) - dz * Math.sin(a); q.p.z = q.cz + dx * Math.sin(a) + dz * Math.cos(a); }
        if (q.pull) { const dx = q.cx - q.p.x, dz = q.cz - q.p.z, d = Math.hypot(dx, dz) || 1; q.p.x += (dx / d) * q.pull * dt; q.p.z += (dz / d) * q.pull * dt; }
        q.p.addScaledVector(q.v, dt);
        if (q.p.y < q.floor && q.g < 0) { q.p.y = q.floor; q.v.set(0, 0, 0); }
        q.rot += q.spin * dt;
      }
      const h = renderer.getSize(new THREE.Vector2()).y * renderer.getPixelRatio();
      const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
      for (const [blend, P] of Object.entries(pools)) {
        let n = 0;
        for (const q of live) {
          if (q.blend !== blend) continue;
          const f = q.age / q.life, fade = Math.min(1, f / 0.1) * Math.min(1, (1 - f) / 0.3) * (q.tw ? 0.6 + 0.4 * Math.sin(q.age * 18 + q.rot * 5) : 1);
          P.pos.set([q.p.x, q.p.y, q.p.z], n * 3); P.col.set([...q.c, q.a * fade], n * 4);
          P.sz[n] = q.s0 + (q.s1 - q.s0) * f; P.rot[n] = q.rot; P.tile[n] = q.tile; n++;
        }
        P.geo.setDrawRange(0, n);
        for (const k of ['position', 'aColor', 'aSize', 'aRot', 'aTile']) P.geo.attributes[k].needsUpdate = true;
        P.mat.uniforms.uScale.value = scale;
      }
    },
  };
}
