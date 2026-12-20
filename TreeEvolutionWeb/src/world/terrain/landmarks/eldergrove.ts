// Elder Grove's landmarks (the novel's kingdom of tree monsters, original names): arches of twisted
// roots, bark below and moss on top; clusters of glowing mushrooms with spores drifting over them; and
// mossy stones: a ring of standing stones round the grove's middle and boulders scattered through it.
// (The giant elder trees are area decor: terrain/areaDecor.ts.) Built once. Numbers in worldTuning.json
// (Landmarks.ElderGrove).
import * as THREE from 'three';
import { stylizeRock } from '../rockStyle';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial, rockMaterial } from '../../../render/materials';
import { boulderGeometry } from '../areaDecorModels';
import type { Area } from '../areas';
import { createGlowMotes, type GlowMotes } from '../glowMotes';
import { paint } from '../treeModels';
import type { ClearSpot } from '../worldDecor';
import type { Land } from '../worldHeight';
import { fogShareGlowMaterial } from './glowMaterial';
import { taperedTube } from './mire';
import { rockBox } from './monkeycrown';
import { flatEnough, rngFor, scatterInArea } from './place';

const ARCH_POINTS = 26;
const ARCH_SIDES = 9;
const ARCH_OVERRUN = 0.08; // of the span, each end runs on into the ground
const ARCH_TWIST = 1.3; // turns the roots make round each other over the arch
const ARCH_WIND = 0.9; // of a root's radius, how far the roots wind out from the arch's line
const ARCH_THICK_FOOT = 1.25; // radius × this at the feet ...
const ARCH_THIN_TOP = 0.6; // ... and × (that − this) at the top
const ARCH_KEEP_STONES = 4; // m beyond the stone ring the arches keep off
const TREE_CLEAR = 3; // m beyond an arch's half span / the stone ring that world trees keep off
// Mushroom model, 1 m tall: stem and a domed cap.
const STEM = { bottom: 0.09, top: 0.07, height: 0.62 };
const CAP = { radius: 0.32, squash: 0.55, under: 0.45 }; // under: underside shade
const MUSHROOM_LEAN = 0.18; // rad at most
const MUSHROOM_SINK = 0.05; // m
const STEM_TINT: [number, number] = [0.9, 1.05];
// Stones.
const STONE_DEPTH = 0.65; // of a standing stone's width
const STONE_LEAN = 0.1; // rad at most
const STONE_TINT: [number, number] = [0.85, 1.1];
const STONE_ANGLE_JITTER = 0.15; // of the even spacing round the ring
const MOSS_SOFT = 0.3; // normal-y over which moss fades in
const BOULDER_SEED = 17;
const UP = new THREE.Vector3(0, 1, 0);

export class ElderGroveLandmarks {
  readonly group = new THREE.Group();
  readonly glow: GlowMotes;
  readonly counts: { arches: number; mushrooms: number; spores: number; standing: number; boulders: number };
  /** Where world trees must not grow (arches and the stone ring). */
  readonly clearSpots: ClearSpot[];
  /** Arch middles (x, z, yaw of the span), mushroom clusters (x, z) and the stone ring's middle, for tests and screenshots. */
  readonly archAt: [number, number, number][];
  readonly clusterAt: [number, number][];
  readonly ringAt: [number, number];

