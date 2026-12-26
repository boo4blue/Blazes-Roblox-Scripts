// Monkey Crown's landmarks (the novel's ape tribe on its mountain, original names): the ape king's
// stone throne on a stepped dais at the centre of the flat summit (Areas[].Shape.Top), facing the
// clearing; giant crown trees round the summit with plank platforms round their trunks; and vines
// hanging from the platforms. Built once. Numbers in worldTuning.json (Landmarks.MonkeyCrown).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial } from '../../../render/materials';
import type { Area } from '../areas';
import { hash2 } from '../noise2';
import { leafyTreeMaterial, paint, treeGeometry } from '../treeModels';
import type { Land } from '../worldHeight';
import { taperedTube } from './mire';
import { rngFor } from './place';

const ROCK_JITTER = 0.12; // of each block's smallest side, per corner
const SHADE = 0.78; // blocks are this dark at their foot
const TREE_TINT: [number, number] = [0.85, 1.1];
const TREE_SINK = 0.5; // m
const ANGLE_JITTER = 0.25; // of the even spacing between crown trees
const PLATFORM_SIDES = 10;
const POST_SIZE = 0.25; // m square
const VINE_SIDES = 4;
const VINE_POINTS = 6;
const VINE_REACH = 0.92; // of the platform radius
const UP = new THREE.Vector3(0, 1, 0);

/** Throne blocks, in Size units, facing +z: [width, height, depth, x, y (centre), z, tilt back (rad)]. */
const THRONE_BLOCKS: [number, number, number, number, number, number, number][] = [
  [1.5, 0.22, 1.3, 0, 0.11, 0, 0], // dais, lower step
  [1.15, 0.2, 1.0, 0, 0.32, -0.05, 0], // upper step
  [0.62, 0.28, 0.5, 0, 0.56, -0.08, 0], // seat
  [0.72, 1.05, 0.2, 0, 0.95, -0.38, 0.12], // back
  [0.16, 0.3, 0.5, -0.39, 0.57, -0.06, 0], // arms
  [0.16, 0.3, 0.5, 0.39, 0.57, -0.06, 0],
  [0.2, 1.4, 0.2, -0.88, 0.7, -0.3, 0], // standing stones either side
  [0.2, 1.4, 0.2, 0.88, 0.7, -0.3, 0],
];
/** Spikes along the top of the back (a crown): x positions, in Size units. */
const CROWN_SPIKES = [-0.24, 0, 0.24];
const SPIKE = { radius: 0.075, height: 0.24 };

export class MonkeyCrownLandmarks {
  readonly group = new THREE.Group();
  readonly counts: { trees: number; platforms: number; vines: number };
  /** Where the throne stands (x, z) and the way it faces (toward the clearing). */
  readonly throneAt: [number, number];
  readonly throneFacing: [number, number];
  /** Crown tree spots (x, z) and heights, for tests and screenshots. */
  readonly treeAt: [number, number, number][];

