// Tree Evolution model library. Loads any of the 1558 models in models/catalog.json into the running game, with the
// monsters' animations, particles and skill effects, and the plants' and world models' wind sway. The 1000 expansion
// models (set creature, item, building) are rebuilt from their recipes on first use (generated.js).
// Guide for people and AIs working on the game: models/README.md. Every tuning number: config.js.
//
//   const lib = await window.TEModels.load();            // or: import * as lib from './models/lib/te-models.js'; await lib.ready();
//   const toad = await lib.spawn('monster/toad__mire_toad', { position: [4, 0, 2] });
//   toad.play('attack');  await toad.playSkill('toad__tongue_lash', { target: someObject3D });
//   const rock = await lib.spawn('world/rocks__granite_boulder', { position: [8, 0, -3], rotationY: 1.2 });
//
// The library brings its own copy of three.js r170 (three.js in this folder), the same version the game is built with,
// so its objects can be added straight to the game's scene.
import * as THREE from './three.js';
import { GLTFLoader, SkeletonUtils } from './three.js';
import { CONFIG } from './config.js';
import { createFX } from './fx.js';
import { createSkills } from './skillfx.js';

export { THREE, CONFIG };
const BASE = new URL('../', import.meta.url); // the models/ folder
const urlOf = (path) => new URL(path, BASE).href;
const getJSON = (path) => fetch(urlOf(path)).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
const LOOPS = new Set(['idle', 'move']);

let catalog = null, byId = null, view = { scene: null, camera: null, renderer: null, root: null, game: null };
const loader = new GLTFLoader(), files = new Map(), packs = new Map(), instances = new Set();
let fxPresets = null, skillData = null, skills = null, extras = null;

// ---------- materials: the game's look (flat-shaded vertex colours, bright glow for bloom, see-through water) ----------
const wind = { time: { value: 0 }, amp: { value: CONFIG.wind.sway } };
const windy = (mat) => { mat.onBeforeCompile = (s) => {
  s.uniforms.uTime = wind.time; s.uniforms.uAmp = wind.amp;
  s.vertexShader = 'attribute float wind;\nuniform float uTime;\nuniform float uAmp;\n' + s.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nfloat ph = uTime * 6.2832 + position.x * 0.7 + position.z * 0.5;\ntransformed.x += wind * position.y * uAmp * sin(ph);\ntransformed.z += wind * position.y * uAmp * 0.5 * cos(ph * 1.3);');
}; mat.customProgramCacheKey = () => 'te-wind'; return mat; };
const glowColor = () => new THREE.Color(CONFIG.emissiveStrength, CONFIG.emissiveStrength, CONFIG.emissiveStrength);
const MATS = {
  monster: { surface: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), emissive: new THREE.MeshBasicMaterial({ vertexColors: true, color: glowColor(), toneMapped: false }) },
  scenery: {
    surface: windy(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })),
    foliage: windy(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })),
    emissive: windy(new THREE.MeshBasicMaterial({ vertexColors: true, color: glowColor(), toneMapped: false })),
    water: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: CONFIG.waterOpacity, side: THREE.DoubleSide, depthWrite: false }),
  },
};
/** The shared materials, by set ('monster' or 'scenery') and mesh part. Change these to restyle every model at once. */
export const materials = MATS;

// ---------- catalog ----------
/** Loads catalog.json. Call (and await) once before the other functions; safe to call again. */
export async function ready() {
  if (!catalog) {
    catalog = await getJSON('catalog.json');
    byId = new Map(catalog.assets.map((a) => [a.id, a]));
  }
  return api;
}
const need = () => { if (!catalog) throw new Error('Call and await TEModels ready() / load() first'); return catalog; };
/** The whole catalog (assets, groups, skills, props, counts). */
export const getCatalog = () => need();
/** One catalog entry by id, such as 'monster/hare__hare', 'plant/mire__bog_lily' or 'world/rocks__granite_boulder'. */
export const get = (id) => (need(), byId.get(id) ?? null);
/** Catalog entries that match every field given: set, group, kind, gameArea, sizeClass, glow, water, boss... and text (in name or desc). */
export function find(q = {}) {
  const text = q.text?.toLowerCase();
  return need().assets.filter((a) => Object.entries(q).every(([k, v]) => k === 'text' || a[k] === v) && (!text || `${a.name} ${a.desc ?? ''} ${a.groupName}`.toLowerCase().includes(text)));
}
/** A skill's full timeline from monsters/skills.json (loads it on first use). */
export async function getSkill(id) { await loadExtras(); return skillData.skills[id] ?? null; }

