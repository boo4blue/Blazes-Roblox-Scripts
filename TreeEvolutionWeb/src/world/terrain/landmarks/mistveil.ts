// Mistveil Ridge's landmarks (the novel's misty mountains, original names): jagged crags on the
// slopes, pines bent all one way by the ridge wind, mist banks in the valleys (mistBanks.ts) and a
// pale shimmer inside the mist. Built once. Numbers in worldTuning.json (Landmarks.Mistveil).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldTuning } from '../../../data/worldTypes';
import { sceneryTreeMaterial, sharedMaterial } from '../../../render/materials';
import type { Area } from '../areas';
import { createGlowMotes, type GlowMotes } from '../glowMotes';
import { valleyMist } from '../mistBanks';
import { hash2 } from '../noise2';
import { createMist } from '../softMist';
import { paint, treeGeometry } from '../treeModels';
import type { Land } from '../worldHeight';
import { rngFor, scatterInArea } from './place';

const CRAG_JITTER = 0.22; // of the radius, per corner
const CRAG_TINT: [number, number] = [0.8, 1.2];
const PINE_TINT: [number, number] = [0.8, 1.1];
const PINE_SINK = 0.4; // m
const SLOPE_STEP = 1.5; // m
const UP = new THREE.Vector3(0, 1, 0);

export class MistveilLandmarks {
  readonly group = new THREE.Group();
  readonly glow: GlowMotes;
  readonly counts: { crags: number; pines: number; mist: number; shimmer: number };
  /** Where the crags and mist banks are (x, z), for tests and screenshots. */
  readonly cragAt: [number, number][];
  readonly mistAt: [number, number][];

  constructor(t: WorldTuning, land: Land) {
    const m = t.Landmarks.Mistveil;
    const a = land.areas.find((it) => it.t.Id === m.Area) as Area;
    const seed = t.Landmarks.Seed;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();

    // Crags.
    const cr = rngFor(seed, 21);
    const cragSpots = scatterInArea(a, m.Crags.Count, cr, m.Crags.From, () => true);
    const crags = new THREE.InstancedMesh(cragGeometry(), sharedMaterial('surface'), Math.max(1, cragSpots.length));
    cragSpots.forEach(([x, z], i) => {
      const h = cr.range(m.Crags.Height[0], m.Crags.Height[1]);
      const w = cr.range(m.Crags.Width[0], m.Crags.Width[1]);
      mat.compose(pos.set(x, land.height(x, z) - m.Crags.Sink, z), q.setFromAxisAngle(UP, cr.range(0, Math.PI * 2)), scale.set(w, h, w));
      crags.setMatrixAt(i, mat);
      const k = cr.range(CRAG_TINT[0], CRAG_TINT[1]);
      crags.setColorAt(i, colour.setRGB(m.Crags.Color[0] * k, m.Crags.Color[1] * k, m.Crags.Color[2] * k));
    });
    crags.count = cragSpots.length;
    crags.castShadow = true;
    crags.receiveShadow = true;
    crags.computeBoundingSphere();
    this.group.add(crags);

    // Wind-bent pines: sheared toward the wind on flat-enough ground.
    const pr = rngFor(seed, 22);
    const bp = m.BentPines;
    const flat = (x: number, z: number) => {
      const gx = (land.height(x + SLOPE_STEP, z) - land.height(x - SLOPE_STEP, z)) / (2 * SLOPE_STEP);
      const gz = (land.height(x, z + SLOPE_STEP) - land.height(x, z - SLOPE_STEP)) / (2 * SLOPE_STEP);
      return 1 / Math.hypot(gx, 1, gz) >= bp.MinNy;
    };
    const pineSpots = scatterInArea(a, bp.Count, pr, bp.From, flat);
    const pines = new THREE.InstancedMesh(treeGeometry('conifer', 'near', t.Trees), sceneryTreeMaterial(), Math.max(1, pineSpots.length));
    const wind = (bp.WindDeg * Math.PI) / 180;
    const toWind = new THREE.Matrix4().makeRotationY(-wind);
    const fromWind = new THREE.Matrix4().makeRotationY(wind);
    const shear = new THREE.Matrix4().makeShear(0, 0, bp.Lean, 0, 0, 0); // x += Lean · y
    const bend = new THREE.Matrix4().multiplyMatrices(toWind, shear).multiply(fromWind);
    const local = new THREE.Matrix4();
    pineSpots.forEach(([x, z], i) => {
      const h = pr.range(bp.Height[0], bp.Height[1]);
      local.compose(pos.set(0, 0, 0), q.setFromAxisAngle(UP, pr.range(0, Math.PI * 2)), scale.set(h, h, h));
      mat.makeTranslation(x, land.height(x, z) - PINE_SINK, z).multiply(bend).multiply(local);
      pines.setMatrixAt(i, mat);
      const k = pr.range(PINE_TINT[0], PINE_TINT[1]);
      pines.setColorAt(i, colour.setRGB(k, k, k));
    });
    pines.count = pineSpots.length;
    pines.castShadow = true;
    pines.receiveShadow = true;
    pines.computeBoundingSphere();
    this.group.add(pines);

    // Mist banks and the shimmer inside them.
    const spots = valleyMist(m.Mist, a, land, seed);
    if (spots.length > 0) this.group.add(createMist(spots, m.Mist, seed + 23));
    const sr = rngFor(seed, 24);
    const shimmer: [number, number, number][] = [];
    for (let n = 0; spots.length > 0 && n < m.Shimmer.Count; n++) {
      const s = spots[n % spots.length];
      const ang = sr.range(0, Math.PI * 2);
      const d = Math.sqrt(sr.next()) * s.size * 0.4;
      const x = s.x + Math.cos(ang) * d;
      const z = s.z + Math.sin(ang) * d;
      shimmer.push([x, land.height(x, z) + m.Mist.Lift, z]);
    }
    this.glow = createGlowMotes(shimmer, m.Shimmer, seed + 24);
    this.group.add(this.glow.points);
    this.cragAt = cragSpots;
    this.mistAt = spots.map((p): [number, number] => [p.x, p.z]);
    this.counts = { crags: cragSpots.length, pines: pineSpots.length, mist: spots.length, shimmer: shimmer.length };
  }
}

