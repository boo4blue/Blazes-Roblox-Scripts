// Stylised scenery tree shapes (the fluffy leaf-card style), 1 m tall (instances scale them). Each kind has
// a few seeded variants: trunks taper, wander a little and flare into roots at the ground; broadleaf
// canopies are a cloud of round overlapping leaf puffs on short branches; conifers are a stack of
// squashed round puffs shrinking to a small top puff; dead trees have bent bare limbs. Every puff shades as
// one soft ball (render/foliageShader.ts) and, on High and Medium, is wrapped in alpha-cut leaf cards. Near models carry small rocks and grass
// blades at the foot (grounding). Leaf vertices are coloured cool and dark low / inside the canopy, warm
// and light on top, each clump a little different. Attributes for render/foliageShader.ts: colour, `wind`
// (0 at the base .. 1 at the top), `leaf` (1 on leaves), `clump` (the leaf's clump centre). Leaf cards
// (High and Medium) fringe the same clumps, from the same seed. Numbers: TreeShape in webTuning.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TreeShape } from '../../config/webTuning';

export type ShapeKind = 'conifer' | 'broadleaf' | 'dead';
export type ShapeDetail = 'near' | 'far';
type Rgb = readonly [number, number, number];

export interface TreePalette {
  trunk: Rgb;
  /** Leaves at the bottom / inside and at the top of the canopy (dead trees: bark at the base / top). */
  low: Rgb;
  high: Rgb;
}

/** Small seeded generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const KIND_SEED: Record<ShapeKind, number> = { conifer: 101, broadleaf: 211, dead: 307 };
const seedOf = (kind: ShapeKind, variant: number) => KIND_SEED[kind] * 7919 + variant * 104729 + 17;

export function variantCount(kind: ShapeKind): number {
  return kind === 'dead' ? TreeShape.deadVariants : TreeShape.variants;
}

const mix = (a: Rgb, b: Rgb, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** One part's attributes. `colour` gets the vertex position and its outward (clump) direction. */
interface PartLook {
  leaf: 0 | 1;
  clump?: THREE.Vector3;
  /** The whole tree's crown centre (leaves): the shader blends leaf normals towards it too (FoliageLook.crownNormals). */
  crown?: THREE.Vector3;
  colour: (p: THREE.Vector3, out: THREE.Vector3) => [number, number, number];
}

const tmpP = new THREE.Vector3();
const tmpO = new THREE.Vector3();

/** Non-indexed, normals kept, uv dropped (unless keepUv); adds color, wind, leaf, clump, crown (xyz the crown
 *  centre, w 0 = use it; 1 = none, which is also what a model without the attribute reads). */
function finish(g: THREE.BufferGeometry, look: PartLook, keepUv = false): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (!keepUv && geo.getAttribute('uv')) geo.deleteAttribute('uv');
  const p = geo.getAttribute('position');
  const n = p.count;
  const col = new Float32Array(n * 3);
  const wind = new Float32Array(n);
  const leaf = new Float32Array(n).fill(look.leaf);
  const clump = new Float32Array(n * 3);
  const crown = new Float32Array(n * 4);
  const cr = look.crown;
  const c = look.clump ?? new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    tmpP.fromBufferAttribute(p, i);
    tmpO.copy(tmpP).sub(c);
    if (tmpO.lengthSq() < 1e-10) tmpO.set(0, 1, 0);
    tmpO.normalize();
    const rgb = look.colour(tmpP, tmpO);
    col.set(rgb, i * 3);
    wind[i] = Math.pow(clamp01(tmpP.y), 1.5);
    clump.set([c.x, c.y, c.z], i * 3);
    crown.set(cr ? [cr.x, cr.y, cr.z, 0] : [0, 0, 0, 1], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('wind', new THREE.BufferAttribute(wind, 1));
  geo.setAttribute('leaf', new THREE.BufferAttribute(leaf, 1));
  geo.setAttribute('clump', new THREE.BufferAttribute(clump, 3));
  geo.setAttribute('crown', new THREE.BufferAttribute(crown, 4));
  return geo;
}