  constructor(t: WorldTuning, land: Land) {
    const eg = t.Landmarks.ElderGrove;
    const a = land.areas.find((it) => it.t.Id === eg.Area) as Area;
    const seed = t.Landmarks.Seed;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const axis = new THREE.Vector3();
    const st = eg.Stones;
    this.ringAt = [a.cx, a.cz];
    const offRing = (x: number, z: number, extra: number) => Math.hypot(x - a.cx, z - a.cz) > st.CircleRadius + extra;

    // Root arches (one merged mesh, built in world space).
    const ra = eg.RootArches;
    const r = rngFor(seed, 61);
    const archSpots = scatterInArea(a, ra.Count, r, ra.From, (x, z) => flatEnough(land.height, x, z, ra.MinNy) && offRing(x, z, ra.Span[1] / 2 + ARCH_KEEP_STONES));
    const archAt: [number, number, number][] = [];
    const clear: ClearSpot[] = [[a.cx, a.cz, st.CircleRadius + TREE_CLEAR]];
    const arches = archSpots.map(([x, z]) => {
      const yaw = r.range(0, Math.PI);
      const span = r.range(ra.Span[0], ra.Span[1]);
      archAt.push([x, z, yaw]);
      clear.push([x, z, span / 2 + TREE_CLEAR]);
      return archGeometry(land, x, z, yaw, span, r.range(ra.Height[0], ra.Height[1]), r.range(ra.Radius[0], ra.Radius[1]), ra);
    });
    if (arches.length > 0) {
      const merged = mergeGeometries(arches);
      if (!merged) throw new Error('elder grove landmarks: arches did not merge');
      const mesh = new THREE.Mesh(merged, sharedMaterial('surface'));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }

    // Glowing mushrooms in clusters, spores over them.
    const mu = eg.Mushrooms;
    const mr = rngFor(seed, 62);
    const clusters = scatterInArea(a, mu.Clusters, mr, mu.From, (x, z) => flatEnough(land.height, x, z, mu.MinNy) && offRing(x, z, 1));
    const shrooms: [number, number, number, number, number, number][] = []; // x, z, size, yaw, lean, hue
    for (const [cx, cz] of clusters) {
      const n = Math.round(mr.range(mu.PerCluster[0], mu.PerCluster[1]));
      const hue = mr.next();
      for (let i = 0; i < n; i++) {
        const ang = mr.range(0, Math.PI * 2);
        const d = Math.sqrt(mr.next()) * mu.Spread;
        // Bigger ones in the middle of the cluster.
        const size = mu.Size[0] + (mu.Size[1] - mu.Size[0]) * mr.next() * (1 - 0.5 * (mu.Spread > 0 ? d / mu.Spread : 0));
        shrooms.push([cx + Math.cos(ang) * d, cz + Math.sin(ang) * d, size, mr.range(0, Math.PI * 2), mr.range(0, MUSHROOM_LEAN), Math.min(1, Math.max(0, hue + mr.range(-0.2, 0.2)))]);
      }
    }
    const stems = new THREE.InstancedMesh(stemGeometry(mu.StemColor), sharedMaterial('surface'), Math.max(1, shrooms.length));
    const caps = new THREE.InstancedMesh(capGeometry(), fogShareGlowMaterial(mu.FogShare), Math.max(1, shrooms.length));
    const c0 = new THREE.Color(...mu.CapColors[0]);
    const c1 = new THREE.Color(...mu.CapColors[1]);
    const spores: [number, number, number][] = [];
    shrooms.forEach(([x, z, size, yaw, lean, hue], i) => {
      q.setFromAxisAngle(UP, yaw).multiply(q2.setFromAxisAngle(axis.set(1, 0, 0), lean));
      mat.compose(pos.set(x, land.height(x, z) - MUSHROOM_SINK, z), q, scale.set(size, size, size));
      stems.setMatrixAt(i, mat);
      caps.setMatrixAt(i, mat);
      const k = mr.range(STEM_TINT[0], STEM_TINT[1]);
      stems.setColorAt(i, colour.setRGB(k, k, k));
      caps.setColorAt(i, colour.copy(c0).lerp(c1, hue));
      spores.push([x, land.height(x, z), z]);
    });
    stems.count = shrooms.length;
    caps.count = shrooms.length;
    stems.castShadow = true;
    stems.receiveShadow = true;
    for (const m of [stems, caps]) {
      m.computeBoundingSphere();
      this.group.add(m);
    }
    this.glow = createGlowMotes(spores, eg.Spores, seed + 63);
    this.group.add(this.glow.points);

    // Mossy stones: a ring of standing stones in the middle, boulders scattered round the grove.
    const sr = rngFor(seed, 64);
    const standing = new THREE.InstancedMesh(stylizeRock(mossy(standingStoneGeometry(), st.Color, st.Moss, st.MossFromNy), { cap: false, salt: 91, bottom: 0 }), rockMaterial(), Math.max(1, st.Circle));
    const step = (Math.PI * 2) / Math.max(1, st.Circle);
    for (let i = 0; i < st.Circle; i++) {
      const ang = step * (i + sr.range(-STONE_ANGLE_JITTER, STONE_ANGLE_JITTER));
      const x = a.cx + Math.cos(ang) * st.CircleRadius;
      const z = a.cz + Math.sin(ang) * st.CircleRadius;
      const h = sr.range(st.Height[0], st.Height[1]);
      const w = sr.range(st.Width[0], st.Width[1]);
      // Broad face toward the middle, leaning a little.
      q.setFromAxisAngle(UP, -ang + Math.PI / 2).multiply(q2.setFromAxisAngle(axis.set(sr.range(-1, 1), 0, sr.range(-1, 1)).normalize(), sr.range(0, STONE_LEAN)));
      mat.compose(pos.set(x, land.height(x, z) - st.Sink, z), q, scale.set(w, h, w * STONE_DEPTH));
      standing.setMatrixAt(i, mat);
      const k = sr.range(STONE_TINT[0], STONE_TINT[1]);
      standing.setColorAt(i, colour.setRGB(k, k, k));
    }
    standing.count = st.Circle;
    const boulderSpots = scatterInArea(a, st.Scatter, sr, st.From, (x, z) => offRing(x, z, 2));
    const boulders = new THREE.InstancedMesh(mossy(boulderGeometry(1, BOULDER_SEED, undefined, false), st.Color, st.Moss, st.MossFromNy), rockMaterial(), Math.max(1, boulderSpots.length));
    boulderSpots.forEach(([x, z], i) => {
      const s = sr.range(st.ScatterSize[0], st.ScatterSize[1]);
      mat.compose(pos.set(x, land.height(x, z) - st.Sink, z), q.setFromAxisAngle(UP, sr.range(0, Math.PI * 2)), scale.set(s, s * sr.range(0.7, 1), s));
      boulders.setMatrixAt(i, mat);
      const k = sr.range(STONE_TINT[0], STONE_TINT[1]);
      boulders.setColorAt(i, colour.setRGB(k, k, k));
    });
    boulders.count = boulderSpots.length;
    for (const m of [standing, boulders]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      this.group.add(m);
    }

    this.archAt = archAt;
    this.clearSpots = clear;
    this.clusterAt = clusters;
    this.counts = { arches: arches.length, mushrooms: shrooms.length, spores: spores.length > 0 ? eg.Spores.Count : 0, standing: st.Circle, boulders: boulderSpots.length };
  }
}

