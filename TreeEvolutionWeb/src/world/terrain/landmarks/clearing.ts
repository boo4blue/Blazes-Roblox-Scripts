// The clearing's landmarks (the novel's canyon garden where the tree starts, original names): rock faces
// on the bowl's wall, mostly east and west where it rises most, so the clearing reads as a canyon floor;
// and garden patches just outside the core (soil, a low stone border, flowers and herbs). Trees keep off
// both (clearSpots, passed to the world trees), and ground cover keeps out of the gardens (inGarden).
// The clearing's own water is gameplay (src/data/tuning.json), so no brook was added. Built once.
// Numbers in worldTuning.json (Landmarks.Clearing).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial, rockMaterial } from '../../../render/materials';
import { streamDistance, type Stream } from '../../water/waterBodies';
import { paint } from '../treeModels';
import type { Land } from '../worldHeight';
import type { ClearSpot } from '../worldDecor';
import { cragGeometry } from './mistveil';
import { rockBox } from './monkeycrown';
import { flatEnough, rngFor } from './place';

const TRIES_PER_SPOT = 40;
const WALL_YAW_JITTER = 0.25; // rad
const WALL_TINT: [number, number] = [0.85, 1.12];
const WALL_CLEAR = 0.6; // of a wall's width: trees keep this far off its middle
const GARDEN_GAP = 4; // m between gardens at the least
const GARDEN_CLEAR = 1.5; // m beyond a garden's border trees keep off
const SOIL_RINGS = 4;
const SOIL_SIDES = 18;
const SOIL_LIFT = 0.04; // m
const SOIL_SHADE: [number, number] = [0.85, 1.1];
const BORDER_STONE = { w: 0.55, h: 0.3, d: 0.4, out: 0.15 }; // m; out: beyond the soil's edge
const FLOWER_REACH = 0.85; // of the garden's radius
const FLOWER_STEM = { radius: 0.018, height: [0.3, 0.6] as [number, number] };
const FLOWER_HEAD: [number, number] = [0.06, 0.1]; // m radius
const HERB_REACH = 0.7;
const HERB_SIZE: [number, number] = [0.3, 0.5]; // m radius
const HERB_SQUASH = 0.7;

export class ClearingLandmarks {
  readonly group = new THREE.Group();
  readonly counts: { walls: number; gardens: number };
  /** Where trees must not grow (walls and gardens). */
  readonly clearSpots: ClearSpot[];
  /** Wall spots (x, z, bearing rad) and gardens (x, z, radius), for tests and screenshots. */
  readonly wallAt: [number, number, number][];
  readonly gardenAt: [number, number, number][];

