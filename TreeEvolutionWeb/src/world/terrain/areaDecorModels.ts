// Low-poly models for the areas' decor, 1 m in size (instances scale them): a stylised faceted boulder, a reed
// clump, a cluster of glowing crystals, a giant elder tree, a silk strand and the Glowdeep cave mouth.
// Boulders and crystals are white so each instance's colour gives their tint; the rest carry their
// colours. Proportions are model shape constants; colours come from worldTuning.json (Decor).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldDecorTuning } from '../../data/worldTypes';
import { hash2 } from './noise2';
import { paint } from './treeModels';
import { stylizeRock } from './rockStyle';
import { lowFoliage } from './groundCoverModels';
import { leafCardCrown } from './treeShapes';
import { TreeShape } from '../../config/webTuning';

const WHITE: Rgb = [1, 1, 1];
const BOULDER_JITTER = 0.18; // of the radius, per corner
// Web: spokes from the middle to the rim, and rings (fractions of the radius) joining them.
const WEB_SPOKES = 9;
const WEB_RINGS = [0.2, 0.38, 0.56, 0.74, 0.9];
const BOULDER_LIFT = 0.25; // centre height (m per 1 m boulder): the rest is under the ground
// Reeds: [lean x, lean z, height] of each blade.
const REED_BLADES: [number, number, number][] = [
  [0, 0, 1],
  [0.12, 0.05, 0.85],
  [-0.1, 0.09, 0.9],
  [0.04, -0.12, 0.75],
  [-0.07, -0.08, 0.8],
];
const REED_RADIUS = 0.025;
// Crystals: [x, z, height, tilt (rad), yaw (rad)] of each shard, radius × height.
const CRYSTAL_SHARDS: [number, number, number, number, number][] = [
  [0, 0, 1, 0.1, 0],
  [0.18, 0.06, 0.65, 0.45, 0.4],
  [-0.14, 0.12, 0.55, 0.5, 2.6],
  [0.02, -0.17, 0.45, 0.55, 4.5],
];
const CRYSTAL_WIDTH = 0.22;
// Giant elder: trunk, buttress roots [yaw], crown blobs [x, y, z, radius].
const GIANT_TRUNK = { height: 0.62, base: 0.06, top: 0.035, sides: 8 };
const GIANT_ROOTS = [0, 2.1, 4.2];
const GIANT_ROOT = { length: 0.16, radius: 0.03, tilt: 1.1 };
const GIANT_CROWN: [number, number, number, number][] = [
  [0, 0.72, 0, 0.26],
  [0.2, 0.64, 0.08, 0.2],
  [-0.18, 0.66, -0.06, 0.21],
  [0.04, 0.68, -0.2, 0.19],
  [-0.06, 0.86, 0.12, 0.17],
];
const GIANT_WIND = 0.12;
const GIANT_CROWN_CENTRE = new THREE.Vector3(0, 0.72, 0); // the whole crown's middle (leaf normals lean out from it)
const GIANT_CROWN_LOW = 0.45; // the crown's colour runs low -> high from this height up
const STRAND_SIDES = 4;
// Cave mouth (× its radius): the rock outcrop it is cut into, the arch and the dark opening.
const OUTCROP = { back: 1.2, across: 2.4, up: 1.9, along: 1.6, jitter: 0.32 };
const ARCH_TUBE = 0.28;
const OPENING_FORWARD = 0.45; // the opening's plane, in front of the outcrop's face

function finish(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** A faceted rock 1 m across, its centre BOULDER_LIFT m up (the bottom is buried), in the stylised rock look
 *  (rockStyle.ts; draw it with rockMaterial()). `cap`: grass on top. `style` false: plain (it is merged into a
 *  bigger model that is styled as a whole). */
export function boulderGeometry(detail = 0, seed = 5, jitter = BOULDER_JITTER, cap = true, style = true): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.5, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // Same corner -> same push (the faces stay closed): hash the corner's rounded position.
    const k = Math.round(p.getX(i) * 1000) * 7 + Math.round(p.getY(i) * 1000) * 131 + Math.round(p.getZ(i) * 1000) * 1031;
    const s = 1 + (hash2(k, 0, seed) * 2 - 1) * jitter;
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s + BOULDER_LIFT, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  const painted = paint(g, WHITE, WHITE, 0, 1, 0);
  return finish([style ? stylizeRock(painted, { cap, salt: seed, bottom: 0 }) : painted]);
}