// ---------- hooking into the game ----------
/**
 * Puts the library into the running game: every spawn goes into game.scene, and the library animates its models just
 * before each frame the game draws (using the game's own clock, so pauses and slow motion apply). Called for you by
 * spawn() when window.__tree exists. For another three.js scene, pass { scene, camera, renderer } and call update(dt) yourself.
 */
export function attach(game = globalThis.__tree) {
  if (view.root) return api;
  const scene = game?.scene, camera = game?.camera, renderer = game?.gfx?.renderer ?? game?.renderer;
  if (!scene?.isScene) throw new Error('No game to attach to: start the game first (window.__tree), or pass { scene, camera, renderer }');
  view = { scene, camera, renderer, game: game.gfx ? game : null, root: new THREE.Group() };
  view.root.name = 'te-models'; scene.add(view.root);
  if (view.game) {
    const gfx = game.gfx, draw = gfx.render.bind(gfx);
    let lastFrame = null, lastNow = performance.now();
    gfx.render = (s, cam) => {
      if (game.lastFrame !== lastFrame) { // once per game frame, even if the game draws more than once
        lastFrame = game.lastFrame; const now = performance.now(), real = (now - lastNow) / 1000; lastNow = now;
        update(game.clock?.worldDt ?? real, cam);
      }
      const shake = skills?.shake();
      if (shake && shake.lengthSq() > 0) { cam.position.add(shake); draw(s, cam); cam.position.sub(shake); } else draw(s, cam);
    };
  }
  return api;
}
const ensureView = (opts) => { if (!view.root) attach(opts.scene ? { scene: opts.scene, camera: opts.camera, renderer: opts.renderer } : undefined); };

// ---------- loading ----------
function prepare(g, set) {
  if (set === 'prop') return g; // props get their materials when made (skillfx.js)
  const mats = set === 'monster' ? MATS.monster : MATS.scenery;
  for (const s of g.scenes) s.traverse((o) => {
    if (!o.isMesh) return;
    const part = o.name in mats ? o.name : o.parent?.name in mats ? o.parent.name : /^emissive/.test(o.name) ? 'emissive' : 'surface';
    o.material = mats[part]; o.userData.tePart = part;
    if (set !== 'monster' && !o.geometry.getAttribute('wind')) {
      const w = o.geometry.getAttribute('_wind');
      o.geometry.setAttribute('wind', w ?? new THREE.Float32BufferAttribute(new Float32Array(o.geometry.attributes.position.count), 1));
    }
  });
  return g;
}
// Models live in JSON packs (one per monster line, plant area or world theme) as base64 GLB, because the page host
// does not serve .glb files. A pack downloads once; each model in it is decoded only when first used.
const fromBase64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; };
function loadFile(pack, entry, set) {
  const key = `${pack}#${entry}`;
  if (!packs.has(pack)) packs.set(pack, getJSON(pack));
  if (!files.has(key)) files.set(key, packs.get(pack).then((p) => {
    const b64 = p.files[entry]; if (!b64) throw new Error(`${entry} is not in ${pack}`);
    return loader.parseAsync(fromBase64(b64), urlOf(pack));
  }).then((g) => prepare(g, set)));
  return files.get(key);
}
// Generated models (catalog entries with gen): built from their recipe on first use instead of read from a pack.
let genMod = null;
const gen = () => (genMod ??= import('./generated.js'));
function loadAsset(a) {
  if (!a.gen) return loadFile(a.file, a.entry, a.set);
  if (!files.has(a.id)) files.set(a.id, gen().then((m) => m.gltfOf(a)).then((g) => prepare(g, a.set)));
  return files.get(a.id);
}
/** A walk-in building's rooms, doors and colliders (model space, metres; colliders are [x, y, z, w, h, d, rotY] boxes). */
export async function buildingInfo(id) {
  const a = get(id); if (!a?.gen || a.set !== 'building') throw new Error(`"${id}" is not a building`);
  const { rooms, doors, colliders } = await (await gen()).make(a); return { rooms, doors, colliders };
}
/** The model's GLB bytes (ArrayBuffer), for other tools or engines. */
export async function glbBytes(id) { const a = get(id); if (!a) throw new Error(`No model "${id}"`); if (a.gen) return (await gen()).glbOf(a); const p = await (packs.get(a.file) ?? (packs.set(a.file, getJSON(a.file)), packs.get(a.file))); return fromBase64(p.files[a.entry]); }
async function loadExtras() {
  extras ??= (async () => {
    [fxPresets, skillData] = await Promise.all([getJSON('monsters/fx.json'), getJSON('monsters/skills.json')]);
    const [propsGltf, decalTex] = await Promise.all([loadFile(skillData.propsFile, skillData.propsEntry, 'prop'), new THREE.TextureLoader().loadAsync(urlOf(skillData.decalsFile))]);
    decalTex.colorSpace = THREE.SRGBColorSpace;
    skills = createSkills({ data: skillData, propsGltf, decalTex, root: view.root,
      loadForm: async (form) => { const a = get(`monster/${form}`); const g = await loadFile(a.file, a.entry, 'monster'); return { obj: g.scene, clips: g.animations }; } });
  })();
  return extras;
}
/** Downloads models ahead of time (ids or catalog entries) so later spawns are instant. */
export async function preload(list) {
  need(); const entries = list.map((x) => (typeof x === 'string' ? get(x) : x)).filter(Boolean);
  await Promise.all(entries.map((a) => loadAsset(a)));
  if (entries.some((a) => a.set === 'monster') && view.root) await loadExtras();
}

