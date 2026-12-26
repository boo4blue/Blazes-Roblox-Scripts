// Walk-in building generator. A building is a box of storeys on a plinth, front door on the +X face, centred on the origin.
// Plan of every storey: a hall strip along the -Z wall holds the stairs (multi-storey buildings), and the rest is cut along
// X into columns of rooms; a column can be split in two rows. Every room gets a doorway, so all rooms link up:
//   - with a hall: each column's first row opens onto the hall; the second row opens into the first;
//   - without a hall: neighbouring columns open into each other along the first row.
// Stairs alternate between two footprints (A climbs +X, B climbs -X) so flights never stack; each upper floor has a hole
// over the flight below it, fenced with a rail. Rooms are furnished along their walls, clear of doorways, then in the middle.
// Returns { parts, rooms, doors } for build.js (walk.js proves every room can be walked into from outside).
import * as THREE from '../three.js';
import { box, wedge, pyr, dome, oct, frust, cyl, cone, ball, gem, disc, glow, wet, leafy, mix } from './kit.js';
import { shape } from './shapes.js';
import { matrixOf } from './merge.js';
import { place } from './furn.js';
import { T } from './tuning.js';

const WK = T.walk, BASE = 0.15, EXT = 0.25, INT = 0.15;
// ---------- small geometry helpers ----------
// A wall along X (z fixed) or along Z (x fixed) from a0 to a1, bottom y0, height h, with rectangular holes
// [{ c, w, b, h }] (centre along the wall, width, bottom above y0, height). Returns boxes.
export function holedWall(axis, fixed, a0, a1, y0, h, t, holes, color) {
  const out = [], hs = holes.filter((o) => o.c - o.w / 2 < a1 && o.c + o.w / 2 > a0).sort((p, q) => p.c - q.c);
  const B = (s0, s1, yb, yh) => { if (s1 - s0 < 0.01 || yh < 0.01) return; const c = (s0 + s1) / 2, L = s1 - s0;
    out.push(axis === 'x' ? box(color, [c, yb + yh / 2, fixed], [L, yh, t]) : box(color, [fixed, yb + yh / 2, c], [t, yh, L])); };
  let s = a0;
  for (const o of hs) {
    const l = Math.max(a0, o.c - o.w / 2), r = Math.min(a1, o.c + o.w / 2);
    B(s, l, y0, h); B(l, r, y0, o.b); B(l, r, y0 + o.b + o.h, h - o.b - o.h); s = r;
  }
  B(s, a1, y0, h);
  return out;
}
// A slab between y0 and y1 over rect r minus hole rects. Returns boxes.
export function holedSlab(c, r, y0, y1, holes = []) {
  let rects = [r];
  for (const h of holes) rects = rects.flatMap((q) => {
    if (h.x1 <= q.x0 || h.x0 >= q.x1 || h.z1 <= q.z0 || h.z0 >= q.z1) return [q];
    const o = [];
    if (h.x0 > q.x0) o.push({ ...q, x1: h.x0 }); if (h.x1 < q.x1) o.push({ ...q, x0: h.x1 });
    const mx0 = Math.max(q.x0, h.x0), mx1 = Math.min(q.x1, h.x1);
    if (h.z0 > q.z0) o.push({ x0: mx0, x1: mx1, z0: q.z0, z1: h.z0 }); if (h.z1 < q.z1) o.push({ x0: mx0, x1: mx1, z0: h.z1, z1: q.z1 });
    return o;
  });
  return rects.filter((q) => q.x1 - q.x0 > 0.01 && q.z1 - q.z0 > 0.01).map((q) => box(c, [(q.x0 + q.x1) / 2, (y0 + y1) / 2, (q.z0 + q.z1) / 2], [q.x1 - q.x0, y1 - y0, q.z1 - q.z0]));
}
// Axis-aligned bounds of a part list (exact, from the shapes' corners).
const _v = new THREE.Vector3();
export function bounds(parts) {
  const b = new THREE.Box3();
  for (const p of parts.flat(Infinity)) { if (!p) continue; const g = shape(p.shape), m = matrixOf(p); for (let i = 0; i < g.pos.length; i += 3) b.expandByPoint(_v.fromArray(g.pos, i).applyMatrix4(m)); }
  return b;
}

