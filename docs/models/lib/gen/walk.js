// Walk-in check for buildings. Proves that a person of the game's size can walk in from outside and reach every room.
// The building's parts are cut into vertical columns (T.walk.cell metres wide). Each column gets the exact solid spans
// of every part it passes through (all shapes are convex, so a line through one gives one span). A body can stand on top
// of a span when there is bodyHeight of clear air above it and nothing within bodyRadius blocks it between knee
// (stepUp) and head height. Standing spots link to their four neighbours when the step between them is at most stepUp
// (the game's walking rule). Everything reachable from the open ground around the building counts as reachable.
// It also returns colliders: the box-like solid parts, for a game that wants simple collision.
import * as THREE from '../three.js';
import { shape } from './shapes.js';
import { matrixOf } from './merge.js';
import { T } from './tuning.js';

const W = T.walk;
function worldPlanes(p) {
  const g = shape(p.shape), m = matrixOf(p), nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3();
  const planes = g.planes.map(([a, b, c, d]) => {
    const n = new THREE.Vector3(a, b, c), pt = n.clone().multiplyScalar(-d).applyMatrix4(m);
    n.applyMatrix3(nm).normalize(); return [n.x, n.y, n.z, -n.dot(pt)];
  });
  const box = new THREE.Box3();
  for (let i = 0; i < g.pos.length; i += 3) box.expandByPoint(v.fromArray(g.pos, i).applyMatrix4(m));
  return { planes, box };
}
// The span [lo, hi] of a convex part along the vertical line through (x, z), or null.
function span({ planes }, x, z) {
  let lo = -Infinity, hi = Infinity;
  for (const [a, b, c, d] of planes) {
    const rhs = -(d + a * x + c * z);
    if (Math.abs(b) < 1e-7) { if (rhs < -1e-6) return null; continue; }
    if (b > 0) hi = Math.min(hi, rhs / b); else lo = Math.max(lo, rhs / b);
    if (lo > hi) return null;
  }
  return lo <= hi ? [lo, hi] : null;
}

