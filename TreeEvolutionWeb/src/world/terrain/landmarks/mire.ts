// Old Jaw Mire's landmarks (the novel's deadwood wetland and its giant crocodile, original names):
// the bleached jaw of an ancient swamp crocodile rising out of the mud, broken snags standing in the
// shallows, lily pads (a few in flower) on the lake, low green fog lying over the water and fireflies.
// Built once. Numbers in worldTuning.json (Landmarks.Mire).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial } from '../../../render/materials';
import { lakeWaterAt, type Lake } from '../../water/waterBodies';
import type { Area } from '../areas';
import { createGlowMotes, type GlowMotes } from '../glowMotes';
import { createMist, type MistSpot } from '../softMist';
import { paint } from '../treeModels';
import type { Land } from '../worldHeight';
import { areaPoint, rngFor, scatterInArea } from './place';

const JAW_SAMPLES = 14; // along each half of the jaw
const JAW_SIDES = 7;
const JAW_TAPER = 0.45; // the snout end is this much thinner
const JAW_MIN_HALF = 0.35; // m: the two halves stay this far apart at the snout (they fuse there)
const JAW_STAIN = 0.55; // the buried end is this dark (mud)
const TOOTH_RADIUS = 0.22; // per m of tooth height
const TOOTH_SPLAY = 0.3; // rad outward
const SNAG_TINT: [number, number] = [0.75, 1.3];
const SNAG_SINK = 0.3; // m into the ground
const PAD_NOTCH = 0.6; // rad cut out of each pad
const PAD_LIFT = 0.03; // m above the water
const LILY_TINT: [number, number] = [0.8, 1.25];
const FOG_FROM: [number, number] = [0, 0.8];
const UP = new THREE.Vector3(0, 1, 0);

export class MireLandmarks {
  readonly group = new THREE.Group();
  readonly glow: GlowMotes;
  /** Where the jaw stands (x, z), for tests. */
  readonly jawAt: [number, number];
  readonly counts: { snags: number; lilies: number; fog: number; fireflies: number };