  constructor(t: WorldTuning, land: Land) {
    const m = t.Landmarks.MonkeyCrown;
    const a = land.areas.find((it) => it.t.Id === m.Area) as Area;
    const seed = t.Landmarks.Seed;
    const len = Math.hypot(a.cx, a.cz) || 1;
    const fx = -a.cx / len;
    const fz = -a.cz / len;
    this.throneAt = [a.cx, a.cz];
    this.throneFacing = [fx, fz];

    // The throne.
    const th = m.Throne;
    const throne = new THREE.Mesh(throneGeometry(th.Color), sharedMaterial('surface'));
    throne.scale.setScalar(th.Size);
    throne.position.set(a.cx, land.height(a.cx, a.cz) - th.Sink, a.cz);
    throne.rotation.y = Math.atan2(fx, fz); // the model faces +z
    throne.castShadow = true;
    throne.receiveShadow = true;
    this.group.add(throne);

    // Crown trees round the summit, evenly spaced, the gap in front of the throne kept open.
    const ct = m.CrownTrees;
    const r = rngFor(seed, 41);
    const front = Math.atan2(fz, fx);
    const step = (Math.PI * 2) / Math.max(1, ct.Count);
    const spots: [number, number, number][] = [];
    for (let i = 0; i < ct.Count; i++) {
      const ang = front + step * (i + 0.5) + r.range(-ANGLE_JITTER, ANGLE_JITTER) * step;
      const d = r.range(ct.Ring[0], ct.Ring[1]);
      const x = a.cx + Math.cos(ang) * d * a.rx;
      const z = a.cz + Math.sin(ang) * d * a.rz;
      const h = r.range(ct.Height[0], ct.Height[1]);
      if (Math.hypot(x - (a.cx + fx * ct.ThroneGap), z - (a.cz + fz * ct.ThroneGap)) < ct.ThroneGap) continue;
      spots.push([x, z, h]);
    }
    const trees = new THREE.InstancedMesh(treeGeometry('broadleaf', 'near', t.Trees, 0, ((ct.Height[0] + ct.Height[1]) / 2) * ct.Spread) /* leaf size: the stretched width */, leafyTreeMaterial(), Math.max(1, spots.length));
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    spots.forEach(([x, z, h], i) => {
      mat.compose(pos.set(x, land.height(x, z) - TREE_SINK, z), q.setFromAxisAngle(UP, r.range(0, Math.PI * 2)), scale.set(h * ct.Spread, h, h * ct.Spread));
      trees.setMatrixAt(i, mat);
      const k = r.range(TREE_TINT[0], TREE_TINT[1]);
      trees.setColorAt(i, colour.setRGB(k, k, k));
    });
    trees.count = spots.length;
    trees.castShadow = true;
    trees.receiveShadow = true;
    trees.computeBoundingSphere();
    this.group.add(trees);

    // Platforms round the trunks and the vines hanging off them (one mesh each, built in world space).
    const pf = m.Platforms;
    const vn = m.Vines;
    const planks: THREE.BufferGeometry[] = [];
    const vines: THREE.BufferGeometry[] = [];
    const vr = rngFor(seed, 42);
    for (const [x, z, h] of spots) {
      const y = land.height(x, z) - TREE_SINK + pf.At * h;
      const R = pf.Radius * h;
      planks.push(platformGeometry(R, pf.Thickness, pf.Posts, pf.PostHeight, pf.Color, x, y, z));
      for (let v = 0; v < vn.PerTree; v++) {
        const ang = vr.range(0, Math.PI * 2);
        const top = new THREE.Vector3(x + Math.cos(ang) * R * VINE_REACH, y - pf.Thickness, z + Math.sin(ang) * R * VINE_REACH);
        const length = Math.min(vr.range(vn.Length[0], vn.Length[1]), y - land.height(top.x, top.z) - 0.5);
        if (length <= 0.5) continue;
        vines.push(vineGeometry(top, length, vn.Radius, vn.Sway, vr.range(0, Math.PI * 2), vn.Color));
      }
    }
    const merge = (parts: THREE.BufferGeometry[], what: string) => {
      const g = mergeGeometries(parts);
      if (!g) throw new Error(`monkey crown landmarks: ${what} did not merge`);
      return g;
    };
    if (planks.length > 0) {
      const mesh = new THREE.Mesh(merge(planks, 'platforms'), sharedMaterial('surface'));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    if (vines.length > 0) {
      const mesh = new THREE.Mesh(merge(vines, 'vines'), sharedMaterial('surface'));
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.treeAt = spots;
    this.counts = { trees: spots.length, platforms: planks.length, vines: vines.length };
  }
}

/** A rough stone block w × h × d centred at the origin: corners jittered (shared corners alike), flat-shaded. */
export function rockBox(w: number, h: number, d: number, salt: number, colour: Rgb): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const j = Math.min(w, h, d) * ROCK_JITTER;
  for (let i = 0; i < p.count; i++) {
    const kx = Math.round(p.getX(i) * 1000);
    const kz = Math.round(p.getZ(i) * 1000) + Math.round(p.getY(i) * 1000) * 7;
    p.setXYZ(i, p.getX(i) + (hash2(kx, kz, salt) * 2 - 1) * j, p.getY(i) + (hash2(kx, kz, salt + 5) * 2 - 1) * j, p.getZ(i) + (hash2(kx, kz, salt + 9) * 2 - 1) * j);
  }
  const flat = g.toNonIndexed();
  flat.deleteAttribute('uv');
  flat.computeVertexNormals();
  const dark: Rgb = [colour[0] * SHADE, colour[1] * SHADE, colour[2] * SHADE];
  return paint(flat, dark, colour, -h / 2, h / 2, 0);
}

/** The throne, 1 unit = Throne.Size m, facing +z, standing on y = 0. */
function throneGeometry(colour: Rgb): THREE.BufferGeometry {
  const parts = THRONE_BLOCKS.map(([w, h, d, x, y, z, tilt], i) => {
    const g = rockBox(w, h, d, 60 + i, colour);
    g.rotateX(-tilt);
    g.translate(x, y, z);
    return g;
  });
  const [, bh, , , by, bz, btilt] = THRONE_BLOCKS[3];
  for (const x of CROWN_SPIKES) {
    const c = new THREE.ConeGeometry(SPIKE.radius, SPIKE.height, 4);
    const flat = c.toNonIndexed();
    flat.deleteAttribute('uv');
    flat.computeVertexNormals();
    flat.translate(x, by + bh / 2 + SPIKE.height / 2 - 0.02, bz - Math.sin(btilt) * bh * 0.5);
    parts.push(paint(flat, colour, colour, 0, 1, 0));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('monkey crown landmarks: throne did not merge');
  return merged;
}

/** A plank disc of radius R round (x, y, z) (its top at y) with posts standing round its edge. */
function platformGeometry(R: number, thick: number, posts: number, postHeight: number, colour: Rgb, x: number, y: number, z: number): THREE.BufferGeometry {
  const dark: Rgb = [colour[0] * SHADE, colour[1] * SHADE, colour[2] * SHADE];
  const disc = new THREE.CylinderGeometry(R, R * 0.92, thick, PLATFORM_SIDES).toNonIndexed();
  disc.deleteAttribute('uv');
  disc.computeVertexNormals();
  disc.translate(x, y - thick / 2, z);
  const parts = [paint(disc, dark, colour, y - thick, y, 0)];
  for (let i = 0; i < posts && postHeight > 0; i++) {
    const ang = (i / posts) * Math.PI * 2;
    const post = new THREE.BoxGeometry(POST_SIZE, postHeight, POST_SIZE).toNonIndexed();
    post.deleteAttribute('uv');
    post.translate(x + Math.cos(ang) * R * 0.94, y + postHeight / 2, z + Math.sin(ang) * R * 0.94);
    parts.push(paint(post, dark, colour, y, y + postHeight, 0));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('monkey crown landmarks: platform did not merge');
  return merged;
}

/** A vine hanging `length` m from `top`, swaying out by up to `sway` m (one S-curve), thinning toward its end. */
function vineGeometry(top: THREE.Vector3, length: number, radius: number, sway: number, yaw: number, colour: Rgb): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i < VINE_POINTS; i++) {
    const u = i / (VINE_POINTS - 1);
    const off = Math.sin(u * Math.PI * 1.5) * sway * u;
    pts.push(new THREE.Vector3(top.x + Math.cos(yaw) * off, top.y - u * length, top.z + Math.sin(yaw) * off));
    radii.push(radius * (1 - 0.5 * u));
  }
  const g = taperedTube(pts, radii, VINE_SIDES);
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const dark: Rgb = [colour[0] * SHADE, colour[1] * SHADE, colour[2] * SHADE];
  return paint(flat, colour, dark, top.y - length, top.y, 0);
}
