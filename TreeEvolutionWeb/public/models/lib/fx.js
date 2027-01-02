// Particle player for the monsters: one pool per creature (capped by its preset), drawn as two point clouds
// (glowing and plain) from one generated sprite sheet. Presets come from fx.json; sizes are in units of the form's Size.
import * as THREE from './three.js';

export const SPRITES = ['dot', 'spark', 'petal', 'feather', 'chip', 'smoke', 'leaf', 'bubble', 'streak', 'star', 'zzz', 'ring', 'plus', 'drop', 'bolt', 'note'], COLS = 4, ROWS = 4;
let atlas = null;
export function getAtlas() { atlas ??= makeAtlas(); return atlas; }
function makeAtlas() {
  const c = document.createElement('canvas'); c.width = 64 * COLS; c.height = 64 * ROWS;
  const g = c.getContext('2d');
  const cell = (i, draw) => { g.save(); g.translate((i % COLS) * 64 + 32, Math.floor(i / COLS) * 64 + 32); draw(); g.restore(); };
  const radial = (r, stops) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, a]) => gr.addColorStop(o, `rgba(255,255,255,${a})`)); return gr; };
  cell(0, () => { g.fillStyle = radial(30, [[0, 1], [0.35, 0.8], [1, 0]]); g.fillRect(-32, -32, 64, 64); });
  cell(1, () => { g.fillStyle = radial(30, [[0, 1], [0.15, 1], [0.4, 0.35], [1, 0]]); g.fillRect(-32, -32, 64, 64); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -30); g.lineTo(4, 0); g.lineTo(0, 30); g.lineTo(-4, 0); g.closePath(); g.fill(); });
  cell(2, () => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 13, 26, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(-1, -22, 2, 44); });
  cell(3, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -30); g.quadraticCurveTo(14, -6, 2, 28); g.lineTo(-2, 28); g.quadraticCurveTo(-14, -6, 0, -30); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.2)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 30); g.stroke(); });
  cell(4, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -22); g.lineTo(16, -4); g.lineTo(8, 20); g.lineTo(-12, 14); g.lineTo(-16, -8); g.closePath(); g.fill(); g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.moveTo(0, -22); g.lineTo(16, -4); g.lineTo(0, 2); g.closePath(); g.fill(); });
  cell(5, () => { for (let i = 0; i < 5; i++) { g.fillStyle = radial(18, [[0, 0.5], [1, 0]]); g.save(); g.translate(Math.cos(i * 1.3) * 9, Math.sin(i * 2.1) * 9); g.fillRect(-20, -20, 40, 40); g.restore(); } });
  cell(6, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -28); g.quadraticCurveTo(20, -4, 0, 28); g.quadraticCurveTo(-20, -4, 0, -28); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 26); g.stroke(); });
  cell(7, () => { g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(-8, -8, 5, 0, Math.PI * 2); g.fill(); });
  cell(8, () => { const gr = g.createLinearGradient(0, -30, 0, 30); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(-1.5, -30, 3, 60); });
  // Skill sprites (cells 9 to 15): star, zzz, ring, plus, drop, bolt, note.
  cell(9, () => { g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 11 : 28, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); });
  cell(10, () => { g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Z', 0, 2); });
  cell(11, () => { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 26, 0, Math.PI * 2); g.stroke(); g.lineWidth = 2; g.globalAlpha = 0.5; g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; });
  cell(12, () => { g.fillStyle = radial(30, [[0, 0.5], [1, 0]]); g.fillRect(-32, -32, 64, 64); g.fillStyle = '#fff'; g.fillRect(-6, -22, 12, 44); g.fillRect(-22, -6, 44, 12); });
  cell(13, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -26); g.bezierCurveTo(14, -6, 16, 6, 16, 12); g.arc(0, 12, 16, 0, Math.PI); g.bezierCurveTo(-16, 6, -14, -6, 0, -26); g.fill(); g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.arc(-5, 10, 5, 0, Math.PI * 2); g.fill(); });
  cell(14, () => { g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-4, -30); g.lineTo(8, -8); g.lineTo(-6, -4); g.lineTo(6, 14); g.lineTo(-2, 12); g.lineTo(4, 30); g.stroke(); g.globalAlpha = 0.4; g.lineWidth = 10; g.stroke(); g.globalAlpha = 1; });
  cell(15, () => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-6, 16, 10, 7, -0.4, 0, Math.PI * 2); g.fill(); g.fillRect(2, -24, 4, 40); g.beginPath(); g.moveTo(6, -24); g.quadraticCurveTo(22, -16, 18, -2); g.quadraticCurveTo(16, -12, 6, -12); g.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export const VERT = `attribute float aSize; attribute vec4 aColor; attribute float aRot; attribute float aTile;
uniform float uScale; varying vec4 vColor; varying float vRot; varying float vTile;
void main(){ vColor = aColor; vRot = aRot; vTile = aTile; vec4 mv = modelViewMatrix * vec4(position, 1.0);
gl_PointSize = aSize * uScale / max(0.001, -mv.z); gl_Position = projectionMatrix * mv; }`;
export const FRAG = `uniform sampler2D uMap; uniform float uGlow; varying vec4 vColor; varying float vRot; varying float vTile;
void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot); p = vec2(c*p.x - s*p.y, s*p.x + c*p.y) + 0.5;
if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
vec2 cell = vec2(mod(vTile, ${COLS}.0), floor(vTile / ${COLS}.0));
vec2 uv = vec2((cell.x + p.x) / ${COLS}.0, 1.0 - (cell.y + p.y) / ${ROWS}.0);
vec4 t = texture2D(uMap, uv); float a = t.a * vColor.a; if (a < 0.01) discard;
gl_FragColor = vec4(vColor.rgb * t.rgb * uGlow, a); }`;

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (l) => l[Math.floor(Math.random() * l.length)];