export function walkCheck(parts, rooms = []) {
  const P = parts.filter((p) => !p.noWalk).map(worldPlanes);
  const all = new THREE.Box3(); P.forEach((q) => all.union(q.box));
  const cs = W.cell, x0 = all.min.x - W.margin, z0 = all.min.z - W.margin;
  const nx = Math.ceil((all.max.x + W.margin - x0) / cs), nz = Math.ceil((all.max.z + W.margin - z0) / cs);
  const cols = Array.from({ length: nx * nz }, () => [[-1, 0]]); // open ground at y = 0 everywhere
  for (const q of P) {
    const i0 = Math.max(0, Math.floor((q.box.min.x - x0) / cs)), i1 = Math.min(nx - 1, Math.ceil((q.box.max.x - x0) / cs));
    const k0 = Math.max(0, Math.floor((q.box.min.z - z0) / cs)), k1 = Math.min(nz - 1, Math.ceil((q.box.max.z - z0) / cs));
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const s = span(q, x0 + (i + 0.5) * cs, z0 + (k + 0.5) * cs);
      if (s && s[1] - s[0] > 1e-4) cols[i * nz + k].push(s);
    }
  }
  // Merge spans per column (gaps under 2 cm close).
  for (let c = 0; c < cols.length; c++) {
    const s = cols[c].sort((a, b) => a[0] - b[0]), m = [];
    for (const v of s) { const l = m[m.length - 1]; if (l && v[0] <= l[1] + 0.02) l[1] = Math.max(l[1], v[1]); else m.push([...v]); }
    cols[c] = m;
  }
  // Standing spots: top of a span with bodyHeight of air above it.
  const nodes = [], at = Array.from({ length: nx * nz }, () => []);
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const s = cols[i * nz + k];
    for (let j = 0; j < s.length; j++) {
      const y = s[j][1], above = j + 1 < s.length ? s[j + 1][0] : Infinity;
      if (above - y >= W.bodyHeight) { at[i * nz + k].push(nodes.length); nodes.push({ i, k, y }); }
    }
  }
  // Body radius: nothing in neighbouring columns between knee and head.
  const rc = Math.ceil(W.bodyRadius / cs), offs = [];
  for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) if (Math.hypot(a, b) * cs <= W.bodyRadius + 1e-6) offs.push([a, b]);
  const clear = nodes.map(({ i, k, y }) => offs.every(([a, b]) => {
    const ii = i + a, kk = k + b; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) return true;
    return cols[ii * nz + kk].every(([lo, hi]) => hi <= y + W.stepUp || lo >= y + W.bodyHeight);
  }));
  // Flood from the open ground at the edge of the grid.
  const seen = new Uint8Array(nodes.length), queue = [];
  nodes.forEach((n, id) => { if (clear[id] && (n.i === 0 || n.k === 0 || n.i === nx - 1 || n.k === nz - 1) && Math.abs(n.y) < 0.01) { seen[id] = 1; queue.push(id); } });
  while (queue.length) {
    const id = queue.pop(), n = nodes[id];
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = n.i + a, kk = n.k + b; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      for (const j of at[ii * nz + kk]) if (!seen[j] && clear[j] && Math.abs(nodes[j].y - n.y) <= W.stepUp) { seen[j] = 1; queue.push(j); }
    }
  }
  if (process.env.WALKDBG) for (const ly of process.env.WALKDBG.split(',').map(Number)) {
    console.log(`level ${ly}: # wall, . standable not reached, o reached, space nothing`);
    for (let k = nz - 1; k >= 0; k--) { let line = ''; for (let i = 0; i < nx; i++) { const ids = at[i * nz + k].filter((id) => Math.abs(nodes[id].y - ly) < 0.15); const solid = cols[i * nz + k].some(([lo, hi]) => lo < ly + 1.0 && hi > ly + 0.45);
      line += ids.some((id) => seen[id]) ? 'o' : ids.some((id) => clear[id]) ? '.' : solid ? '#' : ids.length ? ',' : ' '; } console.log(line); }
  }
  if (process.env.WALKCOL) { const xx = +process.env.WALKCOL, i = Math.round((xx - x0) / cs - 0.5);
    for (let k = 0; k < nz; k++) console.log((z0 + (k + 0.5) * cs).toFixed(2), at[i * nz + k].map((id) => `${nodes[id].y.toFixed(2)}${clear[id] ? (seen[id] ? 'R' : 'c') : 'x'}`).join(' '), '|', cols[i * nz + k].map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}`).join(' ')); }
  if (process.env.WALKROW) { const zz = +process.env.WALKROW, k = Math.round((zz - z0) / cs - 0.5);
    for (let i = 0; i < nx; i++) console.log((x0 + (i + 0.5) * cs).toFixed(2), at[i * nz + k].map((id) => `${nodes[id].y.toFixed(2)}${clear[id] ? (seen[id] ? 'R' : 'c') : 'x'}`).join(' '), '|', cols[i * nz + k].map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}`).join(' ')); }
  // Rooms: share of standable floor near the room's floor height that is reachable.
  const res = rooms.map((rm) => {
    let can = 0, got = 0;
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const x = x0 + (i + 0.5) * cs, z = z0 + (k + 0.5) * cs;
      if (x < rm.x0 || x > rm.x1 || z < rm.z0 || z > rm.z1) continue;
      for (const id of at[i * nz + k]) if (clear[id] && Math.abs(nodes[id].y - rm.y) < 0.12) { can++; if (seen[id]) got++; }
    }
    const reach = can ? got / can : 0;
    return { name: rm.name, storey: rm.storey ?? 0, y: +rm.y.toFixed(2), area: +(got * cs * cs).toFixed(1), reach: +reach.toFixed(2), ok: reach >= W.roomReach && got >= 6 };
  });
  return { rooms: res, ok: res.every((r) => r.ok), reachableArea: +(seen.reduce((s, v) => s + v, 0) * cs * cs).toFixed(1) };
}

// Box-like solid parts as simple colliders: [cx, cy, cz, sx, sy, sz, rotY] (metres). Ramps and other shapes use their bounds.
export function colliders(parts) {
  const out = [];
  for (const p of parts) {
    if (p.noWalk || (p.slot && p.slot !== 'surface' && !p.solid)) continue;
    if (Math.max(...p.size) < W.colliderMin) continue;
    const r = p.rot ?? [0, 0, 0];
    if (p.shape === 'box' && Math.abs(r[0]) < 1e-3 && Math.abs(r[2]) < 1e-3) out.push([...p.at, ...p.size, r[1]].map((v) => +v.toFixed(3)));
    else if (p.shape === 'box' || p.shape === 'ramp') {
      const b = worldPlanes(p).box, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
      out.push([c.x, c.y, c.z, s.x, s.y, s.z, 0].map((v) => +v.toFixed(3)));
    }
  }
  return out;
}