// ---------- furnishing ----------
// items: [{ fn, wall?: true (default) | 'centre', n?: count }]. Pieces face into the room. Returns parts.
const OV = (a, b, m) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
export function furnish(room, items, r, keepOut) {
  const out = [], taken = [...keepOut];
  // Where a piece goes against each wall (s = position along the wall), turned to face into the room.
  const walls = [
    { rot: 0, s0: room.z0, s1: room.z1, xz: (s, b, m) => [room.x0 + 0.02 - b.min.x, s - m] },
    { rot: Math.PI, s0: room.z0, s1: room.z1, xz: (s, b, m) => [room.x1 - 0.02 + b.min.x, s + m] },
    { rot: -Math.PI / 2, s0: room.x0, s1: room.x1, xz: (s, b, m) => [s + m, room.z0 + 0.02 - b.min.x] },
    { rot: Math.PI / 2, s0: room.x0, s1: room.x1, xz: (s, b, m) => [s - m, room.z1 - 0.02 + b.min.x] },
  ];
  // Footprint (in room x/z) of a piece turned by rot and placed at (x, z).
  const foot = (b, rot, x, z) => {
    const pts = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.min.x, b.max.z], [b.max.x, b.max.z]].map(([px, pz]) => [x + px * Math.cos(rot) + pz * Math.sin(rot), z - px * Math.sin(rot) + pz * Math.cos(rot)]);
    return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
  };
  const inside = (f) => f.x0 >= room.x0 - 1e-3 && f.x1 <= room.x1 + 1e-3 && f.z0 >= room.z0 - 1e-3 && f.z1 <= room.z1 + 1e-3;
  for (const it of items) for (let k = 0; k < (it.n ?? 1); k++) {
    const parts = it.fn(r), b = bounds(parts);
    let done = false;
    if (it.wall === 'centre') {
      const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
      for (const [dx, dz] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [1.2, 0], [-1.2, 0], [0.6, 0.6], [-0.6, -0.6]]) {
        const rot = it.rot ?? 0, x = cx + dx - (b.min.x + b.max.x) / 2, z = cz + dz - (b.min.z + b.max.z) / 2, f = foot(b, rot, x, z);
        if (!inside(f) || taken.some((q) => OV(f, q, it.gap ?? 0.75))) continue;
        out.push(place(parts, x, room.y, z, rot)); if (!it.flat) taken.push(f); done = true; break;
      }
      continue;
    }
    const order = [...walls].sort(() => r() - 0.5);
    for (const w of order) {
      if (done) break;
      const len = w.s1 - w.s0, steps = Math.max(1, Math.floor(len / 0.15)), st0 = Math.floor(r() * steps);
      for (let q = 0; q < steps && !done; q++) {
        const s = w.s0 + ((st0 + q) % steps + 0.5) * (len / steps);
        const [x, z] = w.xz(s, b, (b.min.z + b.max.z) / 2);
        const f = foot(b, w.rot, x, z);
        if (!inside(f) || taken.some((qq) => OV(f, qq, 0.04))) continue;
        out.push(place(parts, x, room.y, z, w.rot)); taken.push(f); done = true;
      }
    }
  }
  return out;
}