type ArchTuning = WorldTuning['Landmarks']['ElderGrove']['RootArches'];

/** An arch of ra.Strands roots winding round each other, `span` m across along `yaw`, `height` m high,
 *  middle at (x, z); its feet run on into the ground. Bark, moss on the faces turned up (archMoss). World space. */
function archGeometry(land: Land, x: number, z: number, yaw: number, span: number, height: number, radius: number, ra: ArchTuning): THREE.BufferGeometry {
  const dx = Math.cos(yaw);
  const dz = Math.sin(yaw);
  const base = Math.min(land.height(x, z), land.height(x - (dx * span) / 2, z - (dz * span) / 2), land.height(x + (dx * span) / 2, z + (dz * span) / 2)) - ra.Sink;
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < ra.Strands; k++) {
    const phase = (k / ra.Strands) * Math.PI * 2;
    const rk = radius * (1 - (0.25 * k) / ra.Strands);
    const pts: THREE.Vector3[] = [];
    const radii: number[] = [];
    for (let i = 0; i < ARCH_POINTS; i++) {
      const u = -ARCH_OVERRUN + ((1 + 2 * ARCH_OVERRUN) * i) / (ARCH_POINTS - 1);
      const along = (u - 0.5) * span;
      const turn = phase + u * Math.PI * 2 * ARCH_TWIST;
      const side = Math.cos(turn) * rk * ARCH_WIND;
      const lift = Math.sin(turn) * rk * ARCH_WIND;
      const y = base + height * Math.sin(Math.PI * u) + lift;
      pts.push(new THREE.Vector3(x + dx * along - dz * side, y, z + dz * along + dx * side));
      radii.push(rk * (ARCH_THICK_FOOT - ARCH_THIN_TOP * Math.max(0, Math.sin(Math.PI * u))));
    }
    // Smooth normals from the indexed tube (recomputing them after toNonIndexed lit every face flat).
    const g = paint(taperedTube(pts, radii, ARCH_SIDES), ra.Color, ra.Color, base, base + height, 0);
    parts.push(archMoss(g, ra));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('elder grove landmarks: arch did not merge');
  return merged;
}

