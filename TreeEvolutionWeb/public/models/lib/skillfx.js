// Skill effects for the monsters, in the game's world: runs one skill's timeline from monsters/skills.json around a
// caster and its target and friend: projectiles, beams, ground marks, props, summons, statuses, reactions, lights,
// shakes and sky tints. Looks only: no damage. Every event is also passed to the caller's onEvent, which is where
// game rules (damage, slows, heals) belong. Distances are in units of the caster's Size. Ported from the monster
// viewer (practice stage) so the effects match what Blaze saw there.
import * as THREE from './three.js';
import { SkeletonUtils } from './three.js';
import { CONFIG } from './config.js';
import { createParticles } from './particles.js';

const ss = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const UP = new THREE.Vector3(0, 1, 0);
const yawOf = (fwd) => Math.atan2(-fwd.z, fwd.x);

const DECAL_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DECAL_FRAG = `uniform sampler2D uMap; uniform vec3 uColor; uniform float uAlpha; uniform vec2 uCell; varying vec2 vUv;
void main(){ vec2 uv = (uCell + vUv) / 4.0; uv.y = 1.0 - ((uCell.y + (1.0 - vUv.y)) / 4.0); vec4 t = texture2D(uMap, uv); float a = t.a * uAlpha; if (a < 0.01) discard; gl_FragColor = vec4(uColor * t.rgb, a); }`;

