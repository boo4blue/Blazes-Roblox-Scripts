// Silkhollow's landmarks (the novel's insect and serpent ravine, original names): bleached dead trees on
// the ravine floor, half of them wrapped in sagging silk shrouds, and cocoons hanging from the shrouds'
// hems on silk threads. (The webs and strands across the ravine are area decor: terrain/areaDecor.ts.)
// Built once. Numbers in worldTuning.json (Landmarks.Silkhollow).
import * as THREE from 'three';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sceneryTreeMaterial, sharedMaterial } from '../../../render/materials';
import { strandGeometry } from '../areaDecorModels';
import type { Area } from '../areas';
import { hash2 } from '../noise2';
import { paint, treeGeometry } from '../treeModels';
import type { Land } from '../worldHeight';
import { flatEnough, rngFor, scatterInArea } from './place';

const TREE_SINK = 0.4; // m
const TREE_TINT: [number, number] = [0.9, 1.1];
// Shroud model: a tent of radius 1 and 1 high, apex up, hem at y = 0, sagging between RIBS limbs.
const SHROUD_RINGS = 5;
const SHROUD_SIDES = 14;
const SHROUD_RIBS = 5;
const SHROUD_HEM_JAG = 0.22; // of its height, how far the hem's points hang below y = 0
const SHROUD_CURVE = 0.75; // profile exponent: < 1 bulges the tent out
// Cocoon model: a spindle 1 long hanging down from y = 0, COCOON_WIDTH wide, wrapped in bands.
const COCOON_POINTS = 9;
const COCOON_SIDES = 7;
const COCOON_WIDTH = 0.42;
const COCOON_BANDS = 5;
const COCOON_BAND_SHADE = 0.82;
const COCOON_TINT: [number, number] = [0.88, 1.08];
const COCOON_HEM_REACH = 0.82; // of the shroud's radius
const COCOON_CLEAR = 0.4; // m above the ground at the least
const THREAD_RADIUS = 0.025; // m
const UP = new THREE.Vector3(0, 1, 0);

export class SilkhollowLandmarks {
  readonly group = new THREE.Group();
  readonly counts: { trees: number; shrouds: number; cocoons: number };
  /** Pale trees (x, z, height), for tests and screenshots; shrouded ones first. */
  readonly treeAt: [number, number, number][];
  readonly shrouded: number;
  /** Cocoon tops [x, y, z] and lengths (m). */
  readonly cocoonAt: [number, number, number, number][];

  constructor(t: WorldTuning, land: Land) {
    const sh = t.Landmarks.Silkhollow;
    const a = land.areas.find((it) => it.t.Id === sh.Area) as Area;
    const seed = t.Landmarks.Seed;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();

    // Pale dead trees on the ravine floor.
    const pt = sh.PaleTrees;
    const r = rngFor(seed, 71);
    const spots = scatterInArea(a, pt.Count, r, pt.From, (x, z) => flatEnough(land.height, x, z, pt.MinNy));
    const trees: [number, number, number][] = spots.map(([x, z]) => [x, z, r.range(pt.Height[0], pt.Height[1])]);
    const pale = new THREE.InstancedMesh(treeGeometry('dead', 'near', { ...t.Trees, DeadColor: pt.Color }), sceneryTreeMaterial(), Math.max(1, trees.length));
    trees.forEach(([x, z, h], i) => {
      mat.compose(pos.set(x, land.height(x, z) - TREE_SINK, z), q.setFromAxisAngle(UP, r.range(0, Math.PI * 2)), scale.set(h, h, h));
      pale.setMatrixAt(i, mat);
      const k = r.range(TREE_TINT[0], TREE_TINT[1]);
      pale.setColorAt(i, colour.setRGB(k, k, k));
    });
    pale.count = trees.length;
    pale.castShadow = true;
    pale.receiveShadow = true;
    pale.computeBoundingSphere();
    this.group.add(pale);

    // Shrouds over the first Share of them (the scatter is random, so the first ones are as good as any).
    const sr = sh.Shrouds;
    const nShroud = Math.round(trees.length * sr.Share);
    const shroudMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(...sr.Color),
      emissive: new THREE.Color(sr.Color[0] * sr.Glow, sr.Color[1] * sr.Glow, sr.Color[2] * sr.Glow),
      transparent: true,
      opacity: sr.Opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shrouds = new THREE.InstancedMesh(shroudGeometry(sr.Sag), shroudMat, Math.max(1, nShroud));
    const cc = sh.Cocoons;
    const cr = rngFor(seed, 72);
    const cocoons: [number, number, number, number][] = [];
    const threadLength: number[] = [];
    for (let i = 0; i < nShroud; i++) {
      const [x, z, h] = trees[i];
      const base = land.height(x, z) - TREE_SINK;
      const R = cr.range(sr.Radius[0], sr.Radius[1]) * h;
      const hem = base + (sr.Top - sr.Drop) * h;
      mat.compose(pos.set(x, hem, z), q.setFromAxisAngle(UP, cr.range(0, Math.PI * 2)), scale.set(R, sr.Drop * h, R));
      shrouds.setMatrixAt(i, mat);
      const n = Math.round(cr.range(cc.PerShroud[0], cc.PerShroud[1]));
      for (let c = 0; c < n; c++) {
        const ang = cr.range(0, Math.PI * 2);
        const reach = R * COCOON_HEM_REACH * cr.range(0.6, 1);
        const cx = x + Math.cos(ang) * reach;
        const cz = z + Math.sin(ang) * reach;
        const size = cr.range(cc.Size[0], cc.Size[1]);
        const thread = cr.range(cc.Thread[0], cc.Thread[1]);
        const top = hem - thread;
        if (top - size < land.height(cx, cz) + COCOON_CLEAR) continue;
        cocoons.push([cx, top, cz, size]);
        threadLength.push(thread);
      }
    }
    shrouds.count = nShroud;
    shrouds.renderOrder = 1;
    shrouds.computeBoundingSphere();
    this.group.add(shrouds);

    // Cocoons and their threads (up to the hem).
    const cocoonMesh = new THREE.InstancedMesh(cocoonGeometry(cc.Color), sharedMaterial('surface'), Math.max(1, cocoons.length));
    const threads = new THREE.InstancedMesh(strandGeometry(), sharedMaterial('surface'), Math.max(1, cocoons.length));
    cocoons.forEach(([x, y, z, size], i) => {
      const yaw = cr.range(0, Math.PI * 2);
      mat.compose(pos.set(x, y, z), q.setFromAxisAngle(UP, yaw), scale.set(size, size, size));
      cocoonMesh.setMatrixAt(i, mat);
      const k = cr.range(COCOON_TINT[0], COCOON_TINT[1]);
      cocoonMesh.setColorAt(i, colour.setRGB(k, k, k));
      mat.compose(pos.set(x, y, z), q.identity(), scale.set(THREAD_RADIUS, threadLength[i], THREAD_RADIUS));
      threads.setMatrixAt(i, mat);
      threads.setColorAt(i, colour.setRGB(sr.Color[0], sr.Color[1], sr.Color[2]));
    });
    cocoonMesh.count = cocoons.length;
    threads.count = cocoons.length;
    cocoonMesh.castShadow = true;
    cocoonMesh.receiveShadow = true;
    for (const m of [cocoonMesh, threads]) {
      m.computeBoundingSphere();
      this.group.add(m);
    }

    this.treeAt = trees;
    this.shrouded = nShroud;
    this.cocoonAt = cocoons;
    this.counts = { trees: trees.length, shrouds: nShroud, cocoons: cocoons.length };
  }
}