// preset: entry from fx.json. size: the form's Size. anchors(): live world positions of the creature (see stage.js).
export function createFX(scene, preset, size, anchors) {
  getAtlas();
  const cap = preset.cap, live = [];
  const pools = {};
  for (const blend of ['add', 'normal']) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(cap * 3), col = new Float32Array(cap * 4), sz = new Float32Array(cap), rot = new Float32Array(cap), tile = new Float32Array(cap);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sz, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRot', new THREE.BufferAttribute(rot, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aTile', new THREE.BufferAttribute(tile, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: blend === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uMap: { value: atlas }, uScale: { value: 400 }, uGlow: { value: blend === 'add' ? 1.8 : 1 } } });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = blend === 'add' ? 3 : 2;
    scene.add(pts);
    pools[blend] = { pts, geo, pos, col, sz, rot, tile, mat };
  }
  const color = new THREE.Color(), v = new THREE.Vector3();
  let clip = 'idle', clipT = 0, clipDur = 1, on = true, dead = false;
  const acc = new Map(), fired = new Set();

  function origin(e, a) {
    const s = size;
    const body = a.body, half = a.half;
    switch (e.shape) {
      case 'ground': case 'ring': { const ang = Math.random() * Math.PI * 2, r = (e.shape === 'ring' ? 1 : Math.sqrt(Math.random())) * (e.radius ?? 0.4) * s * a.spread; return [a.ground.x + Math.cos(ang) * r, a.ground.y + 0.02 * s, a.ground.z + Math.sin(ang) * r, ang]; }
      case 'feet': { const f = a.feet.length ? pick(a.feet) : a.ground; return [f.x + rnd(-0.04, 0.04) * s, a.ground.y + 0.02 * s, f.z + rnd(-0.04, 0.04) * s]; }
      case 'wings': { const w = a.wings.length ? pick(a.wings) : body; return [w.x + rnd(-0.12, 0.12) * s, w.y, w.z + rnd(-0.12, 0.12) * s]; }
      case 'front': return [a.front.x + rnd(-0.05, 0.05) * s, a.front.y + rnd(-0.05, 0.05) * s, a.front.z + rnd(-0.08, 0.08) * s];
      default: { // inside the body's ellipsoid
        let x, y, z; do { x = rnd(-1, 1); y = rnd(-1, 1); z = rnd(-1, 1); } while (x * x + y * y + z * z > 1);
        return [body.x + x * half.x * 0.8, body.y + y * half.y * 0.8, body.z + z * half.z * 0.8];
      }
    }
  }
  function spawn(e, a) {
    if (live.length >= cap) return;
    const o = origin(e, a), s = size;
    const d = new THREE.Vector3(...(e.dir ?? [0, 1, 0])).applyQuaternion(a.facing).normalize();
    const r = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize().multiplyScalar(e.spread ?? 0.3);
    if (e.radial && o[3] !== undefined) d.set(Math.cos(o[3]), 0.05, Math.sin(o[3]));
    const speed = rnd(...(e.speed ?? [0.1, 0.2])) * s;
    const vel = d.add(r).normalize().multiplyScalar(speed);
    color.set(pick(e.colors));
    live.push({ blend: e.blend === 'add' ? 'add' : 'normal', p: new THREE.Vector3(o[0], o[1], o[2]), v: vel, age: 0, life: rnd(...e.life),
      s0: (e.size?.[0] ?? 0.05) * s, s1: (e.size?.[1] ?? 0.03) * s, c: [color.r, color.g, color.b], a: e.alpha ?? 1, rot: rnd(0, Math.PI * 2), spin: rnd(-1, 1) * (e.spin ?? 0),
      g: (e.gravity ?? 0) * s, drag: e.drag ?? 0, tile: SPRITES.indexOf(e.sprite), tw: !!e.twinkle, swirl: e.swirl ?? 0, cx: a.ground.x, cz: a.ground.z });
  }
  return {
    play(name, dur) { clip = name; clipT = 0; clipDur = dur; fired.clear(); dead = name === 'death'; },
    set(o) { if ('on' in o) on = o.on; },
    count: () => live.length,
    update(dt, cam, renderer) {
      const a = anchors();
      clipT += dt;
      if (on) for (const [i, e] of preset.emitters.entries()) {
        if (e.mode === 'stream') {
          if (dead || !(e.clip === '*' || e.clip === clip)) continue;
          const n = (acc.get(i) ?? 0) + e.rate * dt; let k = Math.floor(n); acc.set(i, n - k);
          while (k-- > 0) spawn(e, a);
        } else if (e.clip === clip && !fired.has(i) && clipT >= e.at * clipDur) { fired.add(i); for (let k = 0; k < e.count; k++) spawn(e, a); }
      }
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i]; q.age += dt;
        if (q.age >= q.life) { live.splice(i, 1); continue; }
        q.v.y += q.g * dt; q.v.multiplyScalar(Math.max(0, 1 - q.drag * dt));
        if (q.swirl) { const dx = q.p.x - q.cx, dz = q.p.z - q.cz, ang = q.swirl * dt; q.p.x = q.cx + dx * Math.cos(ang) - dz * Math.sin(ang); q.p.z = q.cz + dx * Math.sin(ang) + dz * Math.cos(ang); }
        q.p.addScaledVector(q.v, dt); if (q.p.y < a.ground.y && q.g < 0) { q.p.y = a.ground.y; q.v.set(0, 0, 0); }
        q.rot += q.spin * dt;
      }
      const h = renderer.getSize(new THREE.Vector2()).y * renderer.getPixelRatio();
      const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
      for (const [blend, P] of Object.entries(pools)) {
        let n = 0;
        for (const q of live) {
          if (q.blend !== blend) continue;
          const f = q.age / q.life, fade = Math.min(1, f / 0.12) * Math.min(1, (1 - f) / 0.3) * (q.tw ? 0.6 + 0.4 * Math.sin(q.age * 18 + q.rot * 5) : 1);
          P.pos.set([q.p.x, q.p.y, q.p.z], n * 3); P.col.set([...q.c, q.a * fade], n * 4);
          P.sz[n] = q.s0 + (q.s1 - q.s0) * f; P.rot[n] = q.rot; P.tile[n] = q.tile; n++;
        }
        P.geo.setDrawRange(0, n);
        for (const k of ['position', 'aColor', 'aSize', 'aRot', 'aTile']) P.geo.attributes[k].needsUpdate = true;
        P.mat.uniforms.uScale.value = scale;
      }
    },
    dispose() { for (const P of Object.values(pools)) { scene.remove(P.pts); P.geo.dispose(); P.mat.dispose(); } },
  };
}