// data: skills.json. propsGltf: loaded props.glb. decalTex: ground-mark atlas. root: a group at the world origin that
// holds every effect object. loadForm(formFile) -> Promise<{ obj, clips }> for summons.
export function createSkills({ data, propsGltf, decalTex, root, loadForm }) {
  const particles = createParticles(root, CONFIG.skillParticleCap);
  const surf = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const casts = new Set(), props = new Set();
  const shakeSum = new THREE.Vector3();

  // ---------- props (props.glb: mud balls, crystals, cocoons, jaws, the practice dummy and sapling...) ----------
  function makeProp(name, { color } = {}) {
    const info = data.props[name], src = propsGltf.scenes.find((s) => s.name === name);
    if (!info || !src) throw new Error(`No prop named "${name}"`);
    const obj = SkeletonUtils.clone(src);
    const tint = new THREE.Color(color ?? '#ffffff');
    const glowMat = info.glass
      ? new THREE.MeshBasicMaterial({ color: tint.clone().multiplyScalar(0.35), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide, toneMapped: false })
      : new THREE.MeshBasicMaterial({ vertexColors: true, color: (info.tint ? tint.clone() : new THREE.Color(1, 1, 1)).multiplyScalar(CONFIG.emissiveStrength), toneMapped: false });
    const surfMat = info.tint && color ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, color: tint }) : surf;
    obj.traverse((o) => { if (o.isMesh) { o.material = /^emissive/.test(o.name) || /^emissive/.test(o.parent?.name ?? '') ? glowMat : surfMat; o.frustumCulled = false; } });
    const mixer = new THREE.AnimationMixer(obj);
    const clips = Object.fromEntries(propsGltf.animations.filter((a) => a.name.startsWith(name + '|')).map((a) => [a.name.split('|')[1], a]));
    let current = null;
    function play(clip, once = false) {
      const c = clips[clip]; if (!c) return;
      const a = mixer.clipAction(c); a.reset(); a.setLoop(once || clip !== 'loop' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true;
      if (current && current !== a) a.crossFadeFrom(current, 0.08, false);
      a.play(); current = a;
      if (clip === 'in' || once) { const back = () => { mixer.removeEventListener('finished', back); if (clips.loop) play('loop'); }; mixer.addEventListener('finished', back); }
    }
    const p = { name, obj, clips: Object.keys(clips), play, update: (dt) => mixer.update(dt),
      dispose: () => { obj.removeFromParent(); props.delete(p); if (glowMat !== surf) glowMat.dispose(); if (surfMat !== surf) surfMat.dispose(); } };
    return p;
  }
  // A prop that the library keeps animating until dispose() (for game code; skills manage their own props).
  function spawnProp(name, opts = {}) { const p = makeProp(name, opts); props.add(p); p.play(p.clips.includes('loop') ? 'loop' : p.clips[0]); return p; }

  // See-through mist look for hidden creatures and mist copies; returns a function that puts the old look back.
  function ghost(obj, color = '#c9d6e6', opacity = 0.35) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }), old = [];
    obj.traverse((o) => { if (o.isMesh) { old.push([o, o.material]); o.material = mat; } });
    return () => { for (const [o, m] of old) o.material = m; mat.dispose(); };
  }

  // ---------- actors: the caster, its target and its friend ----------
  // spec: a library monster, any Object3D, a Vector3 or [x, y, z], or nothing (a point placed from the caster).
  function actorOf(spec, size, fallback) {
    if (spec?.isTEModel) {
      return { inst: spec, anchor(part) {
        const a = spec.anchors();
        if (part === 'above') return a.head.clone().add(new THREE.Vector3(0, Math.max(a.half.y * 2 * 0.45, 0.35 * a.size), 0));
        if (part === 'tail') return a.body.clone().addScaledVector(a.fwd, -a.half.x);
        return (a[part] ?? a.body).clone();
      } };
    }
    if (spec?.isObject3D) {
      const box = new THREE.Box3();
      return { obj: spec, anchor(part) {
        box.setFromObject(spec); const g = spec.getWorldPosition(new THREE.Vector3());
        if (box.isEmpty()) return point(g, part);
        const h = box.max.y - box.min.y, base = new THREE.Vector3(g.x, box.min.y, g.z);
        const k = { ground: 0, body: 0.55, front: 0.6, head: 0.85, above: 1.15 }[part] ?? 0.55;
        return base.add(new THREE.Vector3(0, h * k, 0));
      } };
    }
    const g = spec ? (Array.isArray(spec) ? new THREE.Vector3(...spec) : spec.clone()) : fallback();
    return { anchor: (part) => point(g, part) };
    function point(p, part) { return p.clone().add(new THREE.Vector3(0, (CONFIG.pointTarget[part] ?? (part === 'ground' ? 0 : CONFIG.pointTarget.body)) * size, 0)); }
  }

  // caster: a library monster. s: a skill from skills.json. opts: { target, friend, scale, onEvent(event, cast) }.
  function cast(caster, s, opts = {}) {
    const size = caster.anchors().size, scale = (s.top ? data.topScale : 1) * (opts.scale ?? 1);
    const a0 = caster.anchors();
    const flatFwd = a0.fwd.clone().setY(0).normalize(), side0 = new THREE.Vector3().crossVectors(flatFwd, UP).normalize();
    const actors = {
      self: actorOf(caster, size),
      target: actorOf(opts.target, size, () => a0.ground.clone().addScaledVector(flatFwd, CONFIG.defaultTarget * size)),
      friend: actorOf(opts.friend, size, () => a0.ground.clone().addScaledVector(flatFwd, CONFIG.defaultFriend[0] * size).addScaledVector(side0, CONFIG.defaultFriend[2] * size)),
    };
    const objOf = (who) => actors[who]?.inst?.object ?? null;
    const homes = new Map();
    for (const who of ['self', 'target', 'friend']) { const o = objOf(who); if (o) homes.set(who, o.position.clone()); }
    let t = 0, queue = [...s.events].sort((x, y) => x.t - y.t), active = [], over = false, resolve;
    const shakeOff = new THREE.Vector3(), statuses = [];
    const done = new Promise((r) => { resolve = r; });

    function anchor(name) {
      if (name === 'mid') return anchor('self.ground').add(anchor('target.ground')).multiplyScalar(0.5);
      const [who, part] = name.split('.');
      return (actors[who] ?? actors.target).anchor(part ?? 'body');
    }
    // Frame for an event: +X from the caster toward the target, flat.
    function frame(at, o = {}) {
      const fwd = anchor('target.ground').sub(anchor('self.ground')).setY(0);
      if (fwd.lengthSq() < 1e-8) fwd.copy(caster.anchors().fwd).setY(0); fwd.normalize();
      return { origin: anchor(at), fwd, size, scale, floor: anchor('self.ground').y, ...o };
    }
    const local = (obj, world) => (obj.parent ? obj.parent.worldToLocal(world.clone()) : world.clone());

    const H = {
      burst(e) { particles.burst(e.fx, frame(e.at)); },
      stream(e) {
        const fr0 = frame(e.at), st = particles.stream(e.fx, fr0);
        active.push({ until: t + e.dur, tick: (dt) => st.tick(dt, e.follow ? frame(e.at) : fr0) });
      },
      decal(e) {
        const cell = data.decals.indexOf(e.tex);
        const mat = new THREE.ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
          blending: e.blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2,
          uniforms: { uMap: { value: decalTex }, uColor: { value: new THREE.Color(e.color).multiplyScalar(e.blend === 'add' ? 0.75 : 1) }, uAlpha: { value: 0 }, uCell: { value: new THREE.Vector2(cell % 4, Math.floor(cell / 4)) } } });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); m.renderOrder = 1;
        const fr = frame(e.at), piv = new THREE.Group(); piv.position.copy(fr.origin); piv.add(m); root.add(piv);
        if (e.upright) { m.rotation.set(0, Math.PI / 2, 0); piv.rotation.y = yawOf(fr.fwd); }
        else { m.rotation.x = -Math.PI / 2; piv.position.y += 0.004 * size + Math.random() * 0.002 * size; piv.rotation.y = yawOf(fr.fwd); }
        const r0 = e.radius * size * scale, r1 = (e.grow ?? e.radius) * size * scale;
        if (e.stretch) { const d = anchor('target.ground').distanceTo(anchor('self.ground')); piv.scale.set(d / 2, 1, r0 * 0.5); }
        const dur = e.dur, fadeIn = e.fadeIn ?? 0.06, alpha = e.alpha ?? (e.blend === 'add' ? 0.6 : 1), spin = e.spin ?? 0, t0 = t;
        active.push({ until: t + dur, tick: () => {
          const k = t - t0, grow = e.grow ? ss(clamp01(k / (dur * 0.7))) : 1, r = e.grow ? r0 + (r1 - r0) * grow : r0;
          if (!e.stretch) piv.scale.setScalar(Math.max(0.001, r));
          mat.uniforms.uAlpha.value = alpha * Math.min(1, k / Math.max(0.001, fadeIn)) * (e.grow ? 1 - ss(clamp01((k - dur * 0.3) / (dur * 0.7))) : Math.min(1, (dur - k) / 0.4));
          if (spin && !e.upright) m.rotation.z = spin * k;
        }, end: () => { root.remove(piv); mat.dispose(); m.geometry.dispose(); } });
      },
      prop(e) {
        const p = makeProp(e.prop, { color: e.color }), fr = frame(e.at), pos = fr.origin.clone();
        if (e.offset) pos.addScaledVector(fr.fwd, e.offset[0] * size).add(new THREE.Vector3(0, e.offset[1] * size, 0)).addScaledVector(new THREE.Vector3().crossVectors(fr.fwd, UP).normalize(), e.offset[2] * size);
        p.obj.position.copy(pos); p.obj.rotation.y = yawOf(fr.fwd);
        const sc = e.scale * size; p.obj.scale.setScalar(sc); root.add(p.obj);
        p.play(data.props[e.prop].clips.in ? 'in' : 'loop');
        const t0 = t;
        active.push({ until: t + e.dur + 0.3, tick: (dt) => { p.update(dt); const left = e.dur - (t - t0); if (left < 0) p.obj.scale.setScalar(Math.max(0.0001, sc * (1 + left / 0.3))); }, end: () => p.dispose() });
      },
      proj(e) {
        const p = makeProp(e.prop, { color: e.color }), start = anchor(e.from), fr = frame(e.from);
        const side = new THREE.Vector3().crossVectors(fr.fwd, UP).normalize();
        const off = new THREE.Vector3().addScaledVector(side, (e.offset?.[2] ?? 0) * size);
        p.obj.scale.setScalar(e.scale * size * scale); root.add(p.obj); p.play('loop');
        const trail = e.trail ? particles.stream(e.trail, fr) : null;
        let k = 0; const dist0 = Math.max(0.2 * size, start.distanceTo(anchor(e.to))), speed = e.speed * size, prev = start.clone();
        active.push({ until: Infinity, tick: (dt) => {
          k = Math.min(1, k + (dt * speed) / dist0);
          const end = anchor(e.to).add(off.clone().multiplyScalar(1 - k));
          const pos = start.clone().lerp(end, k); pos.y += e.arc * dist0 * 4 * k * (1 - k);
          p.obj.position.copy(pos);
          const v = pos.clone().sub(prev); if (v.lengthSq() > 1e-10) p.obj.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), v.normalize());
          prev.copy(pos); p.update(dt);
          if (trail) trail.tick(dt, { ...fr, origin: pos });
          if (k >= 1) { for (const h of e.hit) queue.push({ ...h, t: t + h.t }); queue.sort((x, y) => x.t - y.t); return false; }
          return true;
        }, end: () => p.dispose() });
      },
      beam(e) {
        const style = e.style ?? 'beam', solid = style === 'tongue' || style === 'vine' || style === 'silk';
        const col = new THREE.Color(e.color ?? '#ffffff');
        const mat = solid ? new THREE.MeshLambertMaterial({ color: col, flatShading: true })
          : new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.2), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const geo = new THREE.CylinderGeometry(1, 1, 1, solid ? 6 : 8, 1, !solid); geo.translate(0, 0.5, 0);
        const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; root.add(m);
        const tipGeo = solid ? new THREE.IcosahedronGeometry(1, 0) : null, tip = solid ? new THREE.Mesh(tipGeo, mat) : null; if (tip) root.add(tip);
        const core = !solid ? new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })) : null;
        if (core) root.add(core);
        const sparks = !solid ? particles.stream({ sprite: style === 'lightning' ? 'bolt' : 'dot', colors: [e.color ?? '#ffffff', '#ffffff'], blend: 'add', rate: 30, life: [0.2, 0.4], speed: [0.05, 0.2], dir: [0, 1, 0], spread: 1, drag: 2, size: [style === 'lightning' ? 0.25 : 0.06, 0], shape: 'point' }, frame(e.from)) : null;
        const t0 = t, w = e.width * size * scale, ext = e.extend ?? 0.12, ret = e.retract ?? 0.2;
        active.push({ until: t + e.dur, tick: (dt) => {
          const k = t - t0, a = anchor(e.reverse ? e.to : e.from), b = anchor(e.reverse ? e.from : e.to);
          const reach = Math.min(clamp01(k / ext), clamp01((e.dur - k) / ret));
          const dir = b.clone().sub(a), len = dir.length() * reach; dir.normalize();
          const wob = style === 'wave' ? 0.6 + 0.4 * Math.sin(k * 25) : style === 'lightning' ? 0.4 + Math.random() : 1 + 0.15 * Math.sin(k * 30);
          for (const mm of [m, core]) { if (!mm) continue; mm.position.copy(a); mm.quaternion.setFromUnitVectors(UP, dir); const ww = mm === core ? w * 0.35 : w; mm.scale.set(ww * wob, Math.max(1e-4, len), ww * wob); }
          if (tip) { tip.position.copy(a).addScaledVector(dir, len); tip.scale.setScalar(w * 1.6); }
          if (sparks) { const p = a.clone().addScaledVector(dir, len * Math.random()); sparks.tick(dt, { ...frame(e.from), origin: p }); }
        }, end: () => { root.remove(m); if (tip) { root.remove(tip); tipGeo.dispose(); } if (core) { root.remove(core); core.material.dispose(); } mat.dispose(); geo.dispose(); } });
      },
      status(e) {
        const st = data.status[e.kind]; if (!st) return;
        const who = e.who, until = t + e.dur, parts = [], inst = actors[who]?.inst;
        const where = () => frame(`${who}.${st.at === 'above' ? 'above' : st.at ?? 'body'}`);
        if (st.fx) { const sp = particles.stream(st.fx, where()); parts.push({ tick: (dt) => sp.tick(dt, where()) }); }
        if (st.decal) H.decal({ t, type: 'decal', at: `${who}.ground`, tex: st.decal.tex, color: st.decal.color, radius: st.decal.radius, dur: e.dur, spin: st.decal.spin ?? 0, fadeIn: 0.2, blend: st.decal.blend });
        if (st.prop) H.prop({ t, at: `${who}.ground`, prop: st.prop.name, scale: st.prop.scale * (who === 'self' ? Math.max(1, caster.anchors().half.x * 2 / size) : 1), dur: e.dur, color: st.prop.color });
        if (st.shell) H.shell({ who, color: st.shell, dur: e.dur, pulse: 3, faint: true });
        const unGhost = st.fade && inst ? ghost(inst.model, '#c9d6e6', st.fade) : null;
        const rec = { who, kind: e.kind, label: st.label, until }; statuses.push(rec);
        active.push({ until, tick: (dt) => {
          for (const p of parts) p.tick(dt);
          if (st.shake && inst) inst.model.position.x = (Math.random() - 0.5) * st.shake * size;
          if (st.tilt && inst && who !== 'self') inst.object.rotation.z = st.tilt * ss(clamp01((t - (until - e.dur)) / 0.3));
        }, end: () => { unGhost?.(); if (st.shake && inst) inst.model.position.x = 0; if (st.tilt && inst && who !== 'self') inst.object.rotation.z = 0; statuses.splice(statuses.indexOf(rec), 1); } });
      },
      react(e) {
        if (e.who === 'self') return;
        const inst = actors[e.who]?.inst;
        if (e.kind !== 'swallow' && e.kind !== 'sink') H.shell({ who: e.who, color: '#ffffff', dur: 0.18, pulse: 0, flash: true });
        if (!inst || inst === caster) return; // only library monsters are moved; game creatures react through onEvent
        if (e.kind !== 'swallow' && e.kind !== 'sink' && inst.clips.hit) inst.play('hit');
        const o = inst.object, start = o.position.clone(), s0 = o.scale.clone(), amount = e.amount ?? 1, R = CONFIG.reactions, t0 = t;
        const away = local(o, o.getWorldPosition(new THREE.Vector3()).add(anchor('target.ground').sub(anchor('self.ground')).setY(0).normalize())).sub(start).normalize();
        const mouth = local(o, anchor('self.head')).setY(start.y), h = inst.anchors().half.y * 2;
        const dur = { knock: R.knockTime, lift: R.liftTime, sink: R.sinkTime, swallow: 0.6 + amount }[e.kind] ?? 0.6;
        active.push({ until: t + dur, tick: () => {
          const k = t - t0;
          if (e.kind === 'knock') o.position.copy(start).addScaledVector(away, R.knock * size * amount * Math.sin(Math.PI * clamp01(k / R.knockTime)));
          else if (e.kind === 'lift') { o.position.copy(start); o.position.y += h * R.lift * amount * Math.sin(Math.PI * clamp01(k / R.liftTime)); }
          else if (e.kind === 'sink') { const d = k < 0.5 ? ss(k / 0.5) : k < R.sinkTime - 0.5 ? 1 : 1 - ss(clamp01((k - R.sinkTime + 0.5) / 0.5)); o.position.copy(start); o.position.y -= h * amount * d; }
          else if (e.kind === 'swallow') {
            if (k < 0.3) { const q = ss(k / 0.3); o.position.lerpVectors(start, mouth, q); o.scale.copy(s0).multiplyScalar(Math.max(0.001, 1 - q)); }
            else if (k < 0.3 + amount) o.visible = false;
            else { o.visible = true; o.position.copy(start); o.scale.copy(s0).multiplyScalar(Math.max(0.001, ss(clamp01((k - 0.3 - amount) / 0.3)))); }
          }
        }, end: () => { o.position.copy(start); o.scale.copy(s0); o.visible = true; } });
      },
      shell(e) {
        const inst = actors[e.who]?.inst; if (!inst) return;
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(e.color).multiplyScalar(e.flash ? 1 : 0.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        const shells = [];
        inst.model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.shell) { const m = new THREE.SkinnedMesh(o.geometry, mat); m.userData.shell = true; m.bind(o.skeleton, o.bindMatrix); m.bindMode = o.bindMode; m.scale.setScalar(1.04); m.frustumCulled = false; m.renderOrder = 3; o.parent.add(m); shells.push(m); } });
        const t0 = t, peak = e.faint ? 0.12 : e.flash ? 0.4 : 0.2;
        active.push({ until: t + e.dur, tick: () => { const k = t - t0, env = Math.min(1, k / 0.12) * Math.min(1, (e.dur - k) / 0.25); mat.opacity = peak * env * (e.pulse ? 0.65 + 0.35 * Math.sin(k * Math.PI * 2 * e.pulse) : 1); },
          end: () => { for (const m of shells) m.removeFromParent(); mat.dispose(); } });
      },
      light(e) {
        const L = new THREE.PointLight(e.color, 0, e.radius * size * 2, 1.5); L.position.copy(anchor(e.at)); root.add(L);
        const t0 = t; active.push({ until: t + e.dur, tick: () => { const k = (t - t0) / e.dur; L.intensity = e.intensity * 1.5 * Math.sin(Math.PI * clamp01(k)) * size * size; L.position.copy(anchor(e.at)); }, end: () => { root.remove(L); L.dispose(); } });
      },
      shake(e) { const t0 = t; active.push({ until: t + e.dur, tick: () => { const a = e.amount * size * CONFIG.skillShake * (1 - (t - t0) / e.dur); shakeOff.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a); }, end: () => shakeOff.set(0, 0, 0) }); },
      sky(e) { // tints a see-through dome around the caster instead of changing the game's own sky
        const geo = new THREE.SphereGeometry(CONFIG.skyTint.radius * size, 24, 12);
        const mat = new THREE.MeshBasicMaterial({ color: e.color, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
        const dome = new THREE.Mesh(geo, mat); dome.position.copy(anchor('self.ground')); dome.frustumCulled = false; root.add(dome);
        const t0 = t, fade = e.fade ?? 0.5;
        active.push({ until: t + e.dur, tick: () => { const k = t - t0; mat.opacity = CONFIG.skyTint.opacity * Math.min(1, k / fade) * Math.min(1, (e.dur - k) / fade); }, end: () => { root.remove(dome); geo.dispose(); mat.dispose(); } });
      },
      move(e) {
        const obj = objOf(e.who); if (!obj) return; // only the caster and library monsters are moved
        const from = obj.position.clone(), here = obj.getWorldPosition(new THREE.Vector3());
        const toward = (goal, stop) => { const d = goal.clone().sub(here).setY(0), L = d.length(); return local(obj, here.clone().addScaledVector(d.normalize(), Math.max(0, L - stop * size))); };
        let to;
        if (e.to === 'home') to = homes.get(e.who).clone();
        else if (e.to === 'target') to = toward(anchor('target.ground'), e.stop ?? 0);
        else if (e.to === 'self') to = toward(anchor('self.ground'), e.stop ?? 0);
        else to = local(obj, anchor('friend.ground'));
        to.y = from.y;
        const t0 = t, trail = e.trail ? particles.stream(e.trail, frame('self.ground')) : null;
        const go = (k) => { obj.position.lerpVectors(from, to, ss(k)); obj.position.y = from.y + (e.arc ?? 0) * size * Math.sin(Math.PI * k); };
        if (!(e.dur > 0)) { go(1); return; }
        active.push({ until: t + e.dur, tick: (dt) => { go(clamp01((t - t0) / e.dur)); if (trail) trail.tick(dt, frame(`${e.who}.ground`)); }, end: () => go(1) });
      },
      async summon(e) {
        const got = await loadForm(e.form); if (over) return;
        const fr = frame(e.around === 'target' ? 'target.ground' : 'self.ground'), side = new THREE.Vector3().crossVectors(fr.fwd, UP).normalize();
        for (let i = 0; i < e.count; i++) {
          const obj = SkeletonUtils.clone(got.obj), a = e.count > 1 ? (i / (e.count - 1) - 0.5) * Math.PI * 1.1 : 0;
          const pos = fr.origin.clone().addScaledVector(fr.fwd, Math.cos(a) * e.radius * size * 0.9).addScaledVector(side, Math.sin(a) * e.radius * size * 1.2);
          obj.position.copy(pos); obj.rotation.y = yawOf(fr.fwd); const sc = e.scale; obj.scale.setScalar(0.001); root.add(obj);
          const unGhost = e.ghost ? ghost(obj, e.color ?? '#c9d6e6', 0.45) : null;
          const mixer = new THREE.AnimationMixer(obj), clip = got.clips.find((c) => c.name === e.clip) ?? got.clips.find((c) => c.name === 'idle');
          if (clip) { const act = mixer.clipAction(clip); act.setLoop(THREE.LoopRepeat, Infinity); act.time = i * 0.21; act.play(); }
          particles.burst(e.spawnFx ?? { sprite: 'smoke', colors: [e.color ?? '#c8c4b8', '#ffffff'], count: 6, blend: 'normal', life: [0.5, 0.9], speed: [0.2, 0.5], dir: [0, 1, 0], spread: 1, drag: 1, size: [0.15, 0.35], alpha: 0.6, shape: 'ring', radius: 0.15 }, { ...fr, origin: pos });
          const t0 = t, start = obj.position.clone();
          active.push({ until: t + e.dur, tick: (dt) => {
            const k = t - t0, f = Math.min(1, k / 0.3) * Math.min(1, (e.dur - k) / 0.3);
            obj.scale.setScalar(Math.max(0.001, sc * f)); mixer.update(dt);
            if (e.rush) obj.position.lerpVectors(start, anchor('target.ground').addScaledVector(fr.fwd, -0.6 * size).addScaledVector(side, (i - (e.count - 1) / 2) * 0.35 * size), ss(clamp01((k - 0.3) / 0.8)));
          }, end: () => { root.remove(obj); unGhost?.(); mixer.stopAllAction(); } });
        }
      },
    };

    const c = {
      skill: s, caster, statuses,
      get time() { return t; },
      done,
      stop() { if (over) return; over = true; for (const a of active) a.end?.(); active = []; queue = []; shakeOff.set(0, 0, 0); casts.delete(c); resolve(false); },
      shake: () => shakeOff,
      update(dt) {
        t += dt;
        while (queue.length && queue[0].t <= t) {
          const e = queue.shift();
          try { opts.onEvent?.(e, c); } catch (err) { console.error(err); }
          H[e.type]?.(e);
        }
        for (let i = active.length - 1; i >= 0; i--) { const a = active[i]; const keep = a.tick(dt); if (keep === false || t >= a.until) { a.end?.(); active.splice(i, 1); } }
        if (t > s.dur && !queue.length && !active.length) { over = true; casts.delete(c); resolve(true); }
      },
    };
    casts.add(c);
    return c;
  }

  return {
    makeProp, spawnProp, cast, particles,
    count: () => particles.count(),
    shake() { shakeSum.set(0, 0, 0); for (const c of casts) shakeSum.add(c.shake()); return shakeSum; },
    stopAll() { for (const c of [...casts]) c.stop(); particles.clear(); },
    update(dt, cam, renderer) {
      for (const c of [...casts]) c.update(dt);
      for (const p of props) p.update(dt);
      particles.update(dt, cam, renderer);
    },
  };
}
