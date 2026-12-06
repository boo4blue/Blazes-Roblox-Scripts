// Mesher for diggable dirt chambers (underground system phase 2, game/underground/dirtVolume.ts). Naive surface
// nets: one vertex per cube that straddles the dirt / air surface, placed at the average of its edges' zero
// crossings; one quad per sample-grid edge that crosses the surface, joining the four cubes around it. Normals come
// from the distance field and point into the air (where the viewer is), and every triangle is wound so its front
// faces the air. Works one chunk (ChunkCells³ cubes) at a time: a chunk owns the edges that start on its points and
// reads vertices from its neighbours' first layer, so chunks meet without seams. Pure geometry; dirtView.ts colours
// and draws it.
import type { Chamber } from '../../game/underground/dirtVolume';

export interface ChunkMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

// Cube corners k = dx | dy << 1 | dz << 2, and the 12 edges as corner pairs.
const EDGES: [number, number][] = [
  [0, 1], [2, 3], [4, 5], [6, 7], // along x
  [0, 2], [1, 3], [4, 6], [5, 7], // along y
  [0, 4], [1, 5], [2, 6], [3, 7], // along z
];

/** Surface mesh of one chunk, or null if the surface does not pass through it. */
export function meshChunk(ch: Chamber, cx: number, cy: number, cz: number): ChunkMesh | null {
  const C = ch.t.ChunkCells;
  const cell = ch.t.CellSize;
  const { nx, ny, nz, d, origin } = ch;
  // Cubes this chunk owns, and the cubes it needs vertices for (one more layer below).
  const x0 = cx * C;
  const y0 = cy * C;
  const z0 = cz * C;
  const x1 = Math.min(x0 + C, nx - 1);
  const y1 = Math.min(y0 + C, ny - 1);
  const z1 = Math.min(z0 + C, nz - 1);
  const vx0 = Math.max(x0 - 1, 0);
  const vy0 = Math.max(y0 - 1, 0);
  const vz0 = Math.max(z0 - 1, 0);
  const vdx = x1 - vx0;
  const vdy = y1 - vy0;
  const vdz = z1 - vz0;
  const vert = new Int32Array(vdx * vdy * vdz).fill(-1);
  const pos: number[] = [];
  const nrm: number[] = [];
  const v = new Float32Array(8);
  const at = (x: number, y: number, z: number) => d[x + nx * (y + ny * z)];

  for (let z = vz0; z < z1; z++)
    for (let y = vy0; y < y1; y++)
      for (let x = vx0; x < x1; x++) {
        let mask = 0;
        for (let k = 0; k < 8; k++) {
          v[k] = at(x + (k & 1), y + ((k >> 1) & 1), z + ((k >> 2) & 1));
          if (v[k] < 0) mask |= 1 << k;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGES) {
          if (v[a] < 0 === v[b] < 0) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        // Gradient of the distance across the cube; the normal points down it (into the air).
        const gx = v[1] - v[0] + v[3] - v[2] + v[5] - v[4] + v[7] - v[6];
        const gy = v[2] - v[0] + v[3] - v[1] + v[6] - v[4] + v[7] - v[5];
        const gz = v[4] - v[0] + v[5] - v[1] + v[6] - v[2] + v[7] - v[3];
        const gl = Math.hypot(gx, gy, gz) || 1;
        vert[x - vx0 + vdx * (y - vy0 + vdy * (z - vz0))] = pos.length / 3;
        pos.push(origin.x + (x + sx / n) * cell, origin.y + (y + sy / n) * cell, origin.z + (z + sz / n) * cell);
        nrm.push(-gx / gl, -gy / gl, -gz / gl);
      }
  if (pos.length === 0) return null;

  const idx: number[] = [];
  const cube = (x: number, y: number, z: number) => vert[x - vx0 + vdx * (y - vy0 + vdy * (z - vz0))];
  const quad = (a: number, b: number, c: number, e: number) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return;
    // Wind so the front faces the air: compare the face normal with the vertex normals.
    const P = (i: number, k: number) => pos[i * 3 + k];
    const ux = P(b, 0) - P(a, 0);
    const uy = P(b, 1) - P(a, 1);
    const uz = P(b, 2) - P(a, 2);
    const wx = P(c, 0) - P(a, 0);
    const wy = P(c, 1) - P(a, 1);
    const wz = P(c, 2) - P(a, 2);
    const fx = uy * wz - uz * wy;
    const fy = uz * wx - ux * wz;
    const fz = ux * wy - uy * wx;
    let dot = 0;
    for (const i of [a, b, c, e]) dot += fx * nrm[i * 3] + fy * nrm[i * 3 + 1] + fz * nrm[i * 3 + 2];
    if (dot >= 0) idx.push(a, b, c, a, c, e);
    else idx.push(a, c, b, a, e, c);
  };
  // Edges starting on this chunk's points; the four cubes around each must exist (index ≥ 1 on the other axes).
  for (let z = z0; z < z1; z++)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const s = at(x, y, z) < 0;
        if (y >= 1 && z >= 1 && s !== at(x + 1, y, z) < 0) quad(cube(x, y - 1, z - 1), cube(x, y, z - 1), cube(x, y, z), cube(x, y - 1, z));
        if (x >= 1 && z >= 1 && s !== at(x, y + 1, z) < 0) quad(cube(x - 1, y, z - 1), cube(x, y, z - 1), cube(x, y, z), cube(x - 1, y, z));
        if (x >= 1 && y >= 1 && s !== at(x, y, z + 1) < 0) quad(cube(x - 1, y - 1, z), cube(x, y - 1, z), cube(x, y, z), cube(x - 1, y, z));
      }
  if (idx.length === 0) return null;
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), indices: new Uint32Array(idx) };
}
