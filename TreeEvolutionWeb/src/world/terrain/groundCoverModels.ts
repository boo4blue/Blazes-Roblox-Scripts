// Low-poly ground cover, about 1 m tall (instances scale it): a grass tuft, a flower cluster (stems
// and heads are separate meshes so only the heads take the flower colour) and a fern-like plant.
// Grass, heads and plants are light grey (each instance's colour tints them); stems carry the stem
// colour. Normals point up so thin blades light evenly from both sides. Shape constants only;
// colours come from worldTuning.json (GroundCover, Areas[].Cover).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb } from '../../data/worldTypes';
import { GroundCoverLook } from '../../config/webTuning';

const BASE_SHADE = 0.55; // blades are this dark at the foot, 1 at the tip
// Grass: [lean x, lean z, height] per blade.
const GRASS_BLADES: [number, number, number][] = [
  [0.05, 0.02, 0.6],
  [0.45, 0.15, 0.48],
  [-0.4, 0.25, 0.5],
  [0.15, -0.5, 0.45],
  [-0.3, -0.35, 0.42],
  [0.55, -0.15, 0.38],
  [-0.55, -0.05, 0.4],
  [0.25, 0.5, 0.44],
  [-0.1, 0.55, 0.4],
  [0.0, -0.2, 0.55],
];
const GRASS_WIDTH = 0.11;
const GRASS_SPREAD = 0.12; // blade feet sit this far out from the middle, along their lean
// Flowers: [x, z, height] of each stem; heads sit on the tops.
const FLOWER_STEMS: [number, number, number][] = [
  [0, 0, 1],
  [0.16, 0.06, 0.78],
  [-0.12, -0.1, 0.86],
];
const STEM_WIDTH = 0.035;
const HEAD_RADIUS = 0.13;
const HEAD_FLAT = 0.45; // heads are this tall per width
// Plant: fronds rise then droop; [rise, reach] per unit, at FROND_COUNT yaws.
const FROND_COUNT = 7;
const FROND_PROFILE: [number, number][] = [
  [0, 0],
  [0.45, 0.25],
  [0.62, 0.55],
  [0.5, 0.85],
];
const FROND_WIDTH = [0.03, 0.11, 0.09, 0.0];

/**
 * Flat triangles from a list of corners (every 3 = one triangle), each also added facing the other
 * way, so a front-side material lights both sides alike (a double-sided one darkens back faces).
 * Colour and wind by height.
 */
function shape(front: number[], bottom: Rgb, top: Rgb, height: number): THREE.BufferGeometry {
  const corners = front.slice();
  for (let i = 0; i < front.length; i += 9) corners.push(...front.slice(i, i + 3), ...front.slice(i + 6, i + 9), ...front.slice(i + 3, i + 6));
  const g = new THREE.BufferGeometry();
  const n = corners.length / 3;
  const col = new Float32Array(n * 3);
  const wind = new Float32Array(n);
  const normal = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, corners[i * 3 + 1] / height));
    for (let k = 0; k < 3; k++) col[i * 3 + k] = (bottom[k] + (top[k] - bottom[k]) * t) * GroundCoverLook.colourScale;
    wind[i] = t;
    normal[i * 3 + 1] = 1;
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('wind', new THREE.BufferAttribute(wind, 1));
  return lowFoliage(g);
}

/** Marks a low plant for the stylised foliage look (render/foliageShader.ts): every vertex a leaf, its sphere
 *  normal pointing away from a centre GroundCoverLook.domeDepthM below the foot (a low, top-lit dome). */
export function lowFoliage(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  g.setAttribute('leaf', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  const clump = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) clump[i * 3 + 1] = -GroundCoverLook.domeDepthM;
  g.setAttribute('clump', new THREE.BufferAttribute(clump, 3));
  return g;
}

/** A blade: a thin triangle from (x, 0, z) leaning by (lx, lz) per metre of height, facing yaw. */
function blade(x: number, z: number, lx: number, lz: number, h: number, width: number): number[] {
  const yaw = Math.atan2(lz, lx) + Math.PI / 2;
  const wx = (Math.cos(yaw) * width) / 2;
  const wz = (Math.sin(yaw) * width) / 2;
  return [x - wx, 0, z - wz, x + wx, 0, z + wz, x + lx * h, h, z + lz * h];
}

const shadeGrey: Rgb = [BASE_SHADE, BASE_SHADE, BASE_SHADE];
const white: Rgb = [1, 1, 1];

export function grassGeometry(): THREE.BufferGeometry {
  const corners: number[] = [];
  for (const [lx, lz, h] of GRASS_BLADES) corners.push(...blade(lx * GRASS_SPREAD, lz * GRASS_SPREAD, lx, lz, h, GRASS_WIDTH));
  return shape(corners, shadeGrey, white, 0.6);
}

export function flowerStemGeometry(stem: Rgb): THREE.BufferGeometry {
  const corners: number[] = [];
  for (const [x, z, h] of FLOWER_STEMS) {
    corners.push(...blade(x * 0.3, z * 0.3, x * 0.7, z * 0.7, h, STEM_WIDTH));
    corners.push(...blade(x * 0.3, z * 0.3, -z * 0.8, x * 0.8 + 0.2, h * 0.35, STEM_WIDTH * 2.5)); // a leaf
  }
  const dark: Rgb = [stem[0] * 0.7, stem[1] * 0.7, stem[2] * 0.7];
  return shape(corners, dark, stem, 1);
}

export function flowerHeadGeometry(): THREE.BufferGeometry {
  const parts = FLOWER_STEMS.map(([x, z, h]) => {
    const g = new THREE.OctahedronGeometry(HEAD_RADIUS, 0);
    g.scale(1, HEAD_FLAT, 1);
    g.translate(x * 0.3 + x * 0.7 * h, h, z * 0.3 + z * 0.7 * h);
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const p = geo.getAttribute('position');
    const corners = Array.from(p.array as Float32Array);
    return shape(corners, white, white, 1);
  });
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('groundCoverModels: flower heads did not merge');
  // Heads sway with the stem tops.
  const w = merged.getAttribute('wind') as THREE.BufferAttribute;
  for (let i = 0; i < w.count; i++) w.setX(i, 1);
  return merged;
}

export function plantGeometry(): THREE.BufferGeometry {
  const corners: number[] = [];
  for (let f = 0; f < FROND_COUNT; f++) {
    const yaw = (f / FROND_COUNT) * Math.PI * 2 + (f % 2) * 0.3;
    const dx = Math.cos(yaw);
    const dz = Math.sin(yaw);
    const sx = -dz; // across the frond
    const sz = dx;
    const scale = f % 2 === 0 ? 1 : 0.8;
    for (let k = 0; k < FROND_PROFILE.length - 1; k++) {
      const [y0, r0] = FROND_PROFILE[k];
      const [y1, r1] = FROND_PROFILE[k + 1];
      const w0 = FROND_WIDTH[k] / 2;
      const w1 = FROND_WIDTH[k + 1] / 2;
      const a = [dx * r0 * scale + sx * w0, y0 * scale, dz * r0 * scale + sz * w0];
      const b = [dx * r0 * scale - sx * w0, y0 * scale, dz * r0 * scale - sz * w0];
      const c = [dx * r1 * scale + sx * w1, y1 * scale, dz * r1 * scale + sz * w1];
      const d = [dx * r1 * scale - sx * w1, y1 * scale, dz * r1 * scale - sz * w1];
      corners.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  }
  return shape(corners, shadeGrey, white, 0.62);
}
