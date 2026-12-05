// Viewer: renderer, camera, lights, stage, the three characters, UI and test hooks.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { T } from './tuning.js';
import { updateLighting } from './genshinShader.js';
import { buildStage, skyTexture } from './stage.js';
import { loadCharacter } from './characters.js';
import { LOOKS, fusedTexture } from './outfits.js';
import { spiritFx, fireFx } from './fx.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = skyTexture(); scene.fog = new THREE.Fog(0x2a3048, 7, 16);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.minDistance = 0.4; controls.maxDistance = 12; controls.maxPolarAngle = Math.PI * 0.53;

const sun = new THREE.DirectionalLight(T.sunColor, 1.6);
sun.position.set(...T.sunDir).multiplyScalar(6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -1, near: 0.5, far: 15 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
scene.add(sun, new THREE.HemisphereLight(0x8fa4d0, 0x3a3a2a, 0.9));
const back = new THREE.DirectionalLight(T.backLight, 0.6); back.position.set(-2, 3, -4); scene.add(back);
scene.add(buildStage());

// where the base model is served from: ./base.vrm by default; a hosted copy can name another url in <meta name="base-model">
const BASE_URL = document.querySelector('meta[name="base-model"]')?.content || './base.vrm';
const chars = {}; const fx = []; let fire = null, fused = false;
const info = document.getElementById('info');
async function init() {
  for (const key of ['elder', 'younger', 'spirit']) {
    const c = await loadCharacter(BASE_URL, LOOKS[key]);
    c.key = key; c.root.position.x = T.slots[key]; c.root.rotation.y = T.facing[key]; c.root.scale.setScalar(T.scale[key]);
    scene.add(c.root); chars[key] = c;
  }
  const sp = chars.spirit; fx.push(spiritFx(sp.root));
  fire = fireFx(); fire.group.visible = false; chars.younger.root.add(fire.group); fx.push((dt, t) => fire.group.visible && fire.update(dt, t));
  focus('all'); showInfo('all');
}

// ---------- camera views ----------
let view = 'all', faceOn = false; const tgt = new THREE.Vector3(), camGoal = new THREE.Vector3(); let flying = 0;
function focus(v, face = faceOn) {
  view = v; faceOn = face;
  const aspect = innerWidth / innerHeight;
  if (v === 'all') {
    const c = aspect < 0.8 ? T.camAllTall : T.camAll; camGoal.set(...c.pos); tgt.set(...c.target);
  } else {
    const r = chars[v].root, c = face ? T.camFace : T.camOne, s = T.scale[v];
    const fwd = new THREE.Vector3(Math.sin(r.rotation.y), 0, Math.cos(r.rotation.y));
    const lift = v === 'spirit' ? T.spiritFloat : 0;
    const d = c.dist * (aspect < 0.8 && !face ? 1.7 : 1);
    tgt.set(r.position.x, c.targetY * s + lift, r.position.z);
    camGoal.copy(tgt).addScaledVector(fwd, d).setY(c.height * s + lift);
  }
  flying = 1;
}
function showInfo(v) {
  const list = v === 'all' ? ['elder', 'younger', 'spirit'] : [v];
  const total = list.reduce((s, k) => s + chars[k].tris, 0);
  const title = v === 'all' ? 'The two sisters & the spirit' : (v === 'younger' && fused ? 'Fused form (fire)' : LOOKS[v].name);
  const role = v === 'all' ? 'One shared anime base body; hair, eyes, outfits and effects make each one.' : (v === 'younger' && fused ? 'The younger sister with her dead sister\'s spirit inside her: fire-red hair and flames.' : LOOKS[v].role);
  const h = v === 'all' ? null : (1.59 * T.scale[v]).toFixed(2);
  info.innerHTML = `<h2>${title}</h2><p class="role">${role}</p>
    <div class="nums"><span><b>${total.toLocaleString()}</b>triangles</span>${h ? `<span><b>${h} m</b>height</span>` : `<span><b>${list.length}</b>models</span>`}<span><b>${Object.values(chars).length ? chars.elder.vrm.springBoneManager?.joints?.size ?? 0 : 0}</b>hair/cloth joints</span></div>
    <ul><li>Cel shading with a soft tinted shadow edge, rim light and hair shine</li><li>Face shadow moves with the light angle, not the face shape</li><li>Breathing, blinking and hair physics</li></ul>`;
}

// ---------- UI ----------
const setPressed = (el, on) => el.setAttribute('aria-pressed', String(on));
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-view]').forEach((x) => setPressed(x, x === b)); focus(b.dataset.view); showInfo(b.dataset.view);
}));
const faceBtn = document.getElementById('face');
faceBtn.addEventListener('click', () => {
  const on = !faceOn; setPressed(faceBtn, on); focus(view === 'all' ? 'younger' : view, on);
  if (view !== 'all') document.querySelectorAll('[data-view]').forEach((x) => setPressed(x, x.dataset.view === view)); showInfo(view);
});
const fusedBtn = document.getElementById('fused');
function setFused(on) {
  fused = on; setPressed(fusedBtn, on);
  const y = chars.younger; y.repaint(on ? fusedTexture : LOOKS.younger.texture); y.extras.setFused?.(on); fire.group.visible = on;
  showInfo(view);
}
fusedBtn.addEventListener('click', () => setFused(!fused));
let spin = true; const spinBtn = document.getElementById('spin');
spinBtn.addEventListener('click', () => { spin = !spin; setPressed(spinBtn, spin); });
controls.addEventListener('start', () => { flying = 0; });

// ---------- loop ----------
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', () => { resize(); focus(view); });
resize();
const clock = new THREE.Clock(); let time = 0, frozen = null;
function frame() {
  const dt = frozen ?? Math.min(clock.getDelta(), 0.05); time += dt;
  if (flying > 0) { camera.position.lerp(camGoal, 0.12); controls.target.lerp(tgt, 0.12); if (camera.position.distanceTo(camGoal) < 0.005) flying = 0; }
  controls.autoRotate = spin && flying === 0; controls.autoRotateSpeed = T.autoRotateSpeed; controls.update();
  for (const c of Object.values(chars)) c.update(dt, time);
  if (chars.spirit) chars.spirit.root.position.y = T.spiritFloat + T.spiritBob * Math.sin(time * T.spiritBobSpeed);
  for (const f of fx) f(dt, time);
  updateLighting(camera);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
init().then(() => {
  window.__chars = {
    focus: (v, face = false) => { setPressed(faceBtn, face); focus(v, face); showInfo(v); },
    setSpin: (on) => { spin = on; setPressed(spinBtn, on); }, freeze: (dt) => { frozen = dt ? 1 / 60 : null; },
    setFused, _chars: chars, tris: () => Object.fromEntries(Object.entries(chars).map(([k, c]) => [k, c.tris])),
    heights: () => Object.fromEntries(Object.entries(chars).map(([k, c]) => [k, new THREE.Box3().setFromObject(c.root).getSize(new THREE.Vector3()).y.toFixed(3)])),
  };
}).catch((e) => { const el = document.getElementById('err'); el.style.display = 'grid'; el.textContent = 'Could not load the models: ' + e.message; console.error(e); });
frame();