/** A tube through `spine` points with these radii; ring 0 optionally fluted (root flare). Open ends. */
function tube(spine: THREE.Vector3[], radii: number[], sides: number, flutes = 0, twist = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  for (let r = 0; r < spine.length; r++) {
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2 + twist;
      const k = r === 0 && flutes > 0 ? (j % 2 === 0 ? 1 + flutes : 1 - flutes * 0.4) : 1;
      pos.push(spine[r].x + Math.cos(a) * radii[r] * k, spine[r].y, spine[r].z + Math.sin(a) * radii[r] * k);
    }
  }
  for (let r = 0; r < spine.length - 1; r++) {
    for (let j = 0; j < sides; j++) {
      const a = r * sides + j;
      const b = r * sides + ((j + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      index.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Root buttresses from the trunk's foot, out and down below the ground (3-sided wedges). */
function roots(base: THREE.Vector3, trunkRadius: number, look: PartLook, rand: () => number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const start = rand() * Math.PI * 2;
  for (let k = 0; k < TreeShape.roots; k++) {
    const a = start + (k / TreeShape.roots) * Math.PI * 2 + (rand() * 2 - 1) * 0.3;
    const reach = TreeShape.rootReach * (0.75 + rand() * 0.5);
    const from = new THREE.Vector3(base.x + Math.cos(a) * trunkRadius * 0.6, TreeShape.rootHeight * (0.8 + rand() * 0.4), base.z + Math.sin(a) * trunkRadius * 0.6);
    const to = new THREE.Vector3(base.x + Math.cos(a) * reach, -TreeShape.rootDepth, base.z + Math.sin(a) * reach);
    parts.push(finish(tube([from, to], [trunkRadius * 0.55, trunkRadius * 0.12], 3, 0, a), look));
  }
  return parts;
}

/** A bent trunk spine from the ground to `top` with this many rings (wander from the seed). */
function spine(heights: number[], lean: THREE.Vector2, rand: () => number): THREE.Vector3[] {
  const top = heights[heights.length - 1];
  return heights.map((y, i) => {
    const t = y / top;
    const wobble = i === 0 || i === heights.length - 1 ? 0 : (rand() * 2 - 1) * TreeShape.bend;
    return new THREE.Vector3(lean.x * t * t + wobble, y, lean.y * t * t + wobble * 0.7);
  });
}

function barkLook(p: TreePalette, rand: () => number): PartLook {
  const band = 0.06 + rand() * 0.04;
  const moss: Rgb = [TreeShape.grassColor[0] * 0.8, TreeShape.grassColor[1] * 0.8, TreeShape.grassColor[2] * 0.8];
  return {
    leaf: 0,
    colour: (v) => {
      // Darker bark banding up the trunk, mossy green at the foot.
      const stripe = 1 + Math.sin(v.y * 90) * band;
      const c = mix(p.trunk, moss, clamp01(1 - v.y / 0.07) * 0.55);
      return [c[0] * stripe, c[1] * stripe, c[2] * stripe];
    },
  };
}

/** Leaf colour: cool / dark low and inside the canopy, warm / light on top; this clump a little off. */
function leafLook(p: TreePalette, centre: THREE.Vector3, axis: THREE.Vector3, y0: number, y1: number, rand: () => number): PartLook {
  const j = TreeShape.clumpHueJitter;
  const k: [number, number, number] = [1 + (rand() * 2 - 1) * j, 1 + (rand() * 2 - 1) * j * 0.6, 1 + (rand() * 2 - 1) * j];
  const outward = new THREE.Vector3();
  return {
    leaf: 1,
    clump: centre.clone(),
    colour: (v, out) => {
      const t = clamp01((v.y - y0) / Math.max(y1 - y0, 1e-6));
      outward.set(v.x - axis.x, (v.y - axis.y) * 0.6, v.z - axis.z);
      if (outward.lengthSq() < 1e-8) outward.set(0, 1, 0);
      const facing = outward.normalize().dot(out) * 0.5 + 0.5; // 0 facing the trunk .. 1 facing out
      const shade = TreeShape.clumpShadeInner + (1 - TreeShape.clumpShadeInner) * facing;
      const c = mix(p.low, p.high, t * 0.75 + Math.max(0, out.y) * 0.25);
      return [c[0] * shade * k[0], c[1] * shade * k[1], c[2] * shade * k[2]];
    },
  };
}

/** A round leaf puff, rotated, corners pushed in / out a little: a dodecahedron (round from every side at 36
 *  triangles, no pointed tip like a bare icosahedron; the sphere normals and leaf cards hide its facets). */
function clumpGeometry(r: number, squash: number, rand: () => number): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const p = g.getAttribute('position');
  const jitter = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let s = jitter.get(key);
    if (s === undefined) {
      s = 1 + (rand() * 2 - 1) * TreeShape.clumpJitter;
      jitter.set(key, s);
    }
    p.setXYZ(i, p.getX(i) * s * r, p.getY(i) * s * r * squash, p.getZ(i) * s * r);
  }
  g.rotateY(rand() * Math.PI * 2);
  g.rotateX((rand() * 2 - 1) * 0.2);
  g.computeVertexNormals();
  return g;
}

/** Rocks and grass blades at the foot of a near tree. */
function groundBits(rand: () => number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const rock = TreeShape.rockColor;
  for (let i = 0; i < TreeShape.rocks; i++) {
    const g = new THREE.OctahedronGeometry(0.016 + rand() * 0.01, 0);
    g.scale(1.3, 0.7, 1);
    g.rotateY(rand() * Math.PI);
    const a = rand() * Math.PI * 2;
    const d = 0.06 + rand() * 0.035;
    g.translate(Math.cos(a) * d, 0.032, Math.sin(a) * d);
    const shade = 0.85 + rand() * 0.3;
    parts.push(finish(g, { leaf: 0, colour: (v) => [rock[0] * shade * (0.8 + v.y * 6), rock[1] * shade * (0.8 + v.y * 6), rock[2] * shade * (0.8 + v.y * 6)] }));
  }
  const grass = TreeShape.grassColor;
  const pos: number[] = [];
  for (let i = 0; i < TreeShape.grassBlades; i++) {
    const a = rand() * Math.PI * 2;
    const d = 0.045 + rand() * 0.05;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const w = 0.006;
    const h = 0.045 + rand() * 0.03;
    const lean = (rand() * 2 - 1) * 0.015;
    const ta = a + Math.PI / 2;
    pos.push(x - Math.cos(ta) * w, 0.02, z - Math.sin(ta) * w, x + Math.cos(ta) * w, 0.02, z + Math.sin(ta) * w, x + lean, 0.02 + h, z + lean);
  }
  const blades = new THREE.BufferGeometry();
  blades.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blades.computeVertexNormals();
  parts.push(finish(blades, { leaf: 0, colour: (v) => mix([grass[0] * 0.6, grass[1] * 0.6, grass[2] * 0.6], [grass[0] * 1.4, grass[1] * 1.35, grass[2] * 1.2], clamp01((v.y - 0.02) / 0.07)) }));
  return parts;
}

interface Clump {
  centre: THREE.Vector3;
  r: number;
  squash: number;
}

interface BroadleafLayout {
  trunk: THREE.Vector3[];
  radii: number[];
  fork: THREE.Vector3;
  clumps: Clump[];
}

const BROADLEAF_TRUNK_RADIUS = 0.034;
const BROADLEAF_FORK = 0.45; // fork height (fraction)
const BROADLEAF_TOP = 0.7; // the top puff's centre

interface Branch {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius: number;
}

const DEG = Math.PI / 180;
const dirOf = (yaw: number, tilt: number) => new THREE.Vector3(Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw));

function broadleafLayout(variant: number, detail: ShapeDetail): BroadleafLayout & { limbs: Branch[] } {
  const rand = rng(seedOf('broadleaf', variant));
  const lean = new THREE.Vector2((rand() * 2 - 1) * 0.05, (rand() * 2 - 1) * 0.05);
  const forkY = BROADLEAF_FORK + (rand() * 2 - 1) * 0.04;
  const heights = detail === 'near' ? [0, 0.05, forkY * 0.55, forkY] : [0, forkY];
  const trunk = spine(heights, lean, rand);
  const r0 = BROADLEAF_TRUNK_RADIUS * (0.9 + rand() * 0.25);
  const radii = detail === 'near' ? [r0 * TreeShape.flare, r0 * 1.2, r0 * 0.95, r0 * 0.75] : [r0, r0 * 0.75];
  const fork = trunk[trunk.length - 1].clone();
  const full = TreeShape.canopyGap;
  const sq = TreeShape.puffSquash;
  const clumps: Clump[] = [];
  const limbs: Branch[] = [];
  // The big top puff over the fork.
  const top = new THREE.Vector3(fork.x * 1.15, BROADLEAF_TOP + rand() * 0.04, fork.z * 1.15);
  clumps.push({ centre: top, r: (0.21 + rand() * 0.03) * full, squash: sq });
  if (detail === 'far') {
    // One big puff for the whole canopy (cheap: far trees are most of the forest).
    clumps[0] = { centre: new THREE.Vector3(top.x, 0.66, top.z), r: TreeShape.farPuff * full, squash: sq };
    return { trunk, radii, fork, clumps, limbs };
  }
  const rBranch = radii[radii.length - 1];
  limbs.push({ from: fork.clone(), to: top.clone().lerp(fork, 0.4), radius: rBranch * 0.8 });
  // Side puffs on short branches, spread around; a filler puff between each pair (one cloud, few gaps).
  const start = rand() * Math.PI * 2;
  const n = TreeShape.branches;
  const ends: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const yaw = start + (k / n) * Math.PI * 2 + (rand() * 2 - 1) * 0.3;
    const [a0, a1] = TreeShape.branchAngleDeg;
    const [l0, l1] = TreeShape.branchLength;
    const from = fork.clone().add(new THREE.Vector3(0, -0.02 - rand() * 0.03, 0));
    const to = from.clone().addScaledVector(dirOf(yaw, (a0 + (a1 - a0) * rand()) * DEG), l0 + (l1 - l0) * rand());
    limbs.push({ from, to, radius: rBranch * 0.85 });
    clumps.push({ centre: to.clone(), r: (0.15 + rand() * 0.04) * full, squash: sq });
    ends.push(to);
  }
  for (let k = 0; k < Math.min(TreeShape.twigs, n); k++) {
    const a = ends[k];
    const b = ends[(k + 1) % n];
    const mid = a.clone().lerp(b, 0.5).lerp(top, 0.35);
    const out = new THREE.Vector3(mid.x - fork.x, 0, mid.z - fork.z).normalize().multiplyScalar(0.05);
    clumps.push({ centre: mid.add(out), r: (0.13 + rand() * 0.03) * full, squash: sq });
  }
  return { trunk, radii, fork, clumps, limbs };
}