  constructor(t: WorldTuning, land: Land, lake: Lake | null) {
    const m = t.Landmarks.Mire;
    const a = land.areas.find((it) => it.t.Id === m.Area) as Area;
    const seed = t.Landmarks.Seed;
    const level = lake ? lake.level : -Infinity;
    const depth = (x: number, z: number) => (lake && lakeWaterAt(lake, land.height, x, z) ? level - land.height(x, z) : 0);
    const surface = (x: number, z: number) => Math.max(land.height(x, z), lake && lakeWaterAt(lake, land.height, x, z) ? level : -Infinity);

    // The jaw.
    this.jawAt = areaPoint(a, m.Jaw.At[0], m.Jaw.At[1]);
    const jaw = new THREE.Mesh(jawGeometry(m.Jaw, rngFor(seed, 1)), sharedMaterial('surface'));
    jaw.position.set(this.jawAt[0], land.height(this.jawAt[0], this.jawAt[1]), this.jawAt[1]);
    jaw.rotation.y = (-m.Jaw.Yaw * Math.PI) / 180;
    jaw.castShadow = true;
    jaw.receiveShadow = true;
    this.group.add(jaw);

    // Snags: in the shallows, now and then on the shore, never on the jaw.
    const sr = rngFor(seed, 2);
    const clearOfJaw = (x: number, z: number) => Math.hypot(x - this.jawAt[0], z - this.jawAt[1]) > m.Jaw.Length / 2 + 2;
    const snagSpots = scatterInArea(a, m.Snags.Count, sr, [0, 0.95], (x, z) => {
      const d = depth(x, z);
      return clearOfJaw(x, z) && (d > 0 ? d <= m.Snags.MaxDepth : sr.next() < 0.3);
    });
    const snags = new THREE.InstancedMesh(snagGeometry(), sharedMaterial('surface'), Math.max(1, snagSpots.length));
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tilt = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const axis = new THREE.Vector3();
    snagSpots.forEach(([x, z], i) => {
      const h = sr.range(m.Snags.Height[0], m.Snags.Height[1]);
      const r = sr.range(m.Snags.Radius[0], m.Snags.Radius[1]);
      const yaw = sr.range(0, Math.PI * 2);
      axis.set(Math.cos(yaw), 0, Math.sin(yaw));
      tilt.setFromAxisAngle(axis, (sr.range(0, m.Snags.LeanDeg) * Math.PI) / 180);
      q.setFromAxisAngle(UP, sr.range(0, Math.PI * 2)).premultiply(tilt);
      mat.compose(pos.set(x, land.height(x, z) - SNAG_SINK, z), q, scale.set(r, h, r));
      snags.setMatrixAt(i, mat);
      snags.setColorAt(i, tinted(colour, m.Snags.Color, sr.range(SNAG_TINT[0], SNAG_TINT[1])));
    });
    snags.count = snagSpots.length;
    snags.castShadow = true;
    snags.receiveShadow = true;
    snags.computeBoundingSphere();
    this.group.add(snags);

    // Lily pads, a few in flower.
    const lr = rngFor(seed, 3);
    const lilySpots = lake ? scatterInArea(a, m.Lilies.Count, lr, [0, 1], (x, z) => depth(x, z) >= m.Lilies.MinDepth && clearOfJaw(x, z)) : [];
    const pads = new THREE.InstancedMesh(padGeometry(), sharedMaterial('surface'), Math.max(1, lilySpots.length));
    const flowerCount = Math.round(lilySpots.length * m.Lilies.FlowerShare);
    const flowers = new THREE.InstancedMesh(lilyFlowerGeometry(m.Lilies.FlowerColor), sharedMaterial('surface'), Math.max(1, flowerCount));
    lilySpots.forEach(([x, z], i) => {
      const s = lr.range(m.Lilies.Size[0], m.Lilies.Size[1]);
      mat.compose(pos.set(x, level + PAD_LIFT, z), q.setFromAxisAngle(UP, lr.range(0, Math.PI * 2)), scale.set(s, s, s));
      pads.setMatrixAt(i, mat);
      pads.setColorAt(i, tinted(colour, m.Lilies.Color, lr.range(LILY_TINT[0], LILY_TINT[1])));
      if (i < flowerCount) flowers.setMatrixAt(i, mat);
    });
    pads.count = lilySpots.length;
    flowers.count = flowerCount;
    pads.receiveShadow = true;
    pads.computeBoundingSphere();
    flowers.computeBoundingSphere();
    this.group.add(pads, flowers);

    // Low fog over the water and the mud.
    const fr = rngFor(seed, 4);
    const fogSpots: MistSpot[] = scatterInArea(a, m.Fog.Sheets, fr, FOG_FROM, () => true).map(([x, z]) => ({ x, y: surface(x, z), z, size: fr.range(m.Fog.Size[0], m.Fog.Size[1]) }));
    if (fogSpots.length > 0) this.group.add(createMist(fogSpots, m.Fog, seed + 4));

    // Fireflies over the whole mire.
    const gr = rngFor(seed, 5);
    const flySpots = scatterInArea(a, m.Fireflies.Count, gr, [0, 1], () => true).map(([x, z]): [number, number, number] => [x, surface(x, z), z]);
    this.glow = createGlowMotes(flySpots, m.Fireflies, seed + 5);
    this.group.add(this.glow.points);
    this.counts = { snags: snagSpots.length, lilies: lilySpots.length, fog: fogSpots.length, fireflies: flySpots.length };
  }
}

function tinted(out: THREE.Color, c: Rgb, k: number): THREE.Color {
  return out.setRGB(Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k));
}

type JawTuning = WorldTuning['Landmarks']['Mire']['Jaw'];

/**
 * A long crocodile skull with the mouth open: the lower jaw (two halves, buried at the hinge, fused
 * at the snout, teeth up) and the upper jaw (the same shape, teeth down) swung up Gape degrees about
 * the hinge. Local x runs from the hinge to the snout.
 */
function jawGeometry(j: JawTuning, rng: ReturnType<typeof rngFor>): THREE.BufferGeometry {
  const bone = j.Color;
  const stain: Rgb = [bone[0] * JAW_STAIN, bone[1] * JAW_STAIN, bone[2] * JAW_STAIN];
  const lower = jawHalves(j, rng, 1);
  const upper = jawHalves(j, rng, -1);
  // Hinge at the buried back end; raise the upper jaw about it.
  upper.translate(j.Length / 2, j.Sink - j.Radius * 2, 0);
  upper.rotateZ((j.Gape * Math.PI) / 180);
  upper.translate(-j.Length / 2, -j.Sink + j.Radius * 2, 0);
  const top = j.Height + j.Length * Math.sin((j.Gape * Math.PI) / 180);
  const merged = mergeAll([paint(lower, stain, bone, -j.Sink, j.Height, 0), paint(upper, stain, bone, -j.Sink, top, 0)]);
  merged.computeBoundingSphere();
  return merged;
}