export function reedGeometry(t: WorldDecorTuning): THREE.BufferGeometry {
  const [lo, hi] = t.Reeds.Colors;
  const parts = REED_BLADES.map(([lx, lz, h]) => {
    const g = new THREE.ConeGeometry(REED_RADIUS, h, 3, 1, true);
    g.translate(0, h / 2, 0);
    // Lean: shear the blade so its tip moves by (lx, lz) per metre of height.
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + lx * p.getY(i), p.getY(i), p.getZ(i) + lz * p.getY(i));
    g.computeVertexNormals();
    return paint(g, lo, hi, 0, 1, 1);
  });
  return lowFoliage(finish(parts)); // stylised foliage look, like the grass
}

/** White shards (the instance colour tints them), drawn with the emissive material. */
export function crystalGeometry(): THREE.BufferGeometry {
  const parts = CRYSTAL_SHARDS.map(([x, z, h, tilt, yaw]) => {
    const g = new THREE.OctahedronGeometry(0.5, 0);
    g.scale(CRYSTAL_WIDTH, h, CRYSTAL_WIDTH);
    g.translate(0, h / 2, 0);
    g.rotateZ(tilt);
    g.rotateY(yaw);
    g.translate(x, 0, z);
    return paint(g, WHITE, WHITE, 0, 1, 0);
  });
  return finish(parts);
}

export function giantGeometry(t: WorldDecorTuning): THREE.BufferGeometry {
  const g = t.Giants;
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(GIANT_TRUNK.top, GIANT_TRUNK.base, GIANT_TRUNK.height, GIANT_TRUNK.sides, 1, true);
  trunk.translate(0, GIANT_TRUNK.height / 2, 0);
  parts.push(paint(trunk, g.TrunkColor, g.TrunkColor, 0, 1, 0));
  for (const yaw of GIANT_ROOTS) {
    const r = new THREE.ConeGeometry(GIANT_ROOT.radius, GIANT_ROOT.length, 4, 1, true);
    r.translate(0, GIANT_ROOT.length / 2, 0);
    r.rotateZ(GIANT_ROOT.tilt); // leans out from the trunk's foot
    r.rotateY(yaw);
    r.translate(0, GIANT_ROOT.radius, 0);
    parts.push(paint(r, g.TrunkColor, g.TrunkColor, 0, 1, 0));
  }
  const [lo, hi] = g.CrownColors;
  if (!TreeShape.leafPuffs) return giantCardCrown(parts, g.TrunkColor, lo, hi, (g.Size[0] + g.Size[1]) / 2);
  for (const [x, y, z, r] of GIANT_CROWN) {
    const b = new THREE.IcosahedronGeometry(r, 1);
    b.scale(1, 0.8, 1);
    b.translate(x, y, z);
    parts.push(paint(b, lo, hi, 0.45, 1, GIANT_WIND));
  }
  return finish(parts);
}

/** The giant's crown made only of leaf card clusters (TreeShape.leafPuffs off, like the scenery trees; draw it with
 *  leafyTreeMaterial()). The wood gets the attributes the cards carry: uv at the leaf picture's opaque centre (the
 *  shadow pass alpha-tests it), leaf 0 and no clump. Wind stays the giant's own gentle sway. Built at the giants'
 *  average size (`metres`) so the leaves match the other trees' (up to the cluster cap). */
function giantCardCrown(wood: THREE.BufferGeometry[], trunk: Rgb, lo: Rgb, hi: Rgb, metres: number): THREE.BufferGeometry {
  for (const w of wood) {
    const n = w.getAttribute('position').count;
    w.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.5), 2));
    w.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(n), 1));
    w.setAttribute('clump', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    w.setAttribute('crown', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4)); // w 1: no crown
  }
  const crowns = GIANT_CROWN.map(([x, y, z, r], k) => {
    const c = leafCardCrown(new THREE.Vector3(x, y, z), r, 0.8, { trunk, low: lo, high: hi }, TreeShape.giantCardsPerBlob, GIANT_CROWN_LOW, 977 + k * 131, metres, GIANT_CROWN_CENTRE);
    const p = c.getAttribute('position');
    const wind = c.getAttribute('wind') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) wind.setX(i, GIANT_WIND * Math.min(1, Math.max(0, (p.getY(i) - GIANT_CROWN_LOW) / (1 - GIANT_CROWN_LOW))));
    return c;
  });
  return finish([...wood, ...crowns]);
}

