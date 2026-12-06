// Organic low-poly scenery tree shapes, 1 m tall (instances scale them). Each kind has a few seeded
// variants: trunks taper, wander a little and flare into roots at the ground; broadleaf canopies are
// separate squashed, rotated, lumpy clumps sitting on visible branches with gaps between them; conifers
// are star-edged drooping tiers; dead trees have bent bare limbs. Near models carry small rocks and grass
// blades at the foot (grounding). Leaf vertices are coloured cool and dark low / inside the canopy, warm
// and light on top, each clump a little different. Attributes for render/foliageShader.ts: colour, `wind`
// (0 at the base .. 1 at the top), `leaf` (1 on leaves), `clump` (the leaf's clump centre). Leaf cards
// (High only) fringe the same clumps, from the same seed. Numbers: TreeShape in webTuning.ts.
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
  colour: (p: THREE.Vector3, out: THREE.Vector3) => [number, number, number];
}

const tmpP = new THREE.Vector3();
const tmpO = new THREE.Vector3();

/** Non-indexed, normals kept, uv dropped (unless keepUv); adds color, wind, leaf, clump. */
function finish(g: THREE.BufferGeometry, look: PartLook, keepUv = false): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (!keepUv && geo.getAttribute('uv')) geo.deleteAttribute('uv');
  const p = geo.getAttribute('position');
  const n = p.count;
  const col = new Float32Array(n * 3);
  const wind = new Float32Array(n);
  const leaf = new Float32Array(n).fill(look.leaf);
  const clump = new Float32Array(n * 3);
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
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('wind', new THREE.BufferAttribute(wind, 1));
  geo.setAttribute('leaf', new THREE.BufferAttribute(leaf, 1));
  geo.setAttribute('clump', new THREE.BufferAttribute(clump, 3));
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

/** A lumpy squashed clump of leaves (an icosahedron with jittered corners), rotated. */
function clumpGeometry(r: number, squash: number, rand: () => number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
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
  g.rotateX((rand() * 2 - 1) * 0.25);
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

const BROADLEAF_TRUNK_RADIUS = 0.032;
const BROADLEAF_FORK = 0.5; // fork height (fraction)
const BROADLEAF_TOP = 0.82; // the top clump's centre

interface Branch {
  from: THREE.Vector3;
  to: THREE.Vector3;
  radius: number;
}

function broadleafLayout(variant: number, detail: ShapeDetail): BroadleafLayout & { limbs: Branch[] } {
  const rand = rng(seedOf('broadleaf', variant));
  const lean = new THREE.Vector2((rand() * 2 - 1) * 0.04, (rand() * 2 - 1) * 0.04);
  const forkY = BROADLEAF_FORK + (rand() * 2 - 1) * 0.06;
  const heights = detail === 'near' ? [0, 0.05, forkY * 0.55, forkY] : [0, forkY];
  const trunk = spine(heights, lean, rand);
  const r0 = BROADLEAF_TRUNK_RADIUS * (0.9 + rand() * 0.25);
  const radii = detail === 'near' ? [r0 * TreeShape.flare, r0 * 1.2, r0 * 0.95, r0 * 0.75] : [r0, r0 * 0.75];
  const fork = trunk[trunk.length - 1].clone();
  const gap = TreeShape.canopyGap;
  const clumps: Clump[] = [];
  const limbs: Branch[] = [];
  if (detail === 'far') {
    clumps.push({ centre: new THREE.Vector3(fork.x, BROADLEAF_TOP - 0.1, fork.z), r: 0.27 * gap, squash: 0.75 });
    clumps.push({ centre: new THREE.Vector3(fork.x + 0.1, 0.6, fork.z - 0.05), r: 0.2 * gap, squash: 0.75 });
    return { trunk, radii, fork, clumps, limbs };
  }
  const deg = Math.PI / 180;
  const rBranch = radii[radii.length - 1];
  // Leader on top.
  const top = new THREE.Vector3(fork.x * 1.2, BROADLEAF_TOP + rand() * 0.04, fork.z * 1.2);
  limbs.push({ from: fork.clone(), to: top.clone().lerp(fork, 0.35), radius: rBranch * 0.8 });
  clumps.push({ centre: top, r: (0.17 + rand() * 0.04) * gap, squash: 0.78 });
  // Primaries: 35-55 deg from upright, spread around, each ending in a clump.
  const start = rand() * Math.PI * 2;
  const tips: { at: THREE.Vector3; yaw: number; tilt: number }[] = [];
  for (let k = 0; k < TreeShape.branches; k++) {
    const yaw = start + (k / TreeShape.branches) * Math.PI * 2 + (rand() * 2 - 1) * 0.3;
    const [a0, a1] = TreeShape.branchAngleDeg;
    const tilt = (a0 + (a1 - a0) * rand()) * deg;
    const [l0, l1] = TreeShape.branchLength;
    const len = l0 + (l1 - l0) * rand();
    const from = fork.clone().add(new THREE.Vector3(0, -0.03 - rand() * 0.04, 0));
    const to = from.clone().add(new THREE.Vector3(Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw)).multiplyScalar(len));
    limbs.push({ from, to, radius: rBranch * 0.9 });
    clumps.push({ centre: to.clone(), r: (0.12 + rand() * 0.05) * gap, squash: 0.7 + rand() * 0.15 });
    tips.push({ at: from.clone().lerp(to, 0.5), yaw, tilt });
  }
  // Twigs fork off the primaries' middles, leaning further out, each with a smaller clump.
  for (let k = 0; k < Math.min(TreeShape.twigs, tips.length); k++) {
    const t = tips[k];
    const yaw = t.yaw + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.4);
    const tilt = Math.min(t.tilt + TreeShape.twigAngleDeg * deg, 80 * deg);
    const len = 0.13 + rand() * 0.05;
    const to = t.at.clone().add(new THREE.Vector3(Math.sin(tilt) * Math.cos(yaw), Math.cos(tilt), Math.sin(tilt) * Math.sin(yaw)).multiplyScalar(len));
    limbs.push({ from: t.at.clone(), to, radius: rBranch * 0.5 });
    clumps.push({ centre: to.clone(), r: (0.09 + rand() * 0.03) * gap, squash: 0.72 });
  }
  return { trunk, radii, fork, clumps, limbs };
}

