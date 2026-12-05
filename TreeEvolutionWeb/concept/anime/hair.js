// The elder sister's hair (the base model's hair is hidden for her). Built from clumps: each clump is 2–3 cupped,
// tapered sub-strands that leave the root together and split apart towards uneven pointed tips. Clumps follow the
// skull from the crown, then either fall in front of the shoulders (front of the head) or sweep back over them and
// hang down the back. A darker, tighter inner layer sits under a brighter, fuller outer layer; a cap shell hides the
// scalp; a fringe stops above the eyes; one ahoge sticks up from the crown. All numbers come from T.faces.elder.hair.
// Points are made on the unscaled base head (bind pose, facing +Z) and then scaled with the head about its bone.
import * as THREE from 'three';
import { lock, taper, canvasTex } from './geo.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = new THREE.Vector3(0, 1.49, -0.015), RAD = [0.108, 0.118, 0.118], deg = Math.PI / 180;
const HEAD_BONE_Y = 1.395;
/** Point on the head ellipsoid: th = angle round from the face (+Z, + towards +X), ph = latitude, k = radius scale. */
const onCap = (th, ph, k = 1) => new THREE.Vector3(Math.sin(th) * Math.cos(ph) * RAD[0] * k, C.y + Math.sin(ph) * RAD[1] * k, C.z + Math.cos(th) * Math.cos(ph) * RAD[2] * k);

function rng(seed) { let r = seed; const f = () => ((r = (r * 16807) % 2147483647) / 2147483647); f.R = (a, b) => a + (b - a) * f(); return f; }

/**
 * Strand texture: u runs along the lock (root → tip), v round its cross-section (edges at v 0, 0.5, 1).
 * Fine streaks along the length, darker roots, brighter warm tips, darker clump edges.
 */
export function hairTex(stops, { root = 0.5, tip = '#ff9a6a', tipAmt = 0.28, seed = 5 } = {}) {
  const rnd = rng(seed);
  return canvasTex(256, 256, (g, w, h) => {
    for (let y = 0; y < h; y++) { g.fillStyle = stops[Math.floor(rnd() * stops.length)]; g.fillRect(0, y, w, 1); }
    // thin dark and light hairlines for texture
    for (let k = 0; k < 36; k++) { const y = rnd() * h; g.fillStyle = rnd() < 0.6 ? 'rgba(20,0,0,0.16)' : 'rgba(255,220,200,0.12)'; g.fillRect(rnd() * w * 0.3, y, w, 1); }
    const along = g.createLinearGradient(0, 0, w, 0);
    along.addColorStop(0, `rgba(10,0,0,${root})`); along.addColorStop(0.35, 'rgba(10,0,0,0)'); along.addColorStop(1, 'rgba(10,0,0,0)');
    g.fillStyle = along; g.fillRect(0, 0, w, h);
    const warm = g.createLinearGradient(0, 0, w, 0); const c = new THREE.Color(tip);
    const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
    warm.addColorStop(0.55, `rgba(${rgb},0)`); warm.addColorStop(1, `rgba(${rgb},${tipAmt})`);
    g.fillStyle = warm; g.fillRect(0, 0, w, h);
    for (const v of [0, 0.5, 1]) { // clump edges
      const e = g.createLinearGradient(0, (v - 0.1) * h, 0, (v + 0.1) * h);
      e.addColorStop(0, 'rgba(25,0,4,0)'); e.addColorStop(0.5, 'rgba(25,0,4,0.3)'); e.addColorStop(1, 'rgba(25,0,4,0)');
      g.fillStyle = e; g.fillRect(0, (v - 0.1) * h, w, 0.2 * h);
    }
  });
}

