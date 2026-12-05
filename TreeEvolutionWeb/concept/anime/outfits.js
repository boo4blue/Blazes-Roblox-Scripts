// What makes the three characters different on the shared base body: colour palettes (applied to the base
// textures with a luminance gradient map, so painted detail and shading in the textures survive) and
// garments built on top and parented to the skeleton.
import * as THREE from 'three';
import { loft, lock, tube, taper, canvasTex } from './geo.js';
import { celMaterial, addOutline, smoothNormals } from './genshinShader.js';
import { T } from './tuning.js';

// ---------- texture recolouring ----------
const cache = new Map();
/** Gradient-map an image: its own luminance range (2nd–98th percentile) is stretched over `stops` (dark → light). */
function gradientMap(image, stops, key) {
  const k = key + '|' + stops.join(',');
  if (cache.has(k)) return cache.get(k);
  const w = image.width, h = image.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, w, h), px = d.data;
  const hist = new Uint32Array(256); const L = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) { const l = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]); L[j] = l; hist[l]++; }
  const pct = (p) => { let s = 0; const n = w * h * p; for (let i = 0; i < 256; i++) { s += hist[i]; if (s >= n) return i; } return 255; };
  const lo = pct(0.02), hi = Math.max(pct(0.98), lo + 1);
  const cols = stops.map((s) => new THREE.Color(s)); const lut = new Uint8Array(256 * 3);
  for (let l = 0; l < 256; l++) {
    const t = Math.min(Math.max((l - lo) / (hi - lo), 0), 1) * (cols.length - 1); const i = Math.min(Math.floor(t), cols.length - 2); const f = t - i;
    const a = cols[i], b = cols[i + 1];
    // Color holds linear values; convert back to sRGB bytes for the canvas
    const cc = new THREE.Color(a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f);
    const hex = cc.getHex(); lut[l * 3] = (hex >> 16) & 255; lut[l * 3 + 1] = (hex >> 8) & 255; lut[l * 3 + 2] = hex & 255;
  }
  for (let i = 0, j = 0; i < px.length; i += 4, j++) { const l = L[j]; px[i] = lut[l * 3]; px[i + 1] = lut[l * 3 + 1]; px[i + 2] = lut[l * 3 + 2]; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  cache.set(k, t); return t;
}
/** A texture function for loadCharacter: which base material gets which palette. */
function painter(pal) {
  const MAP = { Hair_00_HAIR: pal.hair, HairBack_00_HAIR: pal.hair, EyeIris_00_EYE: pal.iris, Tops_01_CLOTH: pal.top, Bottoms_01_CLOTH: pal.bottoms, Shoes_01_CLOTH: pal.shoes, FaceBrow_00_FACE: pal.brow };
  return (name, orig) => (MAP[name] && orig?.image ? gradientMap(orig.image, MAP[name], name) : null);
}