// ---------- instances ----------
/**
 * Adds one model to the game. Returns its instance (see README). opts:
 *  parent (Object3D, default the game scene), position ([x,y,z] or Vector3), rotationY (radians; models face +X),
 *  scale (number), clip (starting clip, default 'idle'), particles (monster particles, default CONFIG.monsterParticles),
 *  castShadow / receiveShadow (default CONFIG.shadows), scene / camera / renderer (only when not using the game).
 */
export async function spawn(id, opts = {}) {
  const a = typeof id === 'string' ? get(id) : id;
  if (!a) throw new Error(`No model "${id}" in models/catalog.json`);
  ensureView(opts);
  const g = await loadAsset(a);
  if (a.set === 'monster') await loadExtras();
  const model = a.set === 'monster' ? SkeletonUtils.clone(g.scene) : g.scene.clone(true);
  const object = new THREE.Group(); object.name = a.id; object.add(model); object.userData.teModel = a.id;
  const cast = opts.castShadow ?? CONFIG.shadows.cast, receive = opts.receiveShadow ?? CONFIG.shadows.receive;
  model.traverse((o) => { if (o.isMesh) { o.castShadow = cast && o.userData.tePart !== 'water'; o.receiveShadow = receive; if (o.isSkinnedMesh) o.frustumCulled = false; } });
  if (opts.position) Array.isArray(opts.position) ? object.position.set(...opts.position) : object.position.copy(opts.position);
  if (opts.rotationY) object.rotation.y = opts.rotationY;
  if (opts.scale) object.scale.setScalar(opts.scale);
  (opts.parent ?? view.scene).add(object);
  const inst = a.set === 'monster' ? makeMonster(a, g, object, model, opts) : { isTEModel: true, id: a.id, asset: a, object, model, update() {} };
  if (a.set === 'building') Object.assign(inst, g.scene.userData); // rooms, doors, colliders (model space)
  inst.dispose = () => remove(inst, inst._dispose);
  instances.add(inst);
  return inst;
}
/** Takes a spawned model out of the game and stops its clips, particles and skills. Same as instance.dispose(). */
export function remove(inst, extra) { if (!instances.delete(inst)) return; extra?.(); inst.object.removeFromParent(); }