/** Both halves of one jaw with their teeth (up: 1 = teeth up, -1 = teeth down), unpainted. */
function jawHalves(j: JawTuning, rng: ReturnType<typeof rngFor>, up: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= JAW_SAMPLES; k++) {
      const u = k / JAW_SAMPLES;
      pts.push(jawPoint(j, side, u));
      radii.push(j.Radius * (1 - JAW_TAPER * u));
    }
    parts.push(taperedTube(pts, radii, JAW_SIDES).toNonIndexed());
    for (let n = 0; n < j.Teeth; n++) {
      const u = 0.3 + (0.65 * n) / Math.max(1, j.Teeth - 1);
      const h = rng.range(j.ToothHeight[0], j.ToothHeight[1]);
      const tooth = new THREE.ConeGeometry(h * TOOTH_RADIUS, h, 5).toNonIndexed();
      tooth.deleteAttribute('uv');
      tooth.translate(0, h / 2, 0);
      tooth.rotateX(side * TOOTH_SPLAY);
      if (up < 0) tooth.rotateX(Math.PI);
      const p = jawPoint(j, side, u);
      tooth.translate(p.x, p.y + up * j.Radius * (1 - JAW_TAPER * u) * 0.6, p.z);
      parts.push(tooth);
    }
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('mire landmarks: jaw did not merge');
  return merged;
}

function jawPoint(j: JawTuning, side: number, u: number): THREE.Vector3 {
  const half = Math.max(JAW_MIN_HALF, (j.Width / 2) * Math.pow(1 - u, 1.4));
  return new THREE.Vector3(-j.Length / 2 + u * j.Length, -j.Sink + (j.Height + j.Sink) * Math.sin((u * Math.PI) / 2), side * half);
}

/** A tube through pts with a radius per point (rings of `sides` corners, open ends). */
export function taperedTube(pts: THREE.Vector3[], radii: number[], sides: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    n.set(0, 1, 0);
    if (Math.abs(t.y) > 0.95) n.set(1, 0, 0);
    b.crossVectors(t, n).normalize();
    n.crossVectors(b, t).normalize();
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const c = Math.cos(ang) * radii[i];
      const d = Math.sin(ang) * radii[i];
      pos.push(pts[i].x + n.x * c + b.x * d, pts[i].y + n.y * c + b.y * d, pts[i].z + n.z * c + b.z * d);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const a0 = i * sides + s;
      const a1 = i * sides + ((s + 1) % sides);
      const b0 = a0 + sides;
      const b1 = a1 + sides;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // paint() leaves position, normal, colour and wind on every part, so they merge.
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('mire landmarks: parts did not merge');
  return merged;
}

/** A broken trunk, 1 m tall and 1 m in radius at the foot (instances scale it), with a splintered top and a stub. */
function snagGeometry(): THREE.BufferGeometry {
  const grey: Rgb = [0.6, 0.6, 0.6];
  const white: Rgb = [1, 1, 1];
  const trunk = new THREE.CylinderGeometry(0.7, 1, 1, 6, 1, true).translate(0, 0.5, 0);
  const top = new THREE.ConeGeometry(0.7, 0.18, 6).translate(0.15, 1.09, 0);
  const stub = new THREE.CylinderGeometry(0.15, 0.3, 0.35, 5, 1, true).translate(0, 0.17, 0);
  stub.rotateZ(-1.0);
  stub.translate(0.6, 0.62, 0);
  return mergeAll([paint(trunk, grey, white, 0, 1, 0), paint(top, white, white, 0, 1, 0), paint(stub, white, white, 0, 1, 0)]);
}

function padGeometry(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(0.5, 12, PAD_NOTCH / 2, Math.PI * 2 - PAD_NOTCH);
  g.rotateX(-Math.PI / 2);
  return paint(g, [1, 1, 1], [1, 1, 1], 0, 1, 0);
}

function lilyFlowerGeometry(c: Rgb): THREE.BufferGeometry {
  const g = new THREE.OctahedronGeometry(0.12, 0);
  g.scale(1, 0.55, 1);
  g.translate(-0.15, 0.05, 0.1);
  return paint(g, c, c, 0, 1, 0);
}
