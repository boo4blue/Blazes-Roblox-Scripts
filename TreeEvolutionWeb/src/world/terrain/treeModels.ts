// Low-poly tree models for the open-world forest, 1 m tall (instances scale them): a conifer of
// stacked cones and a broadleaf with a lumpy crown, each in a detailed version and a simple one for
// distance, plus a bare dead tree (areas such as the mire). One geometry per model with vertex colours and a wind weight (0 on the trunk), drawn with
// the shared foliage material. Proportions are model shape constants; colours come from worldTuning.json.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WorldTreeTuning } from '../../data/worldTypes';

export type TreeKind = 'conifer' | 'broadleaf' | 'dead';
export type TreeDetail = 'near' | 'far';

const TRUNK_SIDES = { near: 6, far: 3 };
// Conifer: [base height, top height, radius] of each cone, bottom to top.
const CONIFER_NEAR: [number, number, number][] = [
  [0.22, 0.6, 0.23],
  [0.42, 0.8, 0.18],
  [0.62, 1.0, 0.12],
];
const CONIFER_FAR: [number, number, number][] = [[0.2, 1.0, 0.21]];
const CONIFER_SIDES = { near: 8, far: 5 };
const CONIFER_TRUNK = { height: 0.3, radius: 0.028 };
// Broadleaf: [centre height, radius, vertical squash, x offset] of each crown blob.
const BROADLEAF_NEAR: [number, number, number, number][] = [
  [0.6, 0.3, 0.72, 0],
  [0.78, 0.22, 0.8, 0.08],
  [0.66, 0.2, 0.8, -0.14],
];
const BROADLEAF_FAR: [number, number, number, number][] = [[0.65, 0.31, 0.75, 0]];
const BROADLEAF_TRUNK = { height: 0.55, radius: 0.035 };
// Dead tree: a tapering trunk and bare limbs, [height on the trunk, length, tilt from upright (rad), yaw (rad)].
const DEAD_TRUNK = { height: 1, radius: 0.04 };
const DEAD_LIMBS_NEAR: [number, number, number, number][] = [
  [0.42, 0.34, 0.9, 0],
  [0.58, 0.28, 0.75, 2.2],
  [0.7, 0.24, 1.0, 4.1],
  [0.82, 0.18, 0.6, 1.1],
];
const DEAD_LIMBS_FAR = DEAD_LIMBS_NEAR.slice(0, 2);
const DEAD_LIMB_RADIUS = 0.35; // × the trunk radius
const DEAD_TOP_SHADE = 1.25; // limbs and the top are a little lighter (weathered)

type Rgb = [number, number, number];

/** Gives a part flat colour by height (bottom -> top of the crown) and a wind weight. */
export function paint(g: THREE.BufferGeometry, bottom: Rgb, top: Rgb, y0: number, y1: number, wind: number): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / Math.max(y1 - y0, 1e-6)));
    for (let k = 0; k < 3; k++) col[i * 3 + k] = bottom[k] + (top[k] - bottom[k]) * t;
    w[i] = wind * t;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('wind', new THREE.BufferAttribute(w, 1));
  return geo;
}

function trunk(height: number, radius: number, color: Rgb, detail: TreeDetail, topRadius = radius * 0.7): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(topRadius, radius, height, TRUNK_SIDES[detail], 1, true);
  g.translate(0, height / 2, 0);
  return paint(g, color, color, 0, 1, 0);
}

export function treeGeometry(kind: TreeKind, detail: TreeDetail, t: WorldTreeTuning): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'dead') {
    const c = t.DeadColor;
    const top: Rgb = [c[0] * DEAD_TOP_SHADE, c[1] * DEAD_TOP_SHADE, c[2] * DEAD_TOP_SHADE];
    parts.push(paint(new THREE.CylinderGeometry(DEAD_TRUNK.radius * 0.3, DEAD_TRUNK.radius, DEAD_TRUNK.height, TRUNK_SIDES[detail], 1, true).translate(0, DEAD_TRUNK.height / 2, 0), c, top, 0, 1, 0));
    for (const [y, len, tilt, yaw] of detail === 'near' ? DEAD_LIMBS_NEAR : DEAD_LIMBS_FAR) {
      const r = DEAD_TRUNK.radius * DEAD_LIMB_RADIUS;
      const g = new THREE.CylinderGeometry(r * 0.4, r, len, TRUNK_SIDES[detail], 1, true);
      g.translate(0, len / 2, 0);
      g.rotateZ(-tilt);
      g.rotateY(yaw);
      g.translate(0, y, 0);
      parts.push(paint(g, top, top, 0, 1, 0));
    }
  } else if (kind === 'conifer') {
    const [lo, hi] = t.ConiferColors;
    parts.push(trunk(CONIFER_TRUNK.height, CONIFER_TRUNK.radius, t.TrunkColor, detail));
    for (const [y0, y1, r] of detail === 'near' ? CONIFER_NEAR : CONIFER_FAR) {
      const g = new THREE.ConeGeometry(r, y1 - y0, CONIFER_SIDES[detail], 1, detail === 'far'); // far: no base (seen from above)
      g.translate(0, (y0 + y1) / 2, 0);
      parts.push(paint(g, lo, hi, CONIFER_NEAR[0][0], 1, t.WindWeight));
    }
  } else {
    const [lo, hi] = t.BroadleafColors;
    parts.push(trunk(BROADLEAF_TRUNK.height, BROADLEAF_TRUNK.radius, t.TrunkColor, detail));
    (detail === 'near' ? BROADLEAF_NEAR : BROADLEAF_FAR).forEach(([y, r, squash, dx], k) => {
      // Only the main blob of a near tree is rounder; the rest stay 20 faces (triangle budget).
      const g = new THREE.IcosahedronGeometry(r, detail === 'near' && k === 0 ? 1 : 0);
      g.scale(1, squash, 1);
      g.translate(dx, y, 0);
      parts.push(paint(g, lo, hi, 0.35, 1, t.WindWeight));
    });
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}