  constructor(t: WorldTuning, land: Land, stream: Stream | null) {
    const cl = t.Landmarks.Clearing;
    const seed = t.Landmarks.Seed;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const offStream = (x: number, z: number, keep: number) => !stream || streamDistance(stream, x, z) > keep;

    // Canyon walls.
    const cw = cl.CanyonWalls;
    const r = rngFor(seed, 91);
    const walls: [number, number, number, number, number, number][] = []; // x, z, bearing, width, height, depth
    for (let n = 0; n < cw.Count * TRIES_PER_SPOT && walls.length < cw.Count; n++) {
      const ang = r.range(0, Math.PI * 2);
      const d = r.range(cw.Ring[0], cw.Ring[1]);
      const w = r.range(cw.Width[0], cw.Width[1]);
      const h = r.range(cw.Height[0], cw.Height[1]);
      const dep = r.range(cw.Depth[0], cw.Depth[1]);
      if (Math.abs(Math.cos(ang)) < cw.Sides) continue;
      const x = Math.cos(ang) * d;
      const z = Math.sin(ang) * d;
      if (!offStream(x, z, cw.KeepOff + w / 2)) continue;
      walls.push([x, z, ang, w, h, dep]);
    }
    const wallMesh = new THREE.InstancedMesh(cragGeometry(), rockMaterial(), Math.max(1, walls.length));
    walls.forEach(([x, z, ang, w, h, dep], i) => {
      // Long side along the ring (the bowl's wall), facing the clearing.
      mat.compose(pos.set(x, land.height(x, z) - cw.Sink, z), q.setFromAxisAngle(up, -(ang + Math.PI / 2) + r.range(-WALL_YAW_JITTER, WALL_YAW_JITTER)), scale.set(w, h, dep));
      wallMesh.setMatrixAt(i, mat);
      const k = r.range(WALL_TINT[0], WALL_TINT[1]);
      wallMesh.setColorAt(i, colour.setRGB(cw.Color[0] * k, cw.Color[1] * k, cw.Color[2] * k));
    });
    wallMesh.count = walls.length;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallMesh.computeBoundingSphere();
    this.group.add(wallMesh);

    // Gardens.
    const gd = cl.Gardens;
    const gr = rngFor(seed, 92);
    const gardens: [number, number, number][] = [];
    for (let n = 0; n < gd.Count * TRIES_PER_SPOT && gardens.length < gd.Count; n++) {
      const ang = gr.range(0, Math.PI * 2);
      const d = gr.range(gd.Ring[0], gd.Ring[1]);
      const R = gr.range(gd.Radius[0], gd.Radius[1]);
      const x = Math.cos(ang) * d;
      const z = Math.sin(ang) * d;
      if (!flatEnough(land.height, x, z, gd.MinNy, R)) continue;
      if (!offStream(x, z, R + GARDEN_GAP)) continue;
      if (gardens.some(([gx, gz, gR]) => Math.hypot(gx - x, gz - z) < gR + R + GARDEN_GAP)) continue;
      gardens.push([x, z, R]);
    }
    const parts: THREE.BufferGeometry[] = [];
    for (const [x, z, R] of gardens) parts.push(...gardenParts(land, x, z, R, gd, t.GroundCover.StemColor, gr));
    if (parts.length > 0) {
      const merged = mergeGeometries(parts);
      if (!merged) throw new Error('clearing landmarks: gardens did not merge');
      const mesh = new THREE.Mesh(merged, sharedMaterial('surface'));
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.group.add(mesh);
    }

    this.wallAt = walls.map(([x, z, ang]) => [x, z, ang]);
    this.gardenAt = gardens;
    this.clearSpots = [
      ...walls.map(([x, z, , w]): ClearSpot => [x, z, w * WALL_CLEAR]),
      ...gardens.map(([x, z, R]): ClearSpot => [x, z, R + BORDER_STONE.out + GARDEN_CLEAR]),
    ];
    this.counts = { walls: walls.length, gardens: gardens.length };
  }

  /** Is (x, z) inside a garden's border (ground cover keeps out)? */
  inGarden(x: number, z: number): boolean {
    return this.gardenAt.some(([gx, gz, R]) => (x - gx) ** 2 + (z - gz) ** 2 < (R + BORDER_STONE.out) ** 2);
  }
}

type GardenTuning = WorldTuning['Landmarks']['Clearing']['Gardens'];