function broadleaf(variant: number, detail: ShapeDetail, p: TreePalette): THREE.BufferGeometry[] {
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
const CONIFER_FIRST = 0.2; // the lowest tier's base
const CONIFER_LAST = 0.72; // the top tier's base

function coniferTiers(variant: number, detail: ShapeDetail): { tiers: Tier[]; lean: THREE.Vector2; rand: () => number } {
  const rand = rng(seedOf('conifer', variant));
  const lean = new THREE.Vector2((rand() * 2 - 1) * 0.025, (rand() * 2 - 1) * 0.025);
  const n = TreeShape.coniferTiers[detail];
  const first = CONIFER_FIRST + (rand() * 2 - 1) * 0.04;
  const tiers: Tier[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1);
    const y0 = first + (CONIFER_LAST - first) * f;
    const y1 = i === n - 1 ? 1 : y0 + (1 - y0) * (0.55 - f * 0.1);
    const r = (0.25 - f * 0.17) * (0.9 + rand() * 0.2) * (detail === 'far' ? 1.05 : 1);
    tiers.push({ y0, y1, r, twist: rand() * Math.PI * 2 });
  }
  return { tiers, lean, rand };
}

function conifer(variant: number, detail: ShapeDetail, p: TreePalette): THREE.BufferGeometry[] {
  const { tiers, lean, rand } = coniferTiers(variant, detail);
  const parts: THREE.BufferGeometry[] = [];
  const r0 = CONIFER_TRUNK_RADIUS * (0.9 + rand() * 0.2);
  const heights = detail === 'near' ? [0, 0.04, 0.32, 0.85] : [0, 0.6];
  const radii = detail === 'near' ? [r0 * TreeShape.flare, r0 * 1.15, r0 * 0.8, r0 * 0.35] : [r0, r0 * 0.5];
  const trunkSpine = spine(heights, lean, rand);
  const bark = barkLook(p, rand);
  parts.push(finish(tube(trunkSpine, radii, TreeShape.trunkSides[detail], detail === 'near' ? TreeShape.flareFlutes : 0), bark));
  if (detail === 'near') parts.push(...roots(trunkSpine[0], radii[1], bark, rand));
  const sides = TreeShape.coniferSides[detail];
  const at = (y: number) => new THREE.Vector2(lean.x * y * y, lean.y * y * y);
  for (const t of tiers) {
    const h = t.y1 - t.y0;
    const base = at(t.y0);
    const tip = at(t.y1);
    const pos: number[] = [];
    // Skirt ring (jagged, drooping), shoulder ring, tip.
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2 + t.twist;
      const jag = detail === 'near' ? 1 + (rand() * 2 - 1) * TreeShape.coniferJag : 1;
      pos.push(base.x + Math.cos(a) * t.r * jag, t.y0 - TreeShape.coniferDroop * jag * (detail === 'near' ? 1 : 0.5), base.y + Math.sin(a) * t.r * jag);
    }
    const shoulder = detail === 'near';
    if (shoulder) {
      for (let j = 0; j < sides; j++) {
        const a = ((j + 0.5) / sides) * Math.PI * 2 + t.twist;
        const y = t.y0 + h * 0.38;
        const m = at(y);
        pos.push(m.x + Math.cos(a) * t.r * 0.62, y, m.y + Math.sin(a) * t.r * 0.62);
      }
    }
    pos.push(tip.x, t.y1, tip.y);
    const tipIndex = pos.length / 3 - 1;
    const index: number[] = [];
    for (let j = 0; j < sides; j++) {
      const a = j;
      const b = (j + 1) % sides;
      if (shoulder) {
        const sa = sides + j;
        const sb = sides + ((j + 1) % sides);
        index.push(a, sa, b, b, sa, sb, sa, tipIndex, sb);
      } else {
        index.push(a, tipIndex, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const centre = new THREE.Vector3(base.x, t.y0 + h * 0.3, base.y);
    parts.push(finish(g, leafLook(p, centre, new THREE.Vector3(centre.x, t.y0 + h * 0.5, centre.z), CONIFER_FIRST - 0.05, 1, rand)));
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

/** One tree model (merged; 1 m tall, base at the origin). */
export function buildTree(kind: ShapeKind, detail: ShapeDetail, variant: number, palette: TreePalette): THREE.BufferGeometry {
  const parts = kind === 'conifer' ? conifer(variant, detail, palette) : kind === 'broadleaf' ? broadleaf(variant, detail, palette) : dead(variant, detail, palette);
  if (detail === 'near') parts.push(...groundBits(rng(seedOf(kind, variant) + 99)));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  if (!merged) throw new Error(`tree ${kind} ${variant}: parts do not merge`);
  merged.computeBoundingSphere();
  return merged;
}

/** Leaf cards around a near tree's canopy (High only), matching buildTree's clumps; null for dead trees. */
export function buildLeafCards(kind: ShapeKind, variant: number, palette: TreePalette): THREE.BufferGeometry | null {
  if (kind === 'dead') return null;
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
    for (const t of tiers) spots.push({ centre: new THREE.Vector3(lean.x * t.y0 * t.y0, t.y0 + (t.y1 - t.y0) * 0.3, lean.y * t.y0 * t.y0), r: t.r, squash: 0.4 });
    axis = new THREE.Vector3(0, 0.6, 0);
    y0 = CONIFER_FIRST - 0.05;
  }
  const parts: THREE.BufferGeometry[] = [];
  for (const s of spots) {
    for (let k = 0; k < TreeShape.cardsPerClump; k++) {
      const size = s.r * TreeShape.cardSize * (0.8 + rand() * 0.4);
      const g = new THREE.PlaneGeometry(size, size);
      // Out on the clump's surface, facing roughly outwards, tilted.
      const a = rand() * Math.PI * 2;
      const up = kind === 'conifer' ? -0.15 + rand() * 0.3 : -0.3 + rand() * 0.9;
      const out = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize();
      g.lookAt(out);
      g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(out, rand() * Math.PI));
      const at = s.centre.clone().add(new THREE.Vector3(out.x * s.r * 0.75, out.y * s.r * s.squash * 0.75, out.z * s.r * 0.75));
      g.translate(at.x, at.y, at.z);
      // Shade as part of the clump: normals point out from its centre.
      const pos = g.getAttribute('position');
      const nor = g.getAttribute('normal');
      for (let i = 0; i < pos.count; i++) {
        tmpP.fromBufferAttribute(pos, i).sub(s.centre).normalize();
        nor.setXYZ(i, tmpP.x, tmpP.y, tmpP.z);
      }
      parts.push(finish(g, leafLook(palette, s.centre, axis, y0, 1, rand), true));
    }
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** White leaf-cluster silhouettes in the alpha channel (64², a clear border so mipmaps never bleed). */
let leafTexture: THREE.DataTexture | null = null;
export function leafCardTexture(): THREE.DataTexture {
  if (leafTexture) return leafTexture;
  const size = 64;
  const pad = 4;
  const data = new Uint8Array(size * size * 4);
  const rand = rng(4242);
  const leaves: { x: number; y: number; a: number; l: number; w: number }[] = [];
  for (let i = 0; i < 11; i++) {
    leaves.push({ x: 0.2 + rand() * 0.6, y: 0.2 + rand() * 0.6, a: rand() * Math.PI, l: 0.16 + rand() * 0.08, w: 0.07 + rand() * 0.03 });
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      if (x < pad || y < pad || x >= size - pad || y >= size - pad) continue;
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      let a = 0;
      for (const L of leaves) {
        const dx = u - L.x;
        const dy = v - L.y;
        const along = dx * Math.cos(L.a) + dy * Math.sin(L.a);
        const across = -dx * Math.sin(L.a) + dy * Math.cos(L.a);
        // A pointed leaf: width narrows towards both tips.
        const t = along / L.l;
        if (Math.abs(t) < 1 && Math.abs(across) < L.w * (1 - t * t)) a = 255;
      }
      data[i + 3] = a;
    }
  }
  leafTexture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  leafTexture.generateMipmaps = true;
  leafTexture.minFilter = THREE.LinearMipmapLinearFilter;
  leafTexture.magFilter = THREE.LinearFilter;
  leafTexture.needsUpdate = true;
  return leafTexture;
}