function makeMonster(a, g, object, model, opts) {
  const mixer = new THREE.AnimationMixer(model);
  const clips = Object.fromEntries(g.animations.map((c) => [c.name.split('|').pop(), c]));
  const bones = Object.fromEntries(['root', 'body', 'head'].map((n) => [n, model.getObjectByName(n)]));
  const legs = [], wings = []; model.traverse((x) => { if (x.isBone && /^leg/.test(x.name)) legs.push(x); if (x.isBone && /^wing/.test(x.name)) wings.push(x); });
  const box = new THREE.Box3().setFromObject(model), sz = box.getSize(new THREE.Vector3());
  const h = sz.y, half = new THREE.Vector3(sz.x * 0.4, Math.min(sz.y, sz.x) * 0.35, sz.z * 0.275);
  const ws = new THREE.Vector3(), q = new THREE.Quaternion();
  let action = null, current = null, waiting = null, listener = null, fx = null;
  const inst = {
    isTEModel: true, id: a.id, asset: a, object, model, mixer, clips, bones,
    get clip() { return current; },
    get skills() { return a.skills; },
    /** Live world positions for effects and aiming: ground, body, head, front, feet[], wings[], fwd, facing, half, size. */
    anchors() {
      const s = object.getWorldScale(ws).x, size = a.size * s;
      const ground = object.getWorldPosition(new THREE.Vector3());
      const body = bones.body ? bones.body.getWorldPosition(new THREE.Vector3()) : ground.clone().add(new THREE.Vector3(0, (h / 2) * s, 0));
      const head = bones.head ? bones.head.getWorldPosition(new THREE.Vector3()) : body.clone();
      const facing = model.getWorldQuaternion(q.clone()), fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(facing);
      return { ground, body, head, facing, fwd, size, spread: 1, half: half.clone().multiplyScalar(s), front: head.clone().addScaledVector(fwd, 0.18 * size),
        feet: legs.map((l) => l.getWorldPosition(new THREE.Vector3())), wings: wings.map((l) => l.getWorldPosition(new THREE.Vector3())) };
    },
    /**
     * Plays a clip: idle, move (these loop), attack, hit, death, evolve, roar (bosses and queens) or skill_<name>.
     * One-shot clips go back to idle when done, except death, which holds its last pose. Resolves when it ends.
     */
    play(name, { loop = LOOPS.has(name), fade = CONFIG.fade, then = name === 'death' ? null : 'idle' } = {}) {
      const c = clips[name]; if (!c) return Promise.resolve(false);
      waiting?.(false); waiting = null; if (listener) { mixer.removeEventListener('finished', listener); listener = null; }
      const act = mixer.clipAction(c); act.reset(); act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); act.clampWhenFinished = !loop;
      if (action && action !== act) act.crossFadeFrom(action, fade, false);
      act.play(); action = act; current = name;
      if (!name.startsWith('skill_')) fx?.play(name, c.duration);
      if (loop) return Promise.resolve(true);
      return new Promise((resolve) => { waiting = (ok) => { waiting = null; resolve(ok); };
        listener = (ev) => { if (ev.action !== act) return; mixer.removeEventListener('finished', listener); listener = null;
          waiting?.(true); if (then) inst.play(then, { fade: name.startsWith('skill_') ? CONFIG.skillReturnFade : fade }); };
        mixer.addEventListener('finished', listener); });
    },
    /**
     * Casts one of this form's skills (ids in inst.skills): plays its body clip and its effects. opts: target and
     * friend (a library monster, any Object3D, a Vector3 or [x,y,z]; without one, a point in front / beside the caster),
     * scale (effect size), onEvent(event, cast) (called at each timeline event: hook game rules here).
     * Resolves true when the skill finishes, false if it was stopped.
     */
    async playSkill(skillId, opts2 = {}) {
      await loadExtras();
      const s = skillData.skills[skillId]; if (!s) throw new Error(`No skill "${skillId}"`);
      inst.stopSkill();
      inst.play(s.clip);
      inst.cast = skills.cast(inst, s, opts2);
      const ok = await inst.cast.done; inst.cast = null; return ok;
    },
    cast: null,
    stopSkill() { inst.cast?.stop(); inst.cast = null; },
    /** Turns this monster's own particles on or off. */
    setParticles(on) { fx?.set({ on }); },
    particleCount: () => fx?.count() ?? 0,
    update(dt) { mixer.update(dt); fx?.update(dt, view.camera, view.renderer); },
    _dispose() { inst.stopSkill(); waiting?.(false); fx?.dispose(); mixer.stopAllAction(); },
  };
  if (fxPresets[a.fx]) { fx = createFX(view.root, fxPresets[a.fx], a.size * (opts.scale ?? 1), () => inst.anchors()); fx.set({ on: opts.particles ?? CONFIG.monsterParticles }); }
  inst.play(opts.clip ?? 'idle');
  return inst;
}

/** A small animated part from props.glb (dummy, sapling, crystal, cocoon, roots...). Returns { obj, play(clip), dispose() }. */
export async function spawnProp(name, opts = {}) {
  ensureView(opts); await loadExtras();
  const p = skills.spawnProp(name, opts);
  if (opts.position) Array.isArray(opts.position) ? p.obj.position.set(...opts.position) : p.obj.position.copy(opts.position);
  if (opts.scale) p.obj.scale.setScalar(opts.scale);
  (opts.parent ?? view.scene).add(p.obj);
  return p;
}

/** Steps every spawned model by dt seconds. The game calls this for you after attach(); call it yourself otherwise. */
export function update(dt, camera = view.camera, renderer = view.renderer) {
  dt = Math.max(0, Math.min(CONFIG.maxDt, dt || 0));
  view.camera = camera ?? view.camera;
  wind.time.value += dt * CONFIG.wind.hz; wind.amp.value = CONFIG.wind.sway;
  for (const i of instances) i.update(dt);
  if (view.camera && view.renderer) skills?.update(dt, view.camera, view.renderer);
}
/** Every model spawned and not yet removed. */
export const spawned = () => [...instances];
/** How many particles are alive (monsters' own plus skills'). */
export const particleCount = () => (skills?.count() ?? 0) + [...instances].reduce((n, i) => n + (i.particleCount?.() ?? 0), 0);

const api = { THREE, CONFIG, materials, ready, glbBytes, buildingInfo, attach, get, find, getCatalog, getSkill, preload, spawn, spawnProp, remove, update, spawned, particleCount };
export default api;