/** A unit strand along +y (0..1), radius 1: instances scale it to (radius, length, radius). */
export function strandGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, STRAND_SIDES, 1, true);
  g.translate(0, 0.5, 0);
  return finish([paint(g, WHITE, WHITE, 0, 1, 0)]);
}

/** One thread from (ax, ay) to (bx, by) in the z = 0 plane, `w` wide: two triangles. */
function thread(out: number[], ax: number, ay: number, bx: number, by: number, w: number): void {
  const len = Math.hypot(bx - ax, by - ay);
  const nx = (-(by - ay) / len) * (w / 2);
  const ny = ((bx - ax) / len) * (w / 2);
  out.push(ax - nx, ay - ny, 0, bx - nx, by - ny, 0, bx + nx, by + ny, 0, ax - nx, ay - ny, 0, bx + nx, by + ny, 0, ax + nx, ay + ny, 0);
}

/** A round web of radius 1 in the x-y plane (drawn both sides with the foliage material), threads `width` wide. */
export function webGeometry(t: WorldDecorTuning): THREE.BufferGeometry {
  const w = t.Webs;
  const pos: number[] = [];
  const corner = (k: number, r: number): [number, number] => {
    const a = (k / WEB_SPOKES) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  };
  for (let k = 0; k < WEB_SPOKES; k++) {
    const [x, y] = corner(k, 1);
    thread(pos, 0, 0, x, y, w.Width);
  }
  for (const r of WEB_RINGS) {
    for (let k = 0; k < WEB_SPOKES; k++) {
      const [ax, ay] = corner(k, r);
      const [bx, by] = corner(k + 1, r);
      thread(pos, ax, ay, bx, by, w.Width);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // Sways more toward the rim: the wind weight follows the distance from the middle.
  const col = new Float32Array((pos.length / 3) * 3);
  const wind = new Float32Array(pos.length / 3);
  for (let i = 0; i < wind.length; i++) {
    col.set(w.Color, i * 3);
    wind[i] = w.Wind * Math.min(1, Math.hypot(pos[i * 3], pos[i * 3 + 1]));
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('wind', new THREE.BufferAttribute(wind, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * The cave mouth, facing +z, radius R, standing on y = 0 at the origin: a rock outcrop behind, an arch
 * and a dark opening in its face. Returns the rock (surface material) and the opening (emissive, so it
 * stays black-dark and unlit) separately.
 */
export function caveMouthGeometry(t: WorldDecorTuning): { rock: THREE.BufferGeometry; opening: THREE.BufferGeometry } {
  const c = t.CaveMouth;
  const R = c.Radius;
  const outcrop = boulderGeometry(1, 9, OUTCROP.jitter, true, false);
  outcrop.translate(0, -BOULDER_LIFT, 0); // centre on the ground
  outcrop.scale(OUTCROP.across * 2, OUTCROP.up * 2, OUTCROP.along * 2);
  outcrop.scale(R, R, R);
  outcrop.translate(0, 0, -OUTCROP.back * R);
  const arch = new THREE.TorusGeometry(R, R * ARCH_TUBE, 6, 14, Math.PI);
  arch.translate(0, 0, OPENING_FORWARD * R);
  const rockColour = c.ArchColor;
  const rock = stylizeRock(finish([paint(outcrop, rockColour, rockColour, 0, 1, 0), paint(arch, rockColour, rockColour, 0, 1, 0)]), { salt: 9, bottom: 0 });
  // White under the instance-free emissive material would glow: the opening is painted near-black.
  const hole = new THREE.CircleGeometry(R, 14, 0, Math.PI);
  hole.translate(0, 0, OPENING_FORWARD * R - 0.05);
  const opening = finish([paint(hole, c.Dark, c.Dark, 0, 1, 0)]);
  return { rock, opening };
}