// ---------- garment pieces (bind-pose world space of the base body: height 1.59, facing +Z) ----------
const garmentMat = (color, o = {}) => celMaterial({ color, kind: 'cloth', side: THREE.DoubleSide, ...o });
function place(ctx, boneName, mesh, outline, width = 1, pivot = null) {
  // re-centre on the pivot so sway rotations turn about the waist (or a ribbon's knot), not the floor
  if (pivot) { mesh.geometry.translate(-pivot[0], -pivot[1], -pivot[2]); mesh.position.set(...pivot); }
  ctx.vrm.scene.add(mesh); ctx.vrm.scene.updateMatrixWorld(true);
  if (outline) addOutline(mesh, outline, width);
  ctx.bone(boneName).attach(mesh); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
/** Skirt / gown from the waist down. len: hem height. flare: hem radius growth. */
function skirtGeo({ top = 1.0, hem = 0.45, flare = 0.12, folds = 9, foldAmp = 0.035, R = 72 }) {
  const secs = [
    { y: hem, rx: 0.19 + flare, rz: 0.16 + flare * 0.9, z: 0.0 },
    { y: hem + (0.8 - hem) * 0.5, rx: 0.18 + flare * 0.55, rz: 0.15 + flare * 0.5, z: 0.0 },
    { y: 0.8, rx: 0.172, rz: 0.13, z: 0.004 },
    { y: 0.9, rx: 0.155, rz: 0.115, z: 0.008 },
    { y: top, rx: 0.122, rz: 0.098, z: 0.03 },
  ].filter((s, i, a) => i === 0 || s.y > a[0].y + 0.02);
  return loft(secs, { R, sub: 6, fold: { n: folds, amp: (v) => foldAmp * (1 - v) * (1 - v), ph: 0.4 } });
}
/** Laced bodice band over the shirt, waist to under the bust. */
function corsetGeo() {
  return loft([{ y: 0.955, rx: 0.138, rz: 0.11, z: 0.02 }, { y: 1.02, rx: 0.128, rz: 0.104, z: 0.03 }, { y: 1.09, rx: 0.13, rz: 0.106, z: 0.04 }, { y: 1.13, rx: 0.138, rz: 0.11, z: 0.045 }], { R: 64, sub: 4 });
}
function sashGeo(y0 = 0.955, y1 = 1.03) {
  return loft([{ y: y0, rx: 0.135, rz: 0.108, z: 0.022 }, { y: (y0 + y1) / 2, rx: 0.128, rz: 0.104, z: 0.026 }, { y: y1, rx: 0.12, rz: 0.1, z: 0.03 }], { R: 64, sub: 3 });
}
function ribbonTails(x, y, z, len, w, dir = -1) {
  const a = lock([[x, y, z], [x + 0.03, y - len * 0.4, z + dir * 0.03], [x + 0.015, y - len, z + dir * 0.05]], taper(w, w * 0.75), () => 0.004, { out: new THREE.Vector3(0, 0, dir), tub: 18, rad: 8 });
  const b = lock([[x, y, z], [x - 0.035, y - len * 0.35, z + dir * 0.025], [x - 0.05, y - len * 0.85, z + dir * 0.045]], taper(w, w * 0.7), () => 0.004, { out: new THREE.Vector3(0, 0, dir), tub: 18, rad: 8 });
  return [a, b];
}
function bowGeo(cx, cy, cz, s, facing = -1) {
  const parts = [];
  for (const sx of [-1, 1]) {
    const pts = [[cx, cy, cz], [cx + sx * s * 0.9, cy + s * 0.55, cz + facing * s * 0.1], [cx + sx * s * 1.25, cy + s * 0.05, cz + facing * s * 0.12], [cx + sx * s * 0.9, cy - s * 0.4, cz + facing * s * 0.1], [cx, cy, cz]];
    parts.push(lock(pts, taper(s * 0.28, s * 0.28, 0.6), () => s * 0.06, { out: new THREE.Vector3(0, 0, facing), tub: 24, rad: 8 }));
  }
  parts.push(new THREE.SphereGeometry(s * 0.22, 14, 10).scale(1, 1, 0.7).translate(cx, cy, cz + facing * s * 0.05));
  return parts;
}
const ring = (y, rx, rz, zc, r) => tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * rx, y, zc + Math.cos(a) * rz]; }), [r], { tub: 72, rad: 8 });

/** Tuck the base model's loose shirt in: below yTop its vertices are pulled inside an ellipse at the waist. */
function tuck(mesh, yTop, { rx = 0.112, rz = 0.088, zc = 0.03, blend = 0.07 } = {}) {
  if (!mesh) return;
  const g = mesh.geometry, p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > yTop + blend) continue;
    const k = Math.min(Math.max((yTop + blend - y) / blend, 0), 1); const w = k * k * (3 - 2 * k);
    const e = Math.hypot(x / rx, (z - zc) / rz); if (e <= 1) continue;
    const f = 1 + (1 / e - 1) * w; p.setXYZ(i, x * f, y, zc + (z - zc) * f);
  }
  p.needsUpdate = true; g.computeVertexNormals(); g.deleteAttribute('smoothNormal'); smoothNormals(g); g.computeBoundingSphere();
}
/** Cloth texture for a skirt: plain body with a trim band and a fine line near the hem (uv.y 0 = hem). */
function skirtTex(base, trim, line = trim) {
  return canvasTex(8, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.fillStyle = trim; g.fillRect(0, h * 0.94, w, h * 0.035);
    g.fillStyle = line; g.fillRect(0, h * 0.905, w, h * 0.008);
  });
}

