// What makes the three characters different on the shared base body: colour palettes (applied to the base
// textures with a luminance gradient map, so painted detail and shading in the textures survive) and
// garments built on top and parented to the skeleton.
import * as THREE from 'three';
import { loft, lock, tube, taper, canvasTex } from './geo.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

/**
 * Long messy spiky hair: pointed locks rooted on the head (an ellipsoid round the hair cap of the base model),
 * in four groups — crown spikes, side spikes, a few bangs that stop above the brows, and long jagged back strands.
 * Returns two merged geometries (crown stays still, back sways) and the back's pivot.
 */
function spikyHair(o, hs) {
  let r = o.seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647); const R = (a, b) => a + (b - a) * rnd();
  const C = [0, 1.49, -0.015], RAD = [0.108, 0.118, 0.118];
  const onCap = (th, ph, k = 0.96) => new THREE.Vector3(Math.sin(th) * Math.cos(ph) * RAD[0] * k, C[1] + Math.sin(ph) * RAD[1] * k, C[2] + Math.cos(th) * Math.cos(ph) * RAD[2] * k);
  const outward = (th, ph) => new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph));
  const sc = (v) => new THREE.Vector3(...onHead(hs, [v.x, v.y, v.z]));
  // a lock that lies along the skull (down the cap's surface, lifted just off it), then falls straight down
  const spike = (th, ph, len, w, lift, kink = 0.02) => {
    const b = onCap(th, ph), n = outward(th, ph), down = new THREE.Vector3(0, -1, 0);
    const side = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th)), h = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
    const tDown = h.clone().multiplyScalar(Math.sin(ph)).addScaledVector(down, Math.cos(ph)); // down the surface
    const d1 = tDown.addScaledVector(n, lift).normalize();
    const d2 = down.clone().addScaledVector(h, lift * 0.6).normalize();
    const p1 = b.clone().addScaledVector(d1, len * 0.4).addScaledVector(side, R(-kink, kink));
    const p2 = p1.clone().addScaledVector(d2, len * 0.6).addScaledVector(side, R(-kink, kink) * 1.5);
    return lock([sc(b.clone().addScaledVector(n, -0.01)), sc(p1), sc(p2)], taper(w, 0.0006, 0.25, 1.2), taper(w * 0.45, 0.0005, 0.2, 1.2), { out: n, tub: 16, rad: 8 });
  };
  const crown = [], back = []; const deg = Math.PI / 180;
  for (let i = 0; i < o.top; i++) { const th = R(50, 310) * deg; crown.push(spike(th, R(25, 65) * deg, R(...o.topLen), R(0.024, 0.034), R(...o.lift))); }
  for (let i = 0; i < o.side; i++) { const s = i % 2 ? 1 : -1; crown.push(spike(s * R(65, 125) * deg, R(-5, 30) * deg, R(...o.sideLen), R(0.022, 0.032), R(...o.lift), 0.015)); }
  for (let i = 0; i < o.bangs; i++) {
    const th = (-42 + 84 * (i + R(0.1, 0.9)) / o.bangs) * deg, ph = R(34, 52) * deg, b = onCap(th, ph); // spread evenly across the forehead
    const len = Math.max(0.03, Math.min(R(0.08, 0.12), (b.y - o.bangTipY) / 0.75)); // tips stop at bangTipY, above the eyes
    crown.push(spike(th, ph, len, R(...o.bangW), o.lift[0], 0.012));
  }
  // long jagged strands down the back: several kinks each, uneven lengths, pointed ends
  for (let i = 0; i < o.back; i++) {
    const th = R(120, 240) * deg, ph = R(-10, 35) * deg, b = onCap(th, ph), n = outward(th, ph), L = R(...o.backLen);
    const pts = [b.clone().addScaledVector(n, -0.01)]; let p = b.clone();
    for (let k = 1; k <= 4; k++) { p = p.clone().add(new THREE.Vector3(n.x * o.backDrift + R(-o.backJitter, o.backJitter), -L / 4, n.z * o.backDrift + R(-o.backJitter * 0.6, o.backJitter * 0.6))); pts.push(p); }
    back.push(lock(pts.map(sc), taper(R(0.03, 0.045), 0.0006, 0.3, 1.1), taper(0.016, 0.0005, 0.2, 1.1), { out: n, tub: 30, rad: 8 }));
  }
  // long locks from the temples, brought forward over the collarbones so they hang in front of the shoulders
  for (let i = 0; i < o.front; i++) {
    const s = i % 2 ? 1 : -1, th = s * R(48, 78) * deg, b = onCap(th, R(0, 18) * deg), L = R(...o.frontLen);
    const x = (k) => b.x * k + R(-0.008, 0.008);
    const pts = [b.clone().addScaledVector(outward(th, 0), -0.01), new THREE.Vector3(x(1.06), 1.42, b.z + 0.02),
      new THREE.Vector3(x(1.1), 1.34, 0.06), new THREE.Vector3(x(1.16), 1.34 - L * 0.5, 0.1), new THREE.Vector3(x(1.2), 1.34 - L, 0.125)]; // clear of the chest
    crown.push(lock(pts.map(sc), taper(R(0.02, 0.03), 0.0006, 0.3, 1.1), taper(0.012, 0.0005, 0.2, 1.1), { out: new THREE.Vector3(s, 0, 1).normalize(), tub: 30, rad: 8 }));
  }
  crown.push(hairCap(onCap, sc, o.hairline));
  return { crown: mergeGeometries(crown), back: mergeGeometries(back), backPivot: onHead(hs, [0, 1.47, -0.12]) };
}