/** Moss on the faces turned up (the tops and upper sides, all along the arch), the faces turned down darker. */
export function archMoss(g: THREE.BufferGeometry, ra: Pick<ArchTuning, 'Color' | 'Moss' | 'MossFromNy' | 'MossBlend' | 'UnderShade'>): THREE.BufferGeometry {
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) {
    const ny = n.getY(i);
    const m = Math.min(1, Math.max(0, (ny - ra.MossFromNy) / ra.MossBlend));
    const shade = 1 - (1 - ra.UnderShade) * Math.max(0, -ny);
    col.setXYZ(
      i,
      (ra.Color[0] + (ra.Moss[0] - ra.Color[0]) * m) * shade,
      (ra.Color[1] + (ra.Moss[1] - ra.Color[1]) * m) * shade,
      (ra.Color[2] + (ra.Moss[2] - ra.Color[2]) * m) * shade,
    );
  }
  return g;
}

/** A mushroom stem 1 m-model (STEM), standing on y = 0. */
function stemGeometry(c: Rgb): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(STEM.top, STEM.bottom, STEM.height, 6, 1, true).toNonIndexed();
  g.deleteAttribute('uv');
  g.translate(0, STEM.height / 2, 0);
  g.computeVertexNormals();
  const dark: Rgb = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
  return paint(g, dark, c, 0, STEM.height, 0);
}

/** A domed cap on the stem's top, white (instance colour gives its glow colour), darker underneath. */
function capGeometry(): THREE.BufferGeometry {
  const dome = new THREE.SphereGeometry(CAP.radius, 9, 4, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
  dome.deleteAttribute('uv');
  dome.scale(1, CAP.squash, 1);
  dome.translate(0, STEM.height - 0.02, 0);
  const under = new THREE.CircleGeometry(CAP.radius, 9).toNonIndexed();
  under.deleteAttribute('uv');
  under.rotateX(Math.PI / 2); // facing down
  under.translate(0, STEM.height - 0.02, 0);
  for (const g of [dome, under]) g.computeVertexNormals();
  const u = CAP.under;
  const merged = mergeGeometries([paint(dome, [u, u, u], [1, 1, 1], STEM.height, STEM.height + CAP.radius * CAP.squash, 0), paint(under, [u, u, u], [u, u, u], 0, 1, 0)]);
  if (!merged) throw new Error('elder grove landmarks: cap did not merge');
  return merged;
}

/** A standing stone 1 m wide, 1 m tall, 1 m deep (instances scale it), standing on y = 0. */
function standingStoneGeometry(): THREE.BufferGeometry {
  const g = rockBox(1, 1, 1, 91, [1, 1, 1]);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5;
    const taper = 1 - 0.25 * y; // narrower toward the top
    p.setXYZ(i, p.getX(i) * taper, y, p.getZ(i) * taper);
  }
  g.computeVertexNormals();
  return g;
}

/** Recolours a flat-shaded rock: moss on faces turned up more than fromNy, rock elsewhere (shade from the old colour). */
function mossy(g: THREE.BufferGeometry, rock: Rgb, moss: Rgb, fromNy: number): THREE.BufferGeometry {
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const col = g.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) {
    const shade = (col.getX(i) + col.getY(i) + col.getZ(i)) / 3;
    const m = Math.min(1, Math.max(0, (n.getY(i) - fromNy) / MOSS_SOFT));
    col.setXYZ(i, (rock[0] + (moss[0] - rock[0]) * m) * shade, (rock[1] + (moss[1] - rock[1]) * m) * shade, (rock[2] + (moss[2] - rock[2]) * m) * shade);
  }
  return g;
}