/** A silk tent of radius 1, 1 high: apex at (0, 1, 0), its hem round y = 0 with ragged points hanging below,
 *  sagging by up to `sag` between SHROUD_RIBS limbs. White (the material carries the colour). */
function shroudGeometry(sag: number): THREE.BufferGeometry {
  const pos: number[] = [0, 1, 0];
  const idx: number[] = [];
  for (let ring = 1; ring <= SHROUD_RINGS; ring++) {
    const u = ring / SHROUD_RINGS;
    for (let s = 0; s < SHROUD_SIDES; s++) {
      const th = (s / SHROUD_SIDES) * Math.PI * 2;
      const between = 0.5 - 0.5 * Math.cos(SHROUD_RIBS * th); // 0 on a rib, 1 half way between
      let y = 1 - Math.pow(u, SHROUD_CURVE) - sag * Math.sin(Math.PI * u * 0.5) * between * u;
      let rr = u * (1 - 0.12 * between * u);
      if (ring === SHROUD_RINGS) {
        y -= SHROUD_HEM_JAG * hash2(s, 0, 81);
        rr *= 0.92 + 0.1 * hash2(s, 1, 81);
      }
      pos.push(Math.cos(th) * rr, y, Math.sin(th) * rr);
    }
  }
  for (let s = 0; s < SHROUD_SIDES; s++) idx.push(0, 1 + ((s + 1) % SHROUD_SIDES), 1 + s);
  for (let ring = 1; ring < SHROUD_RINGS; ring++) {
    const a0 = 1 + (ring - 1) * SHROUD_SIDES;
    const b0 = a0 + SHROUD_SIDES;
    for (let s = 0; s < SHROUD_SIDES; s++) {
      const s1 = (s + 1) % SHROUD_SIDES;
      idx.push(a0 + s, a0 + s1, b0 + s, a0 + s1, b0 + s1, b0 + s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** A cocoon 1 m long hanging down from (0, 0, 0): a spindle wrapped in darker silk bands. */
function cocoonGeometry(c: Rgb): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [];
  for (let i = 0; i < COCOON_POINTS; i++) {
    const u = i / (COCOON_POINTS - 1);
    profile.push(new THREE.Vector2((COCOON_WIDTH / 2) * Math.pow(Math.sin(Math.PI * u), 0.8) + 1e-3, -u));
  }
  const lathe = new THREE.LatheGeometry(profile, COCOON_SIDES).toNonIndexed();
  lathe.deleteAttribute('uv');
  lathe.computeVertexNormals();
  const g = paint(lathe, c, c, -1, 0, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let tri = 0; tri < p.count; tri += 3) {
    // One shade per face: bands slanting round the spindle (wrapped silk).
    const y = (p.getY(tri) + p.getY(tri + 1) + p.getY(tri + 2)) / 3;
    const ang = Math.atan2(p.getZ(tri) + p.getZ(tri + 1), p.getX(tri) + p.getX(tri + 1));
    const band = Math.floor((-y + ang / (Math.PI * 2) / COCOON_BANDS) * COCOON_BANDS * 2) % 2 === 0;
    const k = band ? 1 : COCOON_BAND_SHADE;
    for (let v = tri; v < tri + 3; v++) col.setXYZ(v, c[0] * k, c[1] * k, c[2] * k);
  }
  g.computeBoundingSphere();
  return g;
}