function sway(meshes, amp, speed) {
  const base = meshes.map((m) => m.rotation.clone());
  return (dt, t) => meshes.forEach((m, i) => { m.rotation.x = base[i].x + amp * Math.sin(t * speed + i * 0.7); m.rotation.z = base[i].z + amp * 0.6 * Math.sin(t * speed * 0.8 + 1.3 + i); });
}

/** Strand texture for added hair: streaks run along the lock (u), shade varies across it (v). */
function strandTex(stops, seed = 3) {
  let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  return canvasTex(64, 128, (g, w, h) => {
    for (let y = 0; y < h; y++) { g.fillStyle = stops[Math.floor(rnd() * stops.length)]; g.fillRect(0, y, w, 1); }
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
/** A high ponytail: a few overlapping tapered locks from the crown, hanging down the back. Points are on the unscaled head. */
function ponytailGeos(base, len) {
  const [bx, by, bz] = base; const locks = [];
  for (const [ox, oz, w, l, sw] of [[0, 0, 0.05, 1, 0], [-0.02, 0.008, 0.038, 0.88, -1], [0.02, 0.008, 0.038, 0.92, 1], [0, -0.016, 0.036, 0.8, 0]]) {
    const L = len * l;
    const pts = [[bx + ox, by, bz + oz], [bx + ox * 1.2, by + 0.02, bz - 0.05 + oz], [bx + ox * 1.5 + sw * 0.01, by - 0.06, bz - 0.09 + oz], [bx + ox * 1.6 + sw * 0.02, by - L * 0.45, bz - 0.065 + oz], [bx + ox + sw * 0.03, by - L, bz - 0.01 + oz]];
    // gathered at the tie, full just below it, then tapering to a point
    const prof = (t) => (t < 0.14 ? 0.28 + (t / 0.14) * 0.72 : 1 - 0.88 * ((t - 0.14) / 0.86) ** 1.3);
    locks.push(lock(pts, (t) => w * prof(t), (t) => w * 0.9 * prof(t), { out: new THREE.Vector3(0, 0.3, -1).normalize(), tub: 44, rad: 12 }));
  }
  return locks;
}
/** Bind-pose point on a head scaled by s about the head bone (the base head bone is at y 1.395). */
const onHead = (s, [x, y, z]) => [x * s, 1.395 + (y - 1.395) * s, 0.004 + (z - 0.004) * s];

// ---------- the three characters ----------
// Palettes are dark → light stops for the gradient map.
export const LOOKS = {
  elder: {
    name: 'Elder sister', role: 'The calm one: grey-blue eyes, a high ponytail tied with a rose ribbon, a long dark skirt and rose sash.',
    palette: {
      hair: ['#0c0f18', '#1e2538', '#3d4a6a', '#7486ac'], iris: ['#070c16', '#1f3452', '#5a82ae', '#d2e4f6'], brow: ['#10131c', '#2c3346'],
      top: ['#a89a84', '#ddd0b8', '#f6efe0'], bottoms: ['#141416', '#2a2a30'], shoes: ['#1c1512', '#3f2f25', '#6a5242'],
    },
    outline: { skin: 0x5a2f2a, face: 0x6a3a33, hair: 0x0b0d14, cloth: 0x2a2026 },
    garments(ctx) {
      ctx.hide('Bottoms_01_CLOTH'); tuck(ctx.byMat.Tops_01_CLOTH, 1.04);
      const skirt = place(ctx, 'hips', new THREE.Mesh(skirtGeo({ hem: 0.16, flare: 0.1, folds: 11, foldAmp: 0.03 }), garmentMat(0xffffff, { map: skirtTex('#2b3550', '#b4545e', '#d9c9a8') })), 0x10131d, 1, [0, 1.0, 0.03]);
      const sash = place(ctx, 'hips', new THREE.Mesh(sashGeo(), garmentMat(0xb4545e)), 0x3a1418);
      const panel = place(ctx, 'hips', new THREE.Mesh(lock([[0, 0.97, 0.13], [0, 0.75, 0.185], [0, 0.42, 0.235]], taper(0.06, 0.075), () => 0.004, { out: new THREE.Vector3(0, 0, 1), tub: 24, rad: 8 }), garmentMat(0x8c3b46)), 0x2a0d12);
      const tails = ribbonTails(0.02, 0.99, -0.115, 0.42, 0.028).map((g) => place(ctx, 'hips', new THREE.Mesh(g, garmentMat(0xb4545e)), 0x3a1418, 1, [0.02, 0.99, -0.115]));
      const hs = T.faces.elder?.headScale ?? 1, tie = onHead(hs, [0, 1.535, -0.15]);
      const hairM = celMaterial({ map: strandTex(['#141a2a', '#1b2236', '#232c44', '#2c3854', '#38476a']), kind: 'hair', side: THREE.DoubleSide });
      const tail = ponytailGeos(tie, 0.58).map((g) => place(ctx, 'head', new THREE.Mesh(g, hairM), 0x0b0d14, 0.8, tie));
      const bow = bowGeo(tie[0], tie[1] + 0.008, tie[2] - 0.035, 0.048).map((g) => place(ctx, 'head', new THREE.Mesh(g, garmentMat(0xb4545e)), 0x3a1418, 0.8));
      const swayA = sway([skirt], 0.012, 1.1), swayB = sway(tails, 0.06, 1.7), swayC = sway(tail, 0.035, 1.3);
      return { parts: [skirt, sash, panel, ...tails, ...bow, ...tail], update: (dt, t) => { swayA(dt, t); swayB(dt, t); swayC(dt, t); } };
    },
  },
  younger: {
    name: 'Younger sister', role: 'The bright one: saffron top, flared sky-blue skirt, a choker and a big bow.',
    palette: {
      hair: ['#1e0d08', '#5a2a18', '#a5532f', '#e8a06a'], iris: ['#0d1408', '#25451c', '#5f9a3e', '#c7ec8a'], brow: ['#2a140c', '#5a2c1a'],
      top: ['#c4782e', '#efa443', '#ffe1a6'], bottoms: ['#141416', '#2a2a30'], shoes: ['#3b2014', '#8a4f2c', '#c98656'],
    },
    fused: {
      hair: ['#2a0505', '#8f1a12', '#ec4b1c', '#ffd27a'], iris: ['#1a0402', '#7a1a08', '#ff6a1a', '#ffe08a'], brow: ['#3a0a06', '#7a1a0e'],
      top: ['#8a1c14', '#c8321e', '#ff9a52'], bottoms: ['#140606', '#301010'], shoes: ['#2a0c06', '#6a1e10', '#b04a22'],
    },
    outline: { skin: 0x5a2f2a, face: 0x6a3a33, hair: 0x2a0f08, cloth: 0x2a1c14 },
    garments(ctx) {
      ctx.hide('Bottoms_01_CLOTH'); tuck(ctx.byMat.Tops_01_CLOTH, 1.12);
      const skirtTexN = skirtTex('#7fb4dd', '#ffffff', '#e85a5a'), skirtTexF = skirtTex('#8f1a12', '#ffb03a', '#ffd27a');
      const skirtM = garmentMat(0xffffff, { map: skirtTexN }), sashM = garmentMat(0x9a2f3c), bowM = garmentMat(0xe85a5a);
      const skirt = place(ctx, 'hips', new THREE.Mesh(skirtGeo({ hem: 0.5, flare: 0.1, folds: 13, foldAmp: 0.04 }), skirtM), 0x1d3550, 1, [0, 1.0, 0.03]);
      const sash = place(ctx, 'hips', new THREE.Mesh(corsetGeo(), sashM), 0x2a0c10);
      const bow = bowGeo(0, 1.0, -0.118, 0.075).map((g) => place(ctx, 'hips', new THREE.Mesh(g, bowM), 0x4a1414));
      const tails = ribbonTails(0, 0.985, -0.12, 0.3, 0.03).map((g) => place(ctx, 'hips', new THREE.Mesh(g, bowM), 0x4a1414, 1, [0, 0.985, -0.12]));
      const choker = place(ctx, 'neck', new THREE.Mesh(ring(1.348, 0.036, 0.041, -0.02, 0.0045), garmentMat(0x1c1a22)), 0x000000, 0.6);
      const flower = place(ctx, 'head', new THREE.Mesh(new THREE.IcosahedronGeometry(0.02, 1).scale(1, 1, 0.5).translate(0.085, 1.5, 0.05), garmentMat(0xffd0e0)), 0x6a3040, 0.7);
      const swayA = sway([skirt], 0.018, 1.2), swayB = sway(tails, 0.07, 1.8);
      const normal = { skirt: 0x7fb4dd, sash: 0x9a2f3c, bow: 0xe85a5a }, fire = { skirt: 0x8f1a12, sash: 0x3a0c08, bow: 0xff7a2a };
      return {
        parts: [skirt, sash, ...bow, ...tails, choker, flower],
        update: (dt, t) => { swayA(dt, t); swayB(dt, t); },
        setFused(on) { const p = on ? fire : normal; skirtM.map = on ? skirtTexF : skirtTexN; skirtM.needsUpdate = true; sashM.color.set(p.sash); bowM.color.set(p.bow); },
      };
    },
  },
  spirit: {
    name: 'Spirit', role: 'The sister who died: pale-gold hair and gown that fade into light, violet sash, floating.',
    palette: {
      hair: ['#6b4a26', '#c9a050', '#f0d58e', '#fff6d8'], iris: ['#140a24', '#4a2a8a', '#9a7ae0', '#f0e4ff'], brow: ['#7a5a30', '#b08a4a'],
      top: ['#d2c296', '#efe2bd', '#fffaea'], bottoms: ['#d8c79a', '#fff4d4'], shoes: ['#d8c79a', '#fff4d4'],
    },
    emissive: { Hair_00_HAIR: 0x2a2008, HairBack_00_HAIR: 0x2a2008, Tops_01_CLOTH: 0x1a160c },
    outline: { skin: 0x7a5a3a, face: 0x8a6a4a, hair: 0x6a4a22, cloth: 0x6a5a3a },
    garments(ctx) {
      const fade = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff'); gr.addColorStop(0.55, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, { srgb: false });
      ctx.hide('Bottoms_01_CLOTH'); tuck(ctx.byMat.Tops_01_CLOTH, 1.04);
      const gownM = garmentMat(0xffffff, { map: skirtTex('#f3e6c0', '#f3e6c0', '#e6cf8a'), emissive: 0x241c0c, emissiveIntensity: 1, transparent: true, alphaMap: fade });
      const gown = place(ctx, 'hips', new THREE.Mesh(skirtGeo({ hem: 0.02, flare: 0.16, folds: 9, foldAmp: 0.03 }), gownM), null, 1, [0, 1.0, 0.03]);
      gown.renderOrder = 1;
      const sashM = garmentMat(0x4c3cb8, { emissive: 0x1a1248, emissiveIntensity: 1 });
      const sash = place(ctx, 'hips', new THREE.Mesh(sashGeo(0.95, 1.03), sashM), 0x140c3a);
      const tails = ribbonTails(0.1, 0.99, 0.075, 0.36, 0.022, 1).map((g) => place(ctx, 'hips', new THREE.Mesh(g, sashM), 0x140c3a, 1, [0.1, 0.99, 0.075]));
      ctx.hide('Shoes_01_CLOTH');
      const swayA = sway([gown], 0.02, 0.9), swayB = sway(tails, 0.08, 1.3);
      return { parts: [gown, sash, ...tails], update: (dt, t) => { swayA(dt, t); swayB(dt, t); } };
    },
  },
};
for (const k of Object.keys(LOOKS)) { LOOKS[k].texture = painter(LOOKS[k].palette); LOOKS[k].face = T.faces[k]; }
export const fusedTexture = painter(LOOKS.younger.fused);