/** One garden's pieces in world space: a soil disc draped on the ground, border stones, herbs, flowers. */
function gardenParts(land: Land, x: number, z: number, R: number, gd: GardenTuning, stem: Rgb, r: ReturnType<typeof rngFor>): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const ground = (px: number, pz: number) => land.height(px, pz);
  // Soil: rings of triangles, every corner on the ground, each face its own shade.
  const soil: number[] = [];
  const corner = (ring: number, s: number): [number, number, number] => {
    const rr = (ring / SOIL_RINGS) * R;
    const a = (s / SOIL_SIDES) * Math.PI * 2;
    const px = x + Math.cos(a) * rr;
    const pz = z + Math.sin(a) * rr;
    return [px, ground(px, pz) + SOIL_LIFT, pz];
  };
  for (let ring = 0; ring < SOIL_RINGS; ring++) {
    for (let s = 0; s < SOIL_SIDES; s++) {
      const a0 = corner(ring, s);
      const a1 = corner(ring, s + 1);
      const b0 = corner(ring + 1, s);
      const b1 = corner(ring + 1, s + 1);
      if (ring > 0) soil.push(...a0, ...a1, ...b0); // wound to face up (the centre ring's a0 = a1)
      soil.push(...a1, ...b1, ...b0);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(soil, 3));
  sg.computeVertexNormals();
  const painted = paint(sg, gd.SoilColor, gd.SoilColor, 0, 1, 0);
  const col = painted.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < col.count; i += 3) {
    const k = r.range(SOIL_SHADE[0], SOIL_SHADE[1]);
    for (let v = i; v < i + 3; v++) col.setXYZ(v, gd.SoilColor[0] * k, gd.SoilColor[1] * k, gd.SoilColor[2] * k);
  }
  parts.push(painted);
  // Border stones round the edge.
  for (let i = 0; i < gd.Stones; i++) {
    const a = (i / gd.Stones) * Math.PI * 2 + r.range(-0.1, 0.1);
    const px = x + Math.cos(a) * (R + BORDER_STONE.out);
    const pz = z + Math.sin(a) * (R + BORDER_STONE.out);
    const g = rockBox(BORDER_STONE.w, BORDER_STONE.h, BORDER_STONE.d, 100 + i, gd.StoneColor);
    g.rotateY(-a + Math.PI / 2);
    g.translate(px, ground(px, pz) + BORDER_STONE.h * 0.3, pz);
    parts.push(g);
  }
  // Herbs: low leafy clumps.
  for (let i = 0; i < gd.Herbs; i++) {
    const a = r.range(0, Math.PI * 2);
    const d = Math.sqrt(r.next()) * R * HERB_REACH;
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    const s = r.range(HERB_SIZE[0], HERB_SIZE[1]);
    const g = new THREE.IcosahedronGeometry(s, 0);
    g.deleteAttribute('uv');
    g.scale(1, HERB_SQUASH, 1);
    g.computeVertexNormals();
    const y = ground(px, pz);
    g.translate(px, y + s * HERB_SQUASH * 0.6, pz);
    const dark: Rgb = [gd.HerbColor[0] * 0.7, gd.HerbColor[1] * 0.7, gd.HerbColor[2] * 0.7];
    parts.push(paint(g, dark, gd.HerbColor, y, y + s * HERB_SQUASH * 1.6, 0));
  }
  // Flowers: a stem and a head each.
  for (let i = 0; i < gd.Flowers; i++) {
    const a = r.range(0, Math.PI * 2);
    const d = Math.sqrt(r.next()) * R * FLOWER_REACH;
    const px = x + Math.cos(a) * d;
    const pz = z + Math.sin(a) * d;
    const y = ground(px, pz);
    const h = r.range(FLOWER_STEM.height[0], FLOWER_STEM.height[1]);
    const sg2 = new THREE.CylinderGeometry(FLOWER_STEM.radius, FLOWER_STEM.radius, h, 4, 1, true).toNonIndexed();
    sg2.deleteAttribute('uv');
    sg2.translate(px, y + h / 2, pz);
    sg2.computeVertexNormals();
    parts.push(paint(sg2, stem, stem, 0, 1, 0));
    const head = new THREE.OctahedronGeometry(r.range(FLOWER_HEAD[0], FLOWER_HEAD[1]), 0);
    head.deleteAttribute('uv');
    head.scale(1, 0.6, 1);
    head.translate(px, y + h, pz);
    head.computeVertexNormals();
    const c = gd.FlowerColors[Math.floor(r.next() * gd.FlowerColors.length) % gd.FlowerColors.length];
    parts.push(paint(head, c, c, 0, 1, 0));
  }
  return parts;
}