/**
 * A shell over the skull so no scalp shows between the locks once the base hair is gone. Covers the cap ellipsoid
 * down to a hairline that is high at the forehead and low at the nape: hairline = [front, side, back] latitudes in degrees.
 */
function hairCap(onCap, sc, [front, side, back], U = 24, V = 64) {
  const pos = [], uv = [], idx = [], deg = Math.PI / 180;
  const line = (th) => { const c = Math.cos(th); return (c >= 0 ? side + (front - side) * c : side + (back - side) * -c) * deg; };
  for (let j = 0; j <= V; j++) {
    const th = (j / V) * Math.PI * 2, lo = line(th);
    for (let i = 0; i <= U; i++) {
      const ph = Math.PI / 2 - (i / U) * (Math.PI / 2 - lo); // crown → hairline
      const p = sc(onCap(th, ph, 1.0)); pos.push(p.x, p.y, p.z); uv.push(i / U, j / V * 6);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // make sure the normals face out of the head (probe a vertex halfway down the back)
  const k = Math.floor(V / 2) * (U + 1) + Math.floor(U / 2), n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, k);
  const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position, k);
  if (n.dot(p.sub(new THREE.Vector3(0, 1.45, 0))) < 0) { for (let q = 0; q < idx.length; q += 3) { const t = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

// ---------- the three characters ----------
// Palettes are dark → light stops for the gradient map.
export const LOOKS = {
  elder: {
    name: 'Elder sister', role: 'The fierce one: long, messy, spiky red hair, red eyes, a long dark skirt and rose sash.',
    palette: {
      hair: ['#1a0406', '#5c0c14', '#a8202a', '#ec6a5c'], iris: ['#120203', '#5a0a0e', '#c8202a', '#ffb4a0'], brow: ['#2a0608', '#5c1014'],
      top: ['#a89a84', '#ddd0b8', '#f6efe0'], bottoms: ['#141416', '#2a2a30'], shoes: ['#1c1512', '#3f2f25', '#6a5242'],
    },
    outline: { skin: 0x5a2f2a, face: 0x6a3a33, hair: 0x2a0508, cloth: 0x2a2026 },
    garments(ctx) {
      ctx.hide('Bottoms_01_CLOTH'); tuck(ctx.byMat.Tops_01_CLOTH, 1.04);
      const skirt = place(ctx, 'hips', new THREE.Mesh(skirtGeo({ hem: 0.16, flare: 0.1, folds: 11, foldAmp: 0.03 }), garmentMat(0xffffff, { map: skirtTex('#2b3550', '#b4545e', '#d9c9a8') })), 0x10131d, 1, [0, 1.0, 0.03]);
      const sash = place(ctx, 'hips', new THREE.Mesh(sashGeo(), garmentMat(0xb4545e)), 0x3a1418);
      const panel = place(ctx, 'hips', new THREE.Mesh(lock([[0, 0.97, 0.13], [0, 0.75, 0.185], [0, 0.42, 0.235]], taper(0.06, 0.075), () => 0.004, { out: new THREE.Vector3(0, 0, 1), tub: 24, rad: 8 }), garmentMat(0x8c3b46)), 0x2a0d12);
      const tails = ribbonTails(0.02, 0.99, -0.115, 0.42, 0.028).map((g) => place(ctx, 'hips', new THREE.Mesh(g, garmentMat(0xb4545e)), 0x3a1418, 1, [0.02, 0.99, -0.115]));
      ctx.hide('Hair_00_HAIR'); ctx.hide('HairBack_00_HAIR'); // all of her hair is the added hair below
      const hs = T.faces.elder?.headScale ?? 1;
      const hairM = celMaterial({ map: strandTex(['#8a1820', '#a01e28', '#b0242c', '#c03034', '#d0423e']), kind: 'hair', side: THREE.DoubleSide });
      const sp = spikyHair(T.faces.elder.spikes, hs);
      const crown = place(ctx, 'head', new THREE.Mesh(sp.crown, hairM), 0x2a0508, 0.8);
      const mane = place(ctx, 'head', new THREE.Mesh(sp.back, hairM), 0x2a0508, 0.8, sp.backPivot);
      const swayA = sway([skirt], 0.012, 1.1), swayB = sway(tails, 0.06, 1.7), swayC = sway([mane], 0.03, 1.2);
      return { parts: [skirt, sash, panel, ...tails, crown, mane], update: (dt, t) => { swayA(dt, t); swayB(dt, t); swayC(dt, t); } };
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