function broadleaf(variant: number, detail: ShapeDetail, p: TreePalette, metres?: number): THREE.BufferGeometry[] {
  const rand = rng(seedOf('broadleaf', variant) + 5);
  const L = broadleafLayout(variant, detail);
  const sides = TreeShape.trunkSides[detail];
  const parts: THREE.BufferGeometry[] = [];
  const bark = barkLook(p, rand);
  parts.push(finish(tube(L.trunk, L.radii, sides, detail === 'near' ? TreeShape.flareFlutes : 0), bark));
  if (detail === 'near') parts.push(...roots(L.trunk[0], L.radii[1], bark, rand));
  for (const b of L.limbs) {
    // Slight upward bow; ends inside its clump so the wood reads up to the leaves.
    const mid = b.from.clone().lerp(b.to, 0.5).add(new THREE.Vector3(0, 0.015, 0));
    parts.push(finish(tube([b.from, mid, b.to], [b.radius, b.radius * 0.65, b.radius * 0.3], 3, 0, 0.5), bark));
  }
  const axis = new THREE.Vector3(L.fork.x, 0.68, L.fork.z);
  for (const c of L.clumps) {
    if (!TreeShape.leafPuffs) {
      parts.push(...clumpCards(c, axis, 0.45, p, rand, detail === 'far' ? TreeShape.farCards : TreeShape.cardsPerClumpFill, true, detail === 'far' ? undefined : metres));
      continue;
    }
    const g = clumpGeometry(c.r, c.squash, rand);
    g.translate(c.centre.x, c.centre.y, c.centre.z);
    parts.push(finish(g, leafLook(p, c.centre, axis, 0.45, 1, rand)));
  }
  return parts;
}