/** A blocky crag 1 m tall and 1 m across (instances scale it): three faceted rock columns of different
 *  heights, flat-shaded; white (instance colour tints). */
function cragGeometry(): THREE.BufferGeometry {
  const column = (r: number, h: number, dx: number, dz: number, tilt: number, salt: number) => {
    const g = new THREE.CylinderGeometry(r * 0.55, r, h, 6, 3);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      // Same corner, same jitter (twin vertices on seams and caps stay joined).
      const kx = Math.round(x * 1000);
      const kz = Math.round(z * 1000) + Math.round(y * 1000) * 7;
      const j = (hash2(kx, kz, salt) * 2 - 1) * CRAG_JITTER * r;
      const jy = (hash2(kx, kz, salt + 9) * 2 - 1) * CRAG_JITTER * h * 0.5;
      const l = Math.hypot(x, z);
      p.setXYZ(i, l > 1e-4 ? x + (x / l) * j : x, y > h / 2 - 1e-4 ? y + jy : y, l > 1e-4 ? z + (z / l) * j : z);
    }
    const flat = g.toNonIndexed();
    flat.deleteAttribute('uv');
    flat.translate(0, h / 2, 0);
    flat.rotateZ(tilt);
    flat.translate(dx, 0, dz);
    flat.computeVertexNormals(); // non-indexed: one normal per face (flat facets)
    return paint(flat, [0.72, 0.72, 0.72], [1, 1, 1], 0, 1, 0);
  };
  const parts = [column(0.5, 1, 0, 0, 0.04, 1), column(0.34, 0.68, 0.38, 0.12, -0.12, 2), column(0.28, 0.45, -0.32, -0.22, 0.16, 3)];
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('mistveil landmarks: crag parts did not merge');
  return merged;
}