// ---------- the building ----------
// spec: { w, d, floors, storey, hall (bool), plans: [ [col, ...] per floor ], style, roof, extras(ctx) }
// col: { frac, rooms: [{ name, type, frac? }] (one or two rows), front?: door on +X wall }
export function building(spec, FURN, r) {
  const { w, d, floors = 1, style: S } = spec, storey = spec.storey ?? WK.storey, slab = WK.slab;
  const hall = floors > 1 || spec.hall, X0 = -w / 2, X1 = w / 2, Z0 = -d / 2, Z1 = d / 2;
  const n = Math.ceil(storey / 0.27), rise = storey / n, run = WK.stairRun, L = n * run, SW = WK.stairWidth;
  const zs0 = Z0 + EXT / 2, zs1 = zs0 + SW, zh = zs1 + 1.3, xs = X0 + EXT + 1.0, gap = 0.7; // 1 m landing before the first flight
  const FA = { x0: xs, x1: xs + L, dir: 1 }, FB = { x0: xs + L + gap, x1: xs + 2 * L + gap, dir: -1 };
  if (floors > 2 && FB.x1 > X1 - 1.3) throw new Error(`too short (${w} m) for switchback stairs`);
  if (hall && FA.x1 > X1 - 1.3) throw new Error(`too short (${w} m) for stairs`);
  const out = [], rooms = [], doors = [], yOf = (f) => BASE + f * storey;
  const D = WK.doorWidth, DH = WK.doorHeight, wh = storey - slab;
  // Plinth and ground floor.
  out.push(box(S.base, [0, (BASE - 0.06) / 2, 0], [w + 0.5, BASE + 0.02, d + 0.5]));
  out.push(box(S.floor, [0, BASE - 0.02, 0], [w - EXT, 0.04, d - EXT]));
  const flightOf = (f) => (f % 2 === 0 ? FA : FB);
  for (let f = 0; f < floors; f++) {
    const y = yOf(f), plan = spec.plans[Math.min(f, spec.plans.length - 1)];
    // Floor slab with the hole over the flight coming up from below.
    if (f > 0) {
      const fl = flightOf(f - 1), hole = fl.dir > 0 ? { x0: fl.x0 - 0.02, x1: fl.x1 - run, z0: zs0 - 0.2, z1: zs1 } : { x0: fl.x0 + run, x1: fl.x1 + 0.02, z0: zs0 - 0.2, z1: zs1 };
      out.push(...holedSlab(S.ceil, { x0: X0 + EXT / 2, x1: X1 - EXT / 2, z0: Z0 + EXT / 2, z1: Z1 - EXT / 2 }, y - slab, y - 0.02, [hole]));
      out.push(...holedSlab(S.floor, { x0: X0 + EXT / 2, x1: X1 - EXT / 2, z0: Z0 + EXT / 2, z1: Z1 - EXT / 2 }, y - 0.02, y, [hole]));
      // Rail round the hole (not on the arrival side).
      const ry = y + 0.95, rc = S.rail;
      out.push(box(rc, [(hole.x0 + hole.x1) / 2, ry, zs1 + 0.03], [hole.x1 - hole.x0 + 0.06, 0.06, 0.06]));
      for (let x = hole.x0; x <= hole.x1 + 1e-6; x += (hole.x1 - hole.x0) / Math.max(1, Math.round((hole.x1 - hole.x0) / 0.5))) out.push(box(rc, [x, y + 0.47, zs1 + 0.03], [0.05, 0.96, 0.05]));
      const endX = fl.dir > 0 ? hole.x0 : hole.x1;
      out.push(box(rc, [endX, ry, (zs0 + zs1) / 2], [0.06, 0.06, zs1 - zs0 + 0.06]), box(rc, [endX, y + 0.47, (zs0 + zs1) / 2], [0.05, 0.96, 0.05]));
    }
    // Stairs up from this floor.
    if (f < floors - 1) {
      const fl = flightOf(f);
      for (let i = 0; i < n; i++) {
        const x = fl.dir > 0 ? fl.x0 + run * (i + 0.5) : fl.x1 - run * (i + 0.5);
        out.push(box(S.stair, [x, y + (rise * (i + 1)) / 2, (zs0 + zs1) / 2], [run + 0.01, rise * (i + 1), SW]));
        out.push(box(mix(S.stair, '#000000', 0.18), [x + (fl.dir > 0 ? run / 2 - 0.03 : -run / 2 + 0.03), y + rise * (i + 1) - 0.02, (zs0 + zs1) / 2], [0.06, 0.04, SW + 0.02]));
        if (i >= 3) out.push(box(S.rail, [x, y + rise * (i + 1) + 0.47, zs1 - 0.04], [0.05, 0.96, 0.05]));
      }
      // Banister along the open side, from the fourth step to the top.
      const a = 3, xa = fl.dir > 0 ? fl.x0 + run * (a + 0.5) : fl.x1 - run * (a + 0.5), xb = fl.dir > 0 ? fl.x1 - run * 0.5 : fl.x0 + run * 0.5;
      const ya = y + rise * (a + 1) + 0.95, yb = y + storey + 0.95, len = Math.hypot(xb - xa, yb - ya);
      out.push({ ...box(S.rail, [(xa + xb) / 2, (ya + yb) / 2, zs1 - 0.04], [len + 0.05, 0.06, 0.07]), rot: [0, 0, Math.atan2(yb - ya, xb - xa)] });
    }
    // Rooms: hall strip plus columns.
    const zr0 = hall ? zh : Z0 + EXT / 2, zr1 = Z1 - EXT / 2, xr0 = X0 + EXT / 2, xr1 = X1 - EXT / 2;
    const wallsInt = [], extHoles = { '+x': [], '-x': [], '+z': [], '-z': [] }, floorRooms = [];
    if (hall) {
      wallsInt.push({ axis: 'x', fixed: zh, a0: xr0, a1: xr1, holes: [] });
      floorRooms.push({ name: f === 0 ? 'Entrance Hall' : `Landing ${f}`, type: 'hall', x0: xr0, x1: xr1, z0: zs0, z1: zh - INT / 2, storey: f, y, keep: [] });
      if (f === 0) { const c = (zs1 + zh) / 2; extHoles['+x'].push({ c, w: Math.min(D, zh - zs1 - 0.1), b: 0, h: DH, door: true }); doors.push({ at: [X1, y, c], facing: '+X', width: Math.min(D, zh - zs1 - 0.1), main: true }); }
    }
    const fr = plan.reduce((s, c) => s + c.frac, 0);
    let x = xr0;
    plan.forEach((col, ci) => {
      const cx0 = x, cx1 = ci === plan.length - 1 ? xr1 : x + ((xr1 - xr0) * col.frac) / fr; x = cx1;
      if (ci < plan.length - 1) wallsInt.push({ axis: 'z', fixed: cx1, a0: zr0, a1: zr1, holes: [] });
      const rws = col.rooms, rf = rws.reduce((s, q) => s + (q.frac ?? 1), 0);
      let z = zr0;
      rws.forEach((rm, ri) => {
        const z0 = z, z1 = ri === rws.length - 1 ? zr1 : z + ((zr1 - zr0) * (rm.frac ?? 1)) / rf; z = z1;
        const room = { name: rm.name, type: rm.type, x0: cx0 + (ci > 0 ? INT / 2 : 0), x1: cx1 - (ci < plan.length - 1 ? INT / 2 : 0), z0: z0 + (ri > 0 || hall ? INT / 2 : 0), z1: z1 - (ri < rws.length - 1 ? INT / 2 : 0), storey: f, y, keep: [], col: ci, row: ri };
        floorRooms.push(room);
        if (ri < rws.length - 1) wallsInt.push({ axis: 'x', fixed: z1, a0: cx0, a1: cx1, holes: [{ c: (cx0 + cx1) / 2, w: 1.1, b: 0, h: DH }] });
      });
    });
    // Doorways. Hall: each column's first row onto the hall. No hall: neighbouring columns join along the first row.
    const cols = plan.length;
    for (let ci = 0; ci < cols; ci++) {
      const r0 = floorRooms.find((q) => q.col === ci && q.row === 0);
      if (hall) { const c = (r0.x0 + r0.x1) / 2 + (r0.x1 - r0.x0 > 3.4 ? (r() - 0.5) * 0.8 : 0); wallsInt[0].holes.push({ c, w: 1.1, b: 0, h: DH }); }
      if (!hall && ci < cols - 1) { const wl = wallsInt.find((q) => q.axis === 'z' && Math.abs(q.fixed - (r0.x1 + INT / 2)) < 1e-6); wl.holes.push({ c: (r0.z0 + r0.z1) / 2, w: 1.1, b: 0, h: DH }); }
      if ((plan[ci].front || (!hall && ci === cols - 1)) && f === 0) { const c = (r0.z0 + r0.z1) / 2; extHoles['+x'].push({ c, w: D, b: 0, h: DH, door: true }); doors.push({ at: [X1, y, c], facing: '+X', width: D, main: !hall }); }
    }
    // Keep doorways clear inside rooms (1.1 m deep) when furnishing.
    const keepAt = (axis, fixed, c, w) => (axis === 'x' ? { x0: c - w / 2 - 0.35, x1: c + w / 2 + 0.35, z0: fixed - 1.1, z1: fixed + 1.1 } : { x0: fixed - 1.1, x1: fixed + 1.1, z0: c - w / 2 - 0.35, z1: c + w / 2 + 0.35 });
    const keeps = [...wallsInt.flatMap((wl) => wl.holes.map((h) => keepAt(wl.axis, wl.fixed, h.c, h.w))), ...extHoles['+x'].map((h) => keepAt('z', X1, h.c, h.w))];
    // Stairs and holes count as taken space in the hall.
    keeps.push({ x0: FA.x0 - 1.2, x1: FA.x1 + 0.3, z0: zs0 - 1, z1: zs1 + 0.2 }); if (floors > 2) keeps.push({ x0: FB.x0 - 0.3, x1: FB.x1 + 1.2, z0: zs0 - 1, z1: zs1 + 0.2 });
    // Windows on outside walls, per room, away from doors and corners.
    for (const rm of floorRooms) {
      const faces = [];
      if (rm.x1 >= xr1 - 0.01) faces.push(['+x', rm.z0, rm.z1]); if (rm.x0 <= xr0 + 0.01) faces.push(['-x', rm.z0, rm.z1]);
      if (rm.z1 >= zr1 - 0.01) faces.push(['+z', rm.x0, rm.x1]); if (rm.z0 <= Z0 + EXT / 2 + 0.01 && rm.type !== 'hall') faces.push(['-z', rm.x0, rm.x1]);
      for (const [fc, a0, a1] of faces) {
        const len = a1 - a0 - 1.0, nW = Math.max(0, Math.floor(len / (S.winGap ?? 2.4)) + (len > 1.2 ? 1 : 0));
        for (let i = 0; i < nW; i++) {
          const c = a0 + 0.5 + (len * (i + 0.5)) / nW, ww = S.winW ?? 1.0;
          if (extHoles[fc].some((h) => Math.abs(h.c - c) < (h.w + ww) / 2 + 0.25)) continue;
          extHoles[fc].push({ c, w: ww, b: S.sill ?? 0.9, h: S.winH ?? 1.3, room: rm.name });
        }
      }
    }
    // Build interior walls, outside walls (with trims), windows and doors.
    for (const wl of wallsInt) out.push(...holedWall(wl.axis, wl.fixed, wl.a0, wl.a1, y, wh, INT, wl.holes, S.inner));
    const extC = (f === 0 && S.wall0) ? S.wall0 : S.wall;
    out.push(...holedWall('z', X1 - EXT / 2, Z0, Z1, y, storey, EXT, extHoles['+x'], extC), ...holedWall('z', X0 + EXT / 2, Z0, Z1, y, storey, EXT, extHoles['-x'], extC));
    out.push(...holedWall('x', Z1 - EXT / 2, X0 + EXT, X1 - EXT, y, storey, EXT, extHoles['+z'], extC), ...holedWall('x', Z0 + EXT / 2, X0 + EXT, X1 - EXT, y, storey, EXT, extHoles['-z'], extC));
    // Door frames and windows (glass panes, frames, sills, shutters/flower boxes) on all faces.
    for (const [fc, list] of Object.entries(extHoles)) for (const h of list) out.push(...opening(fc, h, y, S, X1, Z1, r, f));
    for (const wl of wallsInt) for (const h of wl.holes) out.push(...doorFrame(wl.axis, wl.fixed, h, y, S.trim, INT));
    // Storey band outside.
    if (f > 0 && S.band) out.push(...band(S.band, w, d, y - slab / 2));
    // Furnish.
    for (const rm of floorRooms) {
      const list = FURN[rm.type]; if (!list) continue;
      const keepOut = keeps.filter((k) => OV(k, rm, 0));
      let items = list(rm, r); const area = (rm.x1 - rm.x0) * (rm.z1 - rm.z0);
      if (area > 30) items = [...items, ...items.filter((i) => i.wall !== 'centre' && !i.flat)];
      items = items.map((i) => (i.wall === 'centre' && !i.flat ? { ...i, n: Math.max(i.n ?? 1, Math.floor(area / 22)) } : i));
      out.push(furnish(rm, items, r, keepOut));
    }
    // Ceiling light per room (hangs from the slab above).
    for (const rm of floorRooms) if ((rm.x1 - rm.x0) * (rm.z1 - rm.z0) > 6) {
      const cx = (rm.x0 + rm.x1) / 2, cz = rm.type === 'hall' ? (zs1 + zh) / 2 : (rm.z0 + rm.z1) / 2, top = y + wh;
      out.push(cyl(S.trim, [cx, top - 0.2, cz], [0.03, 0.4, 0.03]), glow(ball(S.light ?? '#ffe8a8', [cx, top - 0.45, cz], [0.22, 0.18, 0.22])));
    }
    rooms.push(...floorRooms.map((q) => ({ name: q.name, storey: q.storey, y: q.y, x0: q.x0 + 0.2, x1: q.x1 - 0.2, z0: q.z0 + 0.2, z1: q.z1 - 0.2 })));
  }
  // Ceiling over the top storey, roof and extras.
  const top = yOf(floors);
  out.push(box(S.ceil, [0, top - slab / 2, 0], [w, slab, d]));
  out.push(...roof(spec.roof ?? S.roof, w, d, top, S, r));
  if (spec.extras) out.push(spec.extras({ w, d, top, floors, storey, X1, Z1, yOf, S, r, base: BASE, roof: spec.roof ?? S.roof }));
  return { parts: out, rooms, doors };
}