interface Tier {
  y0: number;
  y1: number;
  r: number;
  twist: number;
}

const CONIFER_TRUNK_RADIUS = 0.026;
const CONIFER_FIRST = 0.22; // the lowest puff's centre
const CONIFER_LAST = 0.84; // the highest tier's centre (a small tip puff sits above)

function coniferTiers(variant: number, detail: ShapeDetail): { tiers: Tier[]; lean: THREE.Vector2; rand: () => number } {
  const rand = rng(seedOf('conifer', variant));
  const lean = new THREE.Vector2((rand() * 2 - 1) * 0.025, (rand() * 2 - 1) * 0.025);
  const n = TreeShape.coniferTiers[detail];
  const first = CONIFER_FIRST + (rand() * 2 - 1) * 0.03;
  const tiers: Tier[] = [];
  if (detail === 'far') {
    // One tall puff (cheap: far trees are most of the forest); y0 is its centre, r its width.
    const y = (first + CONIFER_LAST) / 2;
    return { tiers: [{ y0: y, y1: y, r: TreeShape.farPuff * (0.92 + rand() * 0.16), twist: 0 }], lean, rand };
  }
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1);
    const y0 = first + (CONIFER_LAST - first) * f;
    const r = (0.24 - f * 0.15) * (0.92 + rand() * 0.16);
    tiers.push({ y0, y1: y0, r, twist: rand() * Math.PI * 2 });
  }
  const last = tiers[tiers.length - 1];
  if (detail === 'near') tiers.push({ y0: last.y0 + last.r * 0.7, y1: last.y0 + last.r * 0.7, r: last.r * 0.55, twist: rand() * Math.PI * 2 });
  return { tiers, lean, rand };
}