/** A path from a root on the crown down the skull along its meridian, then to its fall route. */
function clumpPath(th, ph0, k, route, len, rnd, o) {
  const pts = [onCap(th, ph0, 0.9)]; // root tucked under the cap
  let L = 0;
  const add = (p) => { L += p.distanceTo(pts[pts.length - 1]); pts.push(p); };
  const side = new THREE.Vector3(Math.cos(th), 0, -Math.sin(th));
  if (route === 'bang') {
    const tipY = o.bangTipY + rnd.R(0, o.bangJag);
    for (let ph = ph0 - 7 * deg; ph > -30 * deg; ph -= 7 * deg) {
      const p = onCap(th, ph, k);
      if (p.y <= tipY) { const q = pts[pts.length - 1]; add(q.clone().lerp(p, (q.y - tipY) / Math.max(q.y - p.y, 1e-4))); break; }
      add(p);
    }
    return pts;
  }
  const phEnd = (route === 'front' ? 10 : 2) * deg;
  for (let ph = ph0 - 9 * deg; ph > phEnd; ph -= 9 * deg) add(onCap(th, ph, k));
  const e = pts[pts.length - 1].clone();
  const wave = (t, a) => side.clone().multiplyScalar(a * Math.sin(t * rnd.R(5, 9) + rnd.R(0, 6)));
  if (route === 'front') {
    // each lock gets its own lane over the collarbone (no pinch point): x spread 0.1–0.15, z 0.045–0.09
    const s = Math.sign(e.x) || 1, ax = Math.max(Math.abs(e.x), 0.095), lx = rnd.R(0.1, 0.15), lz = rnd.R(0.045, 0.09);
    add(new THREE.Vector3(s * (ax * 1.04 + lx * 0.1), 1.41, e.z + 0.02));
    add(new THREE.Vector3(s * lx, 1.335, lz));
    const rest = Math.max(len - L, 0.06), n = Math.max(2, Math.ceil(rest / 0.05));
    for (let i = 1; i <= n; i++) { const t = i / n; add(new THREE.Vector3(s * (lx + 0.02 * t), 1.335 - rest * t, lz + 0.05 * t).add(wave(t, o.wave))); }
  } else {
    // sweep back over the shoulder, then hang down the back, fanning out a little and drifting back
    const top = new THREE.Vector3(e.x * 0.97, 1.385, Math.min(e.z - 0.012, -0.128));
    add(top);
    const rest = Math.max(len - L, 0.06), n = Math.max(2, Math.ceil(rest / 0.05));
    for (let i = 1; i <= n; i++) { const t = i / n; add(new THREE.Vector3(top.x * (1 + o.fan * t), top.y - rest * t, top.z - 0.045 * t).add(wave(t, o.wave))); }
  }
  return pts;
}

/** 2–3 sub-strands along one path: together at the root, splitting apart and ending unevenly at the tip. */
function clump(path, w, sub, rnd, sc, centre, { rad = 8, curl = 0.28, thick = 0.24 } = {}) {
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal'); const len = curve.getLength();
  const a = path[0], b = path[Math.min(2, path.length - 1)];
  const lat = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(a, C)).normalize(); // across the lock (unscaled space)
  const geos = [];
  for (let k = 0; k < sub; k++) {
    const off = (k - (sub - 1) / 2) * w * 0.32, mid = k === Math.floor(sub / 2);
    const f = mid ? 1 : rnd.R(0.78, 0.95), sw = w * (mid ? 0.72 : 0.58);
    const N = Math.max(6, Math.round((len * f) / 0.03)), pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t * f);
      pts.push(sc(p.addScaledVector(lat, off * (0.3 + 0.55 * t * t))));
    }
    const tub = Math.min(56, Math.max(12, Math.round((len * f) / 0.015)));
    geos.push(lock(pts, taper(sw, 0.0004, 0.3, 1.25), taper(sw * thick, 0.0004, 0.2, 1.25), { center: centre, tub, rad, curl }));
  }
  return geos;
}

