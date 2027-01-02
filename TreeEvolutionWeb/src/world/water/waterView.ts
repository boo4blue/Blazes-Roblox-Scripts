// Draws the open-world water (web only): the lake and the stream, with the rippling, reflective look and shoreline
// foam of render/waterLook.ts (visual upgrade 7). One shared, slightly see-through material (Water.Color / Opacity).
// - The lake is a grid at its level over the wet part of its disc (WaterLook.lakeCell m apart; the basin's terrain
//   hides any part above the water). Each point's `waterEdge` comes from the water depth there (1 on the shore, 0 from
//   lakeFoamDepth m down), so the foam follows the real shoreline.
// - The stream is a ribbon on the ground along its path, five points across (a thin foam band at each bank), with `waterFlow` downstream along the path so its ripples run with the current.
// Placement comes from world/water/waterBodies.ts.
import * as THREE from 'three';
import type { WaterTuning } from '../../data/worldTypes';
import { WaterLook as L } from '../../config/webTuning';
import { sharedUniforms } from '../../render/materials';
import { applyWaterLook, ensureWaterAttributes } from '../../render/waterLook';
import type { Lake, Stream } from './waterBodies';

export function buildWaterView(t: WaterTuning, lake: Lake | null, stream: Stream | null, ground: (x: number, z: number) => number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'open-water';
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(t.Color[0], t.Color[1], t.Color[2]),
    transparent: true,
    opacity: t.Opacity,
    roughness: 0.12,
    metalness: 0.1,
    depthWrite: false,
  });
  mat.onBeforeCompile = (shader) => applyWaterLook(shader, sharedUniforms.uTime);
  mat.customProgramCacheKey = () => 'open-water';
  if (lake) {
    const geo = lakeGeometry(lake, ground, L.lakeCell, L.lakeFoamDepth);
    if (geo) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'lake';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  if (stream && stream.points.length >= 2) {
    const mesh = new THREE.Mesh(streamGeometry(stream, t.Stream.Lift, L.streamFlow, L.streamBankBand, L.streamBankEdge), mat);
    mesh.name = 'stream';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** A flat grid at the lake's level over its disc, keeping only cells with water in them (or within half a cell of
 *  the shore). `waterEdge` = 1 − depth / foamDepth (clamped), so dry points read 1. Null if no cell is wet. */
export function lakeGeometry(lake: Lake, ground: (x: number, z: number) => number, cell: number, foamDepth: number): THREE.BufferGeometry | null {
  const n = Math.ceil((lake.radius * 2) / cell) + 1;
  const x0 = lake.x - lake.radius;
  const z0 = lake.z - lake.radius;
  const depth = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) depth[j * n + i] = lake.level - ground(x0 + i * cell, z0 + j * cell);
  const remap = new Int32Array(n * n).fill(-1);
  const pos: number[] = [];
  const edge: number[] = [];
  const idx: number[] = [];
  const vert = (k: number): number => {
    if (remap[k] < 0) {
      remap[k] = pos.length / 3;
      const i = k % n;
      const j = (k - i) / n;
      pos.push(x0 + i * cell, lake.level, z0 + j * cell);
      edge.push(1 - Math.min(Math.max(depth[k] / foamDepth, 0), 1));
    }
    return remap[k];
  };
  const r2 = lake.radius * lake.radius;
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const cx = x0 + (i + 0.5) * cell - lake.x;
      const cz = z0 + (j + 0.5) * cell - lake.z;
      if (cx * cx + cz * cz > r2) continue;
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      if (Math.max(depth[a], depth[b], depth[c], depth[d]) <= -cell * 0.5) continue;
      const va = vert(a);
      const vb = vert(b);
      const vc = vert(c);
      const vd = vert(d);
      idx.push(va, vc, vb, vb, vc, vd); // wound to face up
    }
  if (idx.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('waterEdge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return ensureWaterAttributes(g);
}

/** A strip `width` wide following the path points (y = ground + lift), five points across: each bank (`waterEdge`
 *  1), `band` × the half width in from each bank (`bankEdge`), and the middle (0), so the foam is a thin line along
 *  the banks. `waterFlow` = the downstream direction × `flow` m/s. */
export function streamGeometry(s: Stream, lift: number, flow: number, band: number, bankEdge: number): THREE.BufferGeometry {
  const p = s.points;
  const pos: number[] = [];
  const edge: number[] = [];
  const flowA: number[] = [];
  const idx: number[] = [];
  const half = s.width / 2;
  const across = [1, 1 - band, 0, -(1 - band), -1]; // × the side vector, left bank to right bank
  const acrossEdge = [1, bankEdge, 0, bankEdge, 1];
  const W = across.length;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(i - 1, 0)];
    const b = p[Math.min(i + 1, p.length - 1)];
    let dx = b[0] - a[0];
    let dz = b[2] - a[2];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    // Side vector (perpendicular in the ground plane).
    const sx = -dz * half;
    const sz = dx * half;
    const y = p[i][1] + lift;
    for (let k = 0; k < W; k++) {
      pos.push(p[i][0] + sx * across[k], y, p[i][2] + sz * across[k]);
      edge.push(acrossEdge[k]);
      flowA.push(dx * flow, dz * flow);
    }
    if (i > 0) {
      const o = (i - 1) * W;
      // One quad per strip across, wound to face up.
      for (let k = 0; k < W - 1; k++) idx.push(o + k, o + W + k, o + k + 1, o + k + 1, o + W + k, o + W + k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('waterEdge', new THREE.Float32BufferAttribute(edge, 1));
  g.setAttribute('waterFlow', new THREE.Float32BufferAttribute(flowA, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return ensureWaterAttributes(g);
}