/** A tier's puff centre (follows the trunk's lean). */
const tierCentre = (t: Tier, lean: THREE.Vector2) => new THREE.Vector3(lean.x * t.y0 * t.y0, t.y0, lean.y * t.y0 * t.y0);

function conifer(variant: number, detail: ShapeDetail, p: TreePalette, metres?: number): THREE.BufferGeometry[] {
  const { tiers, lean, rand } = coniferTiers(variant, detail);
  const parts: THREE.BufferGeometry[] = [];
  const r0 = CONIFER_TRUNK_RADIUS * (0.9 + rand() * 0.2);
  const heights = detail === 'near' ? [0, 0.04, 0.32, 0.78] : [0, 0.6]; // the top stays inside the puffs
  const radii = detail === 'near' ? [r0 * TreeShape.flare, r0 * 1.15, r0 * 0.8, r0 * 0.35] : [r0, r0 * 0.5];
  const trunkSpine = spine(heights, lean, rand);
  const bark = barkLook(p, rand);
  parts.push(finish(tube(trunkSpine, radii, TreeShape.trunkSides[detail], detail === 'near' ? TreeShape.flareFlutes : 0), bark));
  if (detail === 'near') parts.push(...roots(trunkSpine[0], radii[1], bark, rand));
  const axis = new THREE.Vector3(0, 0.55, 0);
  for (const t of tiers) {
    const c = tierCentre(t, lean);
    const squash = detail === 'far' ? TreeShape.farConiferSquash : TreeShape.coniferSquash;
    if (!TreeShape.leafPuffs) {
      parts.push(...clumpCards({ centre: c, r: t.r, squash }, axis, CONIFER_FIRST - 0.1, p, rand, detail === 'far' ? TreeShape.farCards : TreeShape.cardsPerClumpFill, true, detail === 'far' ? undefined : metres));
      continue;
    }
    const g = clumpGeometry(t.r, squash, rand);
    g.translate(c.x, c.y, c.z);
    parts.push(finish(g, leafLook(p, c, axis, CONIFER_FIRST - 0.1, 1, rand)));
  }
  return parts;
}

const DEAD_TRUNK_RADIUS = 0.04;
const DEAD_LIMBS = { near: 4, far: 2 };

function dead(variant: number, detail: ShapeDetail, p: TreePalette): THREE.BufferGeometry[] {
  const rand = rng(seedOf('dead', variant));
  const lean = new THREE.Vector2((rand() * 2 - 1) * 0.06, (rand() * 2 - 1) * 0.06);
  const heights = detail === 'near' ? [0, 0.05, 0.45, 0.8, 1] : [0, 1];
  const r0 = DEAD_TRUNK_RADIUS;
  const radii = detail === 'near' ? [r0 * TreeShape.flare, r0 * 1.1, r0 * 0.75, r0 * 0.45, r0 * 0.18] : [r0, r0 * 0.25];
  const trunkSpine = spine(heights, lean, rand);
  const look: PartLook = {
    leaf: 0,
    colour: (v) => {
      const c = mix(p.low, p.high, clamp01(v.y));
      const stripe = 1 + Math.sin(v.y * 70) * 0.07;
      return [c[0] * stripe, c[1] * stripe, c[2] * stripe];
    },
  };
  const parts = [finish(tube(trunkSpine, radii, TreeShape.trunkSides[detail], detail === 'near' ? TreeShape.flareFlutes : 0), look)];
  if (detail === 'near') parts.push(...roots(trunkSpine[0], radii[1], look, rand));
  const n = DEAD_LIMBS[detail];
  const start = rand() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const y = 0.4 + (k / n) * 0.42 + rand() * 0.04;
    const yaw = start + k * 2.4 + rand() * 0.6;
    const len = 0.32 - (k / n) * 0.14;
    const from = new THREE.Vector3(lean.x * y * y, y, lean.y * y * y);
    const dir = new THREE.Vector3(Math.cos(yaw), 0.7 + rand() * 0.5, Math.sin(yaw)).normalize();
    const mid = from.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(0, -0.02, 0));
    const end = from.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, 0.05, 0));
    const r = r0 * 0.4 * (1 - y * 0.4);
    const pts = detail === 'near' ? [from, mid, end] : [from, end];
    const rr = detail === 'near' ? [r, r * 0.6, r * 0.2] : [r, r * 0.2];
    parts.push(finish(tube(pts, rr, detail === 'near' ? 4 : 3), look));
  }
  return parts;
}

