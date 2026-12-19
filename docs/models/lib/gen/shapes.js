// Primitive shapes, matching the monster models (faceted, 6-sided cones and cylinders).
import * as THREE from '../three.js';
import { T } from './tuning.js';

const S = T.shapes.sides;
const make = {
  ball: () => new THREE.IcosahedronGeometry(0.5, T.shapes.ballDetail),
  low: () => new THREE.IcosahedronGeometry(0.5, 0),
  cone: () => new THREE.ConeGeometry(0.5, 1, S),
  cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, S),
  taper: () => new THREE.CylinderGeometry(0.32, 0.5, 1, S), // trunks and stems: narrower at the top
  box: () => new THREE.BoxGeometry(1, 1, 1),
  gem: () => new THREE.OctahedronGeometry(0.5, 0),
  disc: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
  blade: () => new THREE.ConeGeometry(0.5, 1, T.shapes.bladeSides), // grass blades, needles, thorns
  stick: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 4), // thin stems
  // World shapes. All convex, all inside the unit box (-0.5..0.5) so `size` is the true size.
  dodec: () => new THREE.DodecahedronGeometry(0.5, 0), // boulders
  pyr: () => new THREE.ConeGeometry(0.5, 1, 4).rotateY(Math.PI / 4).scale(Math.SQRT2, 1, Math.SQRT2), // square pyramid filling the box
  oct: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8), // round-ish posts, tanks, towers
  frust: () => new THREE.CylinderGeometry(0.35, 0.5, 1, 8), // tapered 8-sided (pots, chimneys, mounds)
  slab: () => new THREE.CylinderGeometry(0.42, 0.5, 1, 6), // bevelled hex slab (stepping stones, plinths)
  // Roof/wedge: a triangular prism. Length along X, triangle across Z with its peak at the top (y = 0.5).
  wedge: () => { const g = new THREE.BufferGeometry(), v = [];
    const A = [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]]; // (z, y) of the triangle
    const P = (x, k) => [x, A[k][1], A[k][0]];
    const tri = (a, b, c) => v.push(...a, ...c, ...b);
    tri(P(-0.5, 0), P(-0.5, 2), P(-0.5, 1)); tri(P(0.5, 0), P(0.5, 1), P(0.5, 2));
    for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; tri(P(-0.5, k), P(-0.5, n), P(0.5, n)); tri(P(-0.5, k), P(0.5, n), P(0.5, k)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; },
  // Ramp: a right-angle prism (slopes, stairs sides, lean-to roofs). Low edge at -Z, high edge at +Z.
  ramp: () => { const g = new THREE.BufferGeometry(), v = [];
    const A = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]];
    const P = (x, k) => [x, A[k][1], A[k][0]];
    const tri = (a, b, c) => v.push(...a, ...c, ...b);
    tri(P(-0.5, 0), P(-0.5, 2), P(-0.5, 1)); tri(P(0.5, 0), P(0.5, 1), P(0.5, 2));
    for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; tri(P(-0.5, k), P(-0.5, n), P(0.5, n)); tri(P(-0.5, k), P(0.5, n), P(0.5, k)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g; },
  // Dome: a closed half-ellipsoid (flat base at y = -0.5, top at y = 0.5).
  dome: () => new THREE.LatheGeometry([[0, -0.5], [0.5, -0.5], [0.48, -0.25], [0.42, 0], [0.32, 0.22], [0.18, 0.4], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y)), 8),
};
const cache = {};
export function shape(name) {
  if (cache[name]) return cache[name];
  const f = make[name];
  if (!f) throw new Error(`Unknown shape ${name}`);
  let g = f();
  for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a);
  // Weld vertices that share a position (to 1e-5), keeping the first, as three's mergeVertices does.
  const src = g.attributes.position.array, n = g.index ? g.index.count : src.length / 3, seen = new Map(), pv = [], idx = [];
  for (let k = 0; k < n; k++) {
    const i = g.index ? g.index.array[k] : k, key = `${Math.round(src[i * 3] * 1e5)},${Math.round(src[i * 3 + 1] * 1e5)},${Math.round(src[i * 3 + 2] * 1e5)}`;
    if (!seen.has(key)) { seen.set(key, pv.length / 3); pv.push(src[i * 3], src[i * 3 + 1], src[i * 3 + 2]); }
    idx.push(seen.get(key));
  }
  const pos = new Float32Array(pv);
  // Face planes (for the inside test of the floating-part check). Every shape here is convex.
  const planes = [], v = [0, 1, 2].map(() => new THREE.Vector3());
  for (let i = 0; i < idx.length; i += 3) {
    for (let k = 0; k < 3; k++) v[k].fromArray(pos, idx[i + k] * 3);
    const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize(); planes.push([n.x, n.y, n.z, -n.dot(v[0])]);
  }
  cache[name] = { pos, idx, planes };
  return cache[name];
}