/** A shell over the skull so no scalp shows between clumps. hairline = cap edge latitudes [front, side, back] in degrees. */
function hairCap(sc, [front, side, back], U = 28, V = 72) {
  const pos = [], uv = [], idx = [];
  const line = (th) => { const c = Math.cos(th); return (c >= 0 ? side + (front - side) * c : side + (back - side) * -c) * deg; };
  for (let j = 0; j <= V; j++) {
    const th = (j / V) * Math.PI * 2, lo = line(th);
    for (let i = 0; i <= U; i++) {
      const ph = Math.PI / 2 - (i / U) * (Math.PI / 2 - lo); // crown → hairline
      const p = sc(onCap(th, ph, 1.0)); pos.push(p.x, p.y, p.z); uv.push(i / U, (j / V) * 8);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // normals out of the head (probe a vertex halfway down the back)
  const k = Math.floor(V / 2) * (U + 1) + Math.floor(U / 2), n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, k);
  const p = new THREE.Vector3().fromBufferAttribute(g.attributes.position, k);
  if (n.dot(p.sub(new THREE.Vector3(0, 1.45, 0))) < 0) { for (let q = 0; q < idx.length; q += 3) { const t = idx[q + 1]; idx[q + 1] = idx[q + 2]; idx[q + 2] = t; } g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

/**
 * Build the hair geometry. o = T.faces.elder.hair, hs = head scale.
 * Returns { inner, crown, sway: [{ geo, pivot }] }: inner (dark layer + cap), crown (outer clumps that stay put:
 * fringe, ahoge), and outer groups that sway, each with its pivot (bind pose, scaled with the head).
 */
export function buildHair(o, hs) {
  const rnd = rng(o.seed);
  const sc = (v) => new THREE.Vector3(v.x * hs, HEAD_BONE_Y + (v.y - HEAD_BONE_Y) * hs, 0.004 + (v.z - 0.004) * hs);
  const centre = sc(new THREE.Vector3(0, 1.45, -0.015));
  const inner = [hairCap(sc, o.hairline)], crown = [];
  const groups = { L: [], R: [], b0: [], b1: [], b2: [], b3: [] };
  const route = (th) => (Math.abs(th) < o.frontMax * deg ? 'front' : 'back');
  const backGroup = (th) => { const a = ((th / deg) + 360) % 360; return a < 150 ? 'b0' : a < 180 ? 'b1' : a < 210 ? 'b2' : 'b3'; };
  const sub = () => Math.round(rnd.R(o.sub[0] - 0.49, o.sub[1] + 0.49)); // even odds for each count

  // inner layer: evenly round the head (not over the face), tight to the skull, darker
  for (let i = 0; i < o.inner.n; i++) {
    const th = (o.faceGap + (360 - 2 * o.faceGap) * (i + rnd.R(0.2, 0.8)) / o.inner.n) * deg; const t = th > Math.PI ? th - 2 * Math.PI : th;
    const r = route(t), path = clumpPath(t, rnd.R(...o.inner.ph) * deg, 1 + rnd.R(...o.inner.lift), r, rnd.R(...(r === 'front' ? o.frame.len : o.inner.len)), rnd, o);
    inner.push(...clump(path, rnd.R(...o.inner.w), 2, rnd, sc, centre, { rad: 6, curl: 0.2 }));
  }
  // outer layer: fuller clumps, more volume off the skull, sorted into sway groups
  for (let i = 0; i < o.outer.n; i++) {
    const th = (o.faceGap + (360 - 2 * o.faceGap) * (i + rnd.R(0, 1)) / o.outer.n) * deg; const t = th > Math.PI ? th - 2 * Math.PI : th;
    const r = route(t), path = clumpPath(t, rnd.R(...o.outer.ph) * deg, 1 + rnd.R(...o.outer.lift), r, rnd.R(...(r === 'front' ? o.frame.len : o.outer.len)), rnd, o);
    const g = clump(path, rnd.R(...o.outer.w), sub(), rnd, sc, centre);
    (r === 'front' ? groups[t > 0 ? 'L' : 'R'] : groups[backGroup(t)]).push(...g);
  }
  // face-framing locks from the temples, in front of the shoulders
  for (let i = 0; i < o.frame.n; i++) {
    const s = i % 2 ? 1 : -1, t = s * rnd.R(...o.frame.th) * deg;
    const path = clumpPath(t, rnd.R(...o.frame.ph) * deg, 1 + rnd.R(...o.outer.lift), 'front', rnd.R(...o.frame.len), rnd, o);
    groups[s > 0 ? 'L' : 'R'].push(...clump(path, rnd.R(...o.frame.w), sub(), rnd, sc, centre));
  }
  // fringe: evenly across the forehead, rooted back on the crown, tips stopping above the eyes
  for (let i = 0; i < o.bangs.n; i++) {
    const t = (-o.bangs.span + 2 * o.bangs.span * (i + rnd.R(0.15, 0.85)) / o.bangs.n) * deg;
    const path = clumpPath(t, rnd.R(...o.bangs.ph) * deg, 1 + rnd.R(...o.bangs.lift), 'bang', 0, rnd, o);
    if (path.length > 2) crown.push(...clump(path, rnd.R(...o.bangs.w), sub(), rnd, sc, centre, { rad: 8, curl: 0.35 }));
  }
  // ahoge: one strand springing up from the crown and arcing forward
  if (o.ahoge) {
    const a = o.ahoge, pts = [new THREE.Vector3(0.006, 1.6, -0.02), new THREE.Vector3(0.01, 1.6 + a.h * 0.6, -0.005), new THREE.Vector3(0.018, 1.6 + a.h, 0.03), new THREE.Vector3(0.026, 1.6 + a.h * 0.75, 0.06)];
    crown.push(lock(pts.map(sc), taper(a.w, 0.0004, 0.35, 1.2), taper(a.w * 0.3, 0.0004, 0.2, 1.2), { out: new THREE.Vector3(1, 0, 0), tub: 24, rad: 8, curl: 0.2 }));
  }
  const nape = sc(new THREE.Vector3(0, 1.47, -0.11)), temple = (s) => sc(new THREE.Vector3(s * 0.09, 1.47, 0.01));
  const sway = Object.entries(groups).filter(([, g]) => g.length).map(([k, g]) => ({ key: k, geo: mergeGeometries(g), pivot: (k === 'L' ? temple(1) : k === 'R' ? temple(-1) : nape).toArray() }));
  return { inner: mergeGeometries(inner), crown: mergeGeometries(crown), sway };
}