/** One tree model (merged; 1 m tall, base at the origin). `metres`: the height it is drawn at, so its leaf cards
 *  come out TreeShape.leafCardMetres across whatever the tree's size (bigger trees get more clusters, not bigger
 *  leaves; near detail only, far trees keep their few big cards). Default TreeShape.leafRefHeight. */
export function buildTree(kind: ShapeKind, detail: ShapeDetail, variant: number, palette: TreePalette, metres = TreeShape.leafRefHeight): THREE.BufferGeometry {
  const parts = kind === 'conifer' ? conifer(variant, detail, palette, metres) : kind === 'broadleaf' ? broadleaf(variant, detail, palette, metres) : dead(variant, detail, palette);
  if (detail === 'near') parts.push(...groundBits(rng(seedOf(kind, variant) + 99)));
  // Leaf cards carry uvs; everything else points at the leaf picture's opaque centre (the shadow pass alpha-tests
  // the whole tree, so bark must sample an opaque texel; the main pass only applies the picture to leaves).
  for (const g of parts) {
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2).fill(0.5), 2));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error(`tree ${kind} ${variant}: parts do not merge`);
  merged.computeBoundingSphere();
  return merged;
}

/** Leaf cards spread over (fill = false: on the puff's surface) or through (fill = true: between cardInner and
 *  cardOut × its radius, the canopy when there are no puffs) one clump, facing out from its centre at random
 *  turns; normals point out from the centre so the clump shades as one soft volume. `axis` is the middle of the
 *  whole crown: leaf normals also lean out from it in the shader, and clusters deep in their clump or on the
 *  crown's underside are baked darker (TreeShape.aoDeep / aoUnder). */
function clumpCards(s: Clump, axis: THREE.Vector3, y0: number, palette: TreePalette, rand: () => number, base: number, fill: boolean, metres?: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const { count, card } = metres === undefined ? { count: base, card: s.r * TreeShape.cardSize } : clusterPlan(s.r, base, metres);
  for (let k = 0; k < count; k++) {
    const size = card * (0.8 + rand() * 0.4);
    // A cluster of 3 squares through one centre: two upright, crossing at cardCross, and one lying sideways
    // through the middle of both, so the leaves show from every side.
    const sq = [new THREE.PlaneGeometry(size, size), new THREE.PlaneGeometry(size, size), new THREE.PlaneGeometry(size, size)];
    sq[1].rotateY(TreeShape.cardCross);
    sq[2].rotateX(Math.PI / 2);
    const g = mergeGeometries(sq)!;
    sq.forEach((q) => q.dispose());
    // Spread evenly round the clump (golden-angle spiral, jittered), fewer underneath.
    const t = (k + 0.5) / count;
    const a = k * 2.39996 + rand() * 0.6;
    const up = 1 - 1.7 * t + (rand() * 2 - 1) * 0.1;
    const out = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize();
    g.lookAt(out);
    g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(out, rand() * Math.PI));
    const d = s.r * (fill ? TreeShape.cardInner + (TreeShape.cardOut - TreeShape.cardInner) * Math.sqrt(rand()) : TreeShape.cardOut);
    const at = s.centre.clone().add(new THREE.Vector3(out.x * d, out.y * d * s.squash, out.z * d));
    g.translate(at.x, at.y, at.z);
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      tmpP.fromBufferAttribute(pos, i).sub(s.centre).normalize();
      nor.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
    }
    const look = leafLook(palette, s.centre, axis, y0, 1, rand);
    look.crown = axis;
    const part = finish(g, look, true);
    // Baked shade: deeper in the clump -> darker; on the crown's underside -> darker.
    const depth = fill ? Math.min(1, Math.max(0, (d / s.r - TreeShape.cardInner) / (TreeShape.cardOut - TreeShape.cardInner))) : 1;
    const under = Math.max(0, -tmpO.copy(at).sub(axis).normalize().y);
    const ao = (TreeShape.aoDeep + (1 - TreeShape.aoDeep) * depth) * (1 - TreeShape.aoUnder * under);
    const col = part.getAttribute('color');
    for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * ao, col.getY(i) * ao, col.getZ(i) * ao);
    parts.push(part);
  }
  return parts;
}