function opening(fc, h, y, S, X1, Z1, r, f) {
  const out = [], axis = fc.endsWith('x') ? 'z' : 'x', sgn = fc[0] === '+' ? 1 : -1, wallAt = (fc.endsWith('x') ? X1 : Z1) * sgn - sgn * EXT / 2, outer = wallAt + sgn * EXT / 2;
  const P = (along, yy, out_, size) => (axis === 'z' ? [out_, yy, along] : [along, yy, out_]), SZ = (a, hh, t) => (axis === 'z' ? [t, hh, a] : [a, hh, t]);
  const tc = S.trim;
  if (h.door) {
    out.push(...doorFrame(axis, wallAt, h, y, tc, EXT + 0.06));
    // An open door leaf against the inside wall, and a lamp and canopy outside.
    out.push(box(S.door, P(h.c - h.w / 2 - 0.45, y + h.h / 2, wallAt - sgn * (EXT / 2 + 0.03)), SZ(0.9, h.h - 0.05, 0.05)));
    out.push(glow(box(S.lamp ?? '#ffd98a', P(h.c + h.w / 2 + 0.3, y + 2.1, outer + sgn * 0.06), SZ(0.14, 0.22, 0.12))));
    out.push(box(S.trim, P(h.c + h.w / 2 + 0.3, y + 1.94, outer + sgn * 0.04), SZ(0.16, 0.06, 0.08)));
    if (S.canopy) out.push({ ...box(S.canopy, P(h.c, y + h.h + 0.35, outer + sgn * 0.45), SZ(h.w + 0.8, 0.08, 0.95)), rot: axis === 'z' ? [0, 0, -sgn * 0.18] : [sgn * 0.18, 0, 0] });
    return out;
  }
  const yb = y + h.b;
  out.push(wet(box(S.glass, P(h.c, yb + h.h / 2, wallAt), SZ(h.w, h.h, 0.04))));
  out.push(box(tc, P(h.c, yb - 0.04, wallAt + sgn * 0.06), SZ(h.w + 0.2, 0.08, EXT + 0.12)), box(tc, P(h.c, yb + h.h + 0.04, wallAt), SZ(h.w + 0.16, 0.08, EXT + 0.04)));
  for (const s of [-1, 1]) out.push(box(tc, P(h.c + s * (h.w / 2 + 0.04), yb + h.h / 2, wallAt), SZ(0.08, h.h + 0.16, EXT + 0.04)));
  out.push(box(tc, P(h.c, yb + h.h / 2, wallAt), SZ(0.05, h.h, 0.06)), box(tc, P(h.c, yb + h.h * 0.55, wallAt), SZ(h.w, 0.05, 0.06)));
  if (S.shutter) for (const s of [-1, 1]) out.push(box(S.shutter, P(h.c + s * (h.w / 2 + 0.34), yb + h.h / 2, outer + sgn * 0.03), SZ(0.5, h.h, 0.04)));
  if (S.flowers && f === 0) out.push(box(S.shutter ?? tc, P(h.c, yb - 0.12, outer + sgn * 0.12), SZ(h.w, 0.18, 0.2)), ...[-0.3, 0, 0.3].map((t) => leafy(ball(S.flowers, P(h.c + t * h.w, yb + 0.02, outer + sgn * 0.12), SZ(0.28, 0.18, 0.16)))));
  return out;
}
function doorFrame(axis, fixed, h, y, c, t) {
  const P = (a, yy) => (axis === 'z' ? [fixed, yy, a] : [a, yy, fixed]), SZ = (a, hh) => (axis === 'z' ? [t, hh, a] : [a, hh, t]);
  return [box(c, P(h.c - h.w / 2 - 0.04, y + h.h / 2), SZ(0.08, h.h)), box(c, P(h.c + h.w / 2 + 0.04, y + h.h / 2), SZ(0.08, h.h)), box(c, P(h.c, y + h.h + 0.05), SZ(h.w + 0.16, 0.1))];
}
const band = (c, w, d, y) => [box(c, [0, y, d / 2 + 0.02], [w + 0.06, 0.16, 0.06]), box(c, [0, y, -d / 2 - 0.02], [w + 0.06, 0.16, 0.06]), box(c, [w / 2 + 0.02, y, 0], [0.06, 0.16, d + 0.06]), box(c, [-w / 2 - 0.02, y, 0], [0.06, 0.16, d + 0.06])];
export function roof(type, w, d, top, S, r) {
  const out = [], ov = 0.35;
  if (type === 'gable') {
    const alongX = w >= d, rh = Math.min(w, d) * 0.42;
    out.push(alongX ? wedge(S.roof, [0, top + rh / 2, 0], [w + ov * 2, rh, d + ov * 2]) : { ...wedge(S.roof, [0, top + rh / 2, 0], [d + ov * 2, rh, w + ov * 2]), rot: [0, Math.PI / 2, 0] });
    out.push(alongX ? box(mix(S.roof, '#000000', 0.25), [0, top + rh - 0.02, 0], [w + ov * 2 + 0.04, 0.08, 0.14]) : box(mix(S.roof, '#000000', 0.25), [0, top + rh - 0.02, 0], [0.14, 0.08, d + ov * 2 + 0.04]));
    // Gable ends filled with wall.
    out.push(alongX ? [-1, 1].map((s) => ({ ...wedge(S.wall, [s * (w / 2 - 0.13), top + rh / 2 - 0.01, 0], [0.22, rh * 0.98, d - 0.05]) })) : [-1, 1].map((s) => ({ ...wedge(S.wall, [0, top + rh / 2 - 0.01, s * (d / 2 - 0.13)], [0.22, rh * 0.98, w - 0.05]), rot: [0, Math.PI / 2, 0] })));
  } else if (type === 'hip') {
    const rh = Math.min(w, d) * 0.38;
    out.push(pyr(S.roof, [0, top + rh / 2, 0], [w + ov * 2, rh, d + ov * 2]), box(mix(S.roof, '#000000', 0.2), [0, top + 0.04, 0], [w + ov * 2, 0.08, d + ov * 2]));
  } else if (type === 'dome') {
    const R = Math.min(w, d);
    out.push(box(S.roofEdge ?? S.trim, [0, top + 0.15, 0], [w + 0.2, 0.3, d + 0.2]), oct(S.wall, [0, top + 0.6, 0], [R * 0.8, 0.6, R * 0.8]), dome(S.roof, [0, top + 0.9 + R * 0.3, 0], [R * 0.82, R * 0.6, R * 0.82]),
      cyl(S.trim, [0, top + 0.9 + R * 0.6 + 0.4, 0], [0.12, 0.9, 0.12]), glow(gem(S.accentGlow ?? '#ffe27a', [0, top + 0.9 + R * 0.6 + 0.95, 0], [0.3, 0.45, 0.3])));
  } else if (type === 'spire') {
    const rh = Math.max(w, d) * 1.1;
    out.push(box(S.roofEdge ?? S.trim, [0, top + 0.15, 0], [w + 0.4, 0.3, d + 0.4]), pyr(S.roof, [0, top + 0.3 + rh / 2, 0], [w + 0.2, rh, d + 0.2]), cyl(S.trim, [0, top + 0.3 + rh + 0.3, 0], [0.08, 0.8, 0.08]), glow(ball(S.accentGlow ?? '#ffe27a', [0, top + 0.3 + rh + 0.75, 0], [0.25, 0.25, 0.25])));
  } else {
    // Flat roof with a parapet and a roof hatch box.
    out.push(...[[0, d / 2 - 0.1, w, 0.2], [0, -d / 2 + 0.1, w, 0.2]].map(([x, z, L, t]) => box(S.roofEdge ?? S.trim, [x, top + 0.35, z], [L, 0.7, t])), ...[[w / 2 - 0.1], [-w / 2 + 0.1]].map(([x]) => box(S.roofEdge ?? S.trim, [x, top + 0.35, 0], [0.2, 0.7, d])),
      box(S.roof, [0, top + 0.03, 0], [w - 0.3, 0.06, d - 0.3]), box(S.trim, [-w / 4, top + 0.4, -d / 4], [1.2, 0.8, 1.2]));
  }
  return out;
}
