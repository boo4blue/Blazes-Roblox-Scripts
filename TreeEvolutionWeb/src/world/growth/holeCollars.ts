// Dirt round the holes a root opens in the ground (game/surface/groundDamage.ts), user 2026-12-12: "add little dirt
// around the hole ... so we dont see a flat seam and it connects to whatever edges its connected to so nothing floats".
// The ground is a thin sheet cut open by a mask, so a hole's edge read as a flat seam with nothing under it. Along every
// edge between a hole cell and an open-ground cell this draws:
//  - a wall of dark soil from a little above the ground down to below the hole depth (it meets the soil tunnel), and
//  - a lumpy lip of loose dirt from the edge out onto the ground, every vertex on the ground's own height, so it hugs
//    slopes and never floats.
// Corner heights are seeded by position, so neighbouring edges share them and the lip is continuous. Rebuilt only when
// the number of hole cells changes. Numbers: HoleCollarLook (webTuning.ts).
import * as THREE from 'three';
import { HoleCollarLook as L } from '../../config/webTuning';
import { createMaterial } from '../../render/materials';
import type { GroundDamage } from '../../game/surface/groundDamage';

/** 0..1 hash of a grid corner (stable). */
function hash(i: number, k: number): number {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class HoleCollars {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.BufferGeometry();
  private builtHoles = -1;

  constructor(private readonly damage: GroundDamage, private readonly ground: (x: number, z: number) => number) {
    this.mesh = new THREE.Mesh(this.geometry, createMaterial('surface').material);
    (this.mesh.material as THREE.Material).side = THREE.DoubleSide;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Edge pieces drawn (tests). */
  edges = 0;

  update(): void {
    const d = this.damage;
    if (d.holeCells === this.builtHoles) return;
    this.builtHoles = d.holeCells;
    const pos: number[] = [];
    const col: number[] = [];
    const n = d.n;
    const c = d.t.Cell;
    const wallTop = new THREE.Color(L.wallTop);
    const wallBottom = new THREE.Color(L.wallBottom);
    const lipIn = new THREE.Color(L.lipInner);
    const lipOut = new THREE.Color(L.lipOuter);
    const tmp = new THREE.Color();
    const isHole = (i: number, k: number) => i >= 0 && k >= 0 && i < n && k < n && d.hole[i + n * k] > 0;
    const lip = (i: number, k: number) => L.lipHeight + (hash(i, k) - 0.5) * 2 * L.lipJitter;
    const vert = (x: number, y: number, z: number, colour: THREE.Color, shade = 1) => {
      pos.push(x, y, z);
      tmp.copy(colour).multiplyScalar(shade);
      col.push(tmp.r, tmp.g, tmp.b);
    };
    let edges = 0;
    // Marching squares over the cell centres (the mask is linearly filtered, so its cut edge runs about halfway
    // between a hole cell's centre and an open one): smooth diagonal edges instead of cell stair-steps.
    const px = (i: number) => d.x0 + (i + 0.5) * c;
    const pz = (k: number) => d.z0 + (k + 0.5) * c;
    const seg = (x1: number, z1: number, x2: number, z2: number, holeX: number, holeZ: number) => {
      edges++;
      // Outward = away from the hole side of the square.
      let nx = z2 - z1;
      let nz = -(x2 - x1);
      const len = Math.hypot(nx, nz) || 1;
      nx /= len;
      nz /= len;
      const mx = (x1 + x2) / 2;
      const mz = (z1 + z2) / 2;
      if ((holeX - mx) * nx + (holeZ - mz) * nz > 0) {
        nx = -nx;
        nz = -nz;
      }
      const ka = [Math.round(x1 * 8), Math.round(z1 * 8)];
      const kb = [Math.round(x2 * 8), Math.round(z2 * 8)];
      const ga = this.ground(x1, z1);
      const gb = this.ground(x2, z2);
      const la = lip(ka[0], ka[1]);
      const lb = lip(kb[0], kb[1]);
      const shadeA = 1 - L.shadeJitter * hash(ka[0] + 31, ka[1] + 17);
      const shadeB = 1 - L.shadeJitter * hash(kb[0] + 31, kb[1] + 17);
      // Wall: top at the lip, down into the soil.
      vert(x1, ga + la, z1, wallTop, shadeA);
      vert(x2, gb + lb, z2, wallTop, shadeB);
      vert(x2, gb - L.wallDepth, z2, wallBottom);
      vert(x1, ga + la, z1, wallTop, shadeA);
      vert(x2, gb - L.wallDepth, z2, wallBottom);
      vert(x1, ga - L.wallDepth, z1, wallBottom);
      // Lip: from the wall top out onto the ground (on its height, a hair under so it blends into the grass). Both
      // ends push out along the averaged-ish normal; widths seeded per end so neighbours match.
      const wa = L.lipWidth * (0.75 + 0.5 * hash(ka[0] + 5, ka[1] + 9));
      const wb = L.lipWidth * (0.75 + 0.5 * hash(kb[0] + 5, kb[1] + 9));
      const oax = x1 + nx * wa;
      const oaz = z1 + nz * wa;
      const obx = x2 + nx * wb;
      const obz = z2 + nz * wb;
      vert(x1, ga + la, z1, lipIn, shadeA);
      vert(oax, this.ground(oax, oaz) - L.sink, oaz, lipOut, shadeA);
      vert(obx, this.ground(obx, obz) - L.sink, obz, lipOut, shadeB);
      vert(x1, ga + la, z1, lipIn, shadeA);
      vert(obx, this.ground(obx, obz) - L.sink, obz, lipOut, shadeB);
      vert(x2, gb + lb, z2, lipIn, shadeB);
    };
    for (let k = -1; k < n; k++) {
      for (let i = -1; i < n; i++) {
        const a = isHole(i, k) ? 1 : 0; // (i, k)
        const b = isHole(i + 1, k) ? 1 : 0; // (i+1, k)
        const e = isHole(i + 1, k + 1) ? 1 : 0; // (i+1, k+1)
        const f = isHole(i, k + 1) ? 1 : 0; // (i, k+1)
        const code = a | (b << 1) | (e << 2) | (f << 3);
        if (code === 0 || code === 15) continue;
        const x0 = px(i);
        const x1 = px(i + 1);
        const z0 = pz(k);
        const z1 = pz(k + 1);
        const xm = (x0 + x1) / 2;
        const zm = (z0 + z1) / 2;
        // Edge midpoints: bottom (z0), right (x1), top (z1), left (x0).
        const B: [number, number] = [xm, z0];
        const R: [number, number] = [x1, zm];
        const T: [number, number] = [xm, z1];
        const Lf: [number, number] = [x0, zm];
        // A point inside the hole part of this square (for the outward side).
        const hx = (a * x0 + b * x1 + e * x1 + f * x0) / (a + b + e + f);
        const hz = (a * z0 + b * z0 + e * z1 + f * z1) / (a + b + e + f);
        const S = (p: [number, number], q: [number, number]) => seg(p[0], p[1], q[0], q[1], hx, hz);
        switch (code) {
          case 1: case 14: S(Lf, B); break;
          case 2: case 13: S(B, R); break;
          case 4: case 11: S(R, T); break;
          case 8: case 7: S(T, Lf); break;
          case 3: case 12: S(Lf, R); break;
          case 6: case 9: S(B, T); break;
          case 5: S(Lf, T); S(B, R); break;
          case 10: S(Lf, B); S(R, T); break;
        }
      }
    }
    this.edges = edges;
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.geometry.computeVertexNormals();
    this.mesh.visible = edges > 0;
  }

  dispose(): void {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