/** How many card clusters fill a clump of radius r (model units) on a tree drawn `metres` tall, and their card
 *  size, so a card is TreeShape.leafCardMetres across in the world: the clusters grow with the clump's area
 *  instead of the cards growing (user, 2026-12-19). Capped at leafMaxClusterScale × base (very big crowns then
 *  get somewhat bigger cards) and at least leafMinClusters. */
export function clusterPlan(r: number, base: number, metres: number): { count: number; card: number } {
  const natural = r * TreeShape.cardSize; // the card size at `base` clusters
  const want = TreeShape.leafCardMetres / metres;
  const count = Math.round(Math.min(base * TreeShape.leafMaxClusterScale, Math.max(TreeShape.leafMinClusters, base * (natural / want) ** 2)));
  return { count, card: Math.max(want, natural / Math.sqrt(count / base)) };
}

/** A round crown of leaf card clusters (no puff) for other tree-like models (the Elder Grove giants): clusters
 *  filling a clump at `centre` (`base` of them at the reference size, more for a model drawn `metres` tall),
 *  coloured low → high from height y0, shaded round the whole crown's centre `crown`. Merged, with uv, leaf and clump
 *  attributes (wind as finish() sets it). */
export function leafCardCrown(centre: THREE.Vector3, r: number, squash: number, palette: TreePalette, base: number, y0: number, seed: number, metres: number, crown: THREE.Vector3): THREE.BufferGeometry {
  const rand = rng(seed);
  const parts = clumpCards({ centre, r, squash }, crown, y0, palette, rand, base, true, metres);
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error('leaf card crown: parts do not merge');
  return merged;
}

/** Fringe leaf cards around a near tree's puffs (TreeShape.cardQualities), matching buildTree's clumps; null for
 *  dead trees and when the trees are made only of cards (TreeShape.leafPuffs off: buildTree has them already). */
export function buildLeafCards(kind: ShapeKind, variant: number, palette: TreePalette): THREE.BufferGeometry | null {
  if (kind === 'dead' || !TreeShape.leafPuffs) return null;
  const rand = rng(seedOf(kind, variant) + 777);
  const spots: Clump[] = [];
  let axis: THREE.Vector3;
  let y0: number;
  if (kind === 'broadleaf') {
    const L = broadleafLayout(variant, 'near');
    spots.push(...L.clumps);
    axis = new THREE.Vector3(L.fork.x, 0.68, L.fork.z);
    y0 = 0.45;
  } else {
    const { tiers, lean } = coniferTiers(variant, 'near');
    for (const t of tiers) spots.push({ centre: tierCentre(t, lean), r: t.r, squash: TreeShape.coniferSquash });
    axis = new THREE.Vector3(0, 0.55, 0);
    y0 = CONIFER_FIRST - 0.1;
  }
  const parts: THREE.BufferGeometry[] = [];
  for (const s of spots) parts.push(...clumpCards(s, axis, y0, palette, rand, TreeShape.cardsPerClump, false));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** The leaf picture for the leaf cards (TreeShape.card*, a clear border so mipmaps never bleed): many small
 *  pointed leaves at random spots and angles with bare gaps between, in the alpha channel (lightly blurred so the
 *  alpha test cuts smooth outlines), and in the grey colour, which multiplies the leaf colour, each leaf's own
 *  shade, a lighter midrib and a darker stalk end. */
let leafTexture: THREE.DataTexture | null = null;
export function leafCardTexture(): THREE.DataTexture {
  if (leafTexture) return leafTexture;
  const T = TreeShape;
  const size = T.cardTexturePx;
  const pad = Math.round(size / 16);
  const data = new Uint8Array(size * size * 4);
  const rand = rng(4242);
  const lerp = (r: readonly [number, number], k: number) => r[0] + (r[1] - r[0]) * k;
  // A bunch of small leaves at random spots and angles, each a different shade. A leaf lies wholly inside the clear
  // border (no straight cut edges) and its base keeps a distance from the others' (bare gaps all round).
  const leaves: { x: number; y: number; a: number; l: number; w: number; tone: number }[] = [];
  const edge = pad / size + 2 / size;
  for (let tries = 0; leaves.length < T.cardLeaves && tries < T.cardLeaves * 60; tries++) {
    const l = lerp(T.cardLeafLength, rand());
    const w = lerp(T.cardLeafWidth, rand());
    const a = rand() * Math.PI * 2;
    // The first leaf lies across the very centre: wood samples it (uv 0.5, 0.5) in the shadow pass, so it must be opaque.
    const first = leaves.length === 0;
    const x = first ? 0.5 - Math.cos(a) * l * 0.4 : edge + w + rand() * (1 - 2 * (edge + w));
    const y = first ? 0.5 - Math.sin(a) * l * 0.4 : edge + w + rand() * (1 - 2 * (edge + w));
    const tx = x + Math.cos(a) * l;
    const ty = y + Math.sin(a) * l;
    if (tx < edge + w || ty < edge + w || tx > 1 - edge - w || ty > 1 - edge - w) continue;
    // Inside a circle, so a card never shows as a square of leaves.
    const rMax = 0.5 - edge - w;
    if (Math.hypot(x - 0.5, y - 0.5) > rMax || Math.hypot(tx - 0.5, ty - 0.5) > rMax) continue;
    if (leaves.some((o) => Math.hypot(o.x - x, o.y - y) < T.cardLeafGap * Math.max(l, o.l))) continue;
    leaves.push({ x, y, a, l, w, tone: lerp(T.cardLeafTone, rand()) });
  }
  let alpha = new Float32Array(size * size);
  let tone = new Float32Array(size * size).fill(lerp(T.cardLeafTone, 0.5)); // under clear pixels too: no dark halo in mipmaps
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      for (const L of leaves) {
        // Later leaves lie on top. Leaf shape along its length s (0 stalk .. 1 tip): rounded base, widest
        // a third of the way out, pointed tip (half-width ∝ sqrt(s)(1 - s), scaled so its widest is L.w).
        const dx = u - L.x;
        const dy = v - L.y;
        const sAlong = (dx * Math.cos(L.a) + dy * Math.sin(L.a)) / L.l;
        if (sAlong <= 0 || sAlong >= 1) continue;
        const half = L.w * 2.598 * Math.sqrt(sAlong) * (1 - sAlong);
        const across = Math.abs(-dx * Math.sin(L.a) + dy * Math.cos(L.a));
        if (across >= half) continue;
        const k = across / half; // 0 on the midrib .. 1 at the rim
        let c = L.tone * (T.cardBaseShade + (1 - T.cardBaseShade) * Math.min(1, sAlong * 3));
        if (k < T.cardVeinWidth && sAlong < 0.9) c += T.cardVein;
        if (k > 1 - T.cardRim) c *= T.cardRimShade;
        alpha[y * size + x] = 1;
        tone[y * size + x] = Math.min(1, c);
      }
    }
  }
  // Box blur of the alpha only (separable); the shading stays crisp.
  const r = T.cardBlurPx;
  for (let pass = 0; pass < (r > 0 ? 2 : 0); pass++) {
    const next = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const xx = pass === 0 ? x + k : x;
          const yy = pass === 0 ? y : y + k;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          sum += alpha[yy * size + xx];
          n++;
        }
        next[y * size + x] = sum / n;
      }
    }
    alpha = next;
  }
  // A slight blur of the shading (weighted by the alpha, so the bare background does not darken leaf edges).
  const tr = T.cardToneBlurPx;
  for (let pass = 0; pass < (tr > 0 ? 2 : 0); pass++) {
    const next = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0;
        let weight = 0;
        for (let k = -tr; k <= tr; k++) {
          const xx = pass === 0 ? x + k : x;
          const yy = pass === 0 ? y : y + k;
          if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
          const w = alpha[yy * size + xx];
          sum += tone[yy * size + xx] * w;
          weight += w;
        }
        next[y * size + x] = weight > 1e-6 ? sum / weight : tone[y * size + x];
      }
    }
    tone = next;
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(tone[y * size + x] * 255);
      const inside = x >= pad && y >= pad && x < size - pad && y < size - pad;
      data[i + 3] = inside ? Math.round(alpha[y * size + x] * 255) : 0;
    }
  }
  leafTexture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  leafTexture.generateMipmaps = true;
  leafTexture.minFilter = THREE.LinearMipmapLinearFilter;
  leafTexture.magFilter = THREE.LinearFilter;
  leafTexture.needsUpdate = true;
  return leafTexture;
}
