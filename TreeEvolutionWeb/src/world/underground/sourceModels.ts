// Models for the underground sources tied to surface things (user 2026-12-06): a pond's aquifer (a flat, translucent
// lens of water with a pale rim of wet sand), a map tree's root clump (thick tapering arms out of a root crown) and a
// plant's root tuft (a short taproot with fine hair roots). Built once per object; positions are relative to o.pos.
import * as THREE from 'three';
import { GrowthLook } from '../../config/webTuning';
import { SeededRandom } from '../random';
import type { BuriedObject } from './undergroundField';

/** A tube along a curve whose radius goes from r0 at the start to r1 at the end, vertex coloured. */
export function taperedTube(points: THREE.Vector3[], r0: number, r1: number, colour: THREE.Color, segments = 16, sides = 6): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, segments, 1, sides, false);
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u, c);
    const r = r0 + (r1 - r0) * u;
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
      const shade = 0.8 + 0.25 * Math.sin(j * 2.1 + i * 0.7); // bark streaks
      col.set([colour.r * shade, colour.g * shade, colour.b * shade], k * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export interface SourceMaterials {
  surface: THREE.Material;
  water: THREE.Material;
}

/** The model for a linked source (null for other kinds). */
export function sourceModel(o: BuriedObject, m: SourceMaterials): THREE.Object3D | null {
  const L = GrowthLook;
  if (o.kind === 'aquifer') {
    const grp = new THREE.Group();
    const lens = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 12), m.water);
    lens.scale.set(o.size, o.radius, o.size);
    grp.add(lens);
    // Wet sand around it: a slightly larger, flatter disc under the water.
    const sand = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.surface);
    const g = sand.geometry;
    const col = new Float32Array(g.getAttribute('position').count * 3);
    const c = new THREE.Color(L.aquiferSand);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    sand.scale.set(o.size * 1.12, o.radius * 0.9, o.size * 1.12);
    sand.position.y = -o.radius * 0.15;
    grp.add(sand);
    grp.userData.lens = lens;
    return grp;
  }
  if (o.kind === 'treeroots' && o.path) {
    const grp = new THREE.Group();
    const bark = new THREE.Color(o.link?.type === 'tree' && o.link.dead ? L.deadRoot : L.treeRoot);
    const centre = o.path[0];
    const s = o.size;
    // Root crown: a short thick stump going up into the trunk above.
    grp.add(new THREE.Mesh(taperedTube([new THREE.Vector3(0, 0.6 * s, 0), new THREE.Vector3(0, 0.25 * s, 0), new THREE.Vector3(0, -0.15 * s, 0)], 0.32 * s, 0.24 * s, bark, 4, 8), m.surface));
    for (let a = 0; (a * 3 + 3) < o.path.length; a++) {
      const pts = [new THREE.Vector3(0, 0.05 * s, 0), ...o.path.slice(1 + a * 3, 4 + a * 3).map((p) => p.clone().sub(centre))];
      grp.add(new THREE.Mesh(taperedTube(pts, 0.17 * s, 0.025, bark, 14, 6), m.surface));
      // A side root off each arm.
      const mid = pts[2];
      const side = new THREE.Vector3(-(pts[3].z - pts[1].z), -0.3, pts[3].x - pts[1].x).normalize().multiplyScalar(0.6 * s);
      grp.add(new THREE.Mesh(taperedTube([mid, mid.clone().addScaledVector(side, 0.5).add(new THREE.Vector3(0, -0.05, 0)), mid.clone().add(side)], 0.06 * s, 0.015, bark, 6, 5), m.surface));
    }
    return grp;
  }
  if (o.kind === 'plantroots') {
    const grp = new THREE.Group();
    const rng = new SeededRandom(5000 + o.id);
    const c = new THREE.Color(L.plantRoot);
    const top = new THREE.Vector3(0, o.radius + 0.15, 0); // up to the plant's base
    grp.add(new THREE.Mesh(taperedTube([top, new THREE.Vector3(0, 0, 0), new THREE.Vector3(rng.range(-0.04, 0.04), -o.radius, rng.range(-0.04, 0.04))], 0.035, 0.008, c, 8, 5), m.surface));
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + rng.range(-0.3, 0.3);
      const len = o.radius * rng.range(0.7, 1.2);
      const start = new THREE.Vector3(0, rng.range(-0.05, 0.12), 0);
      const end = new THREE.Vector3(Math.cos(a) * len, start.y - rng.range(0.1, 0.3), Math.sin(a) * len);
      const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, rng.range(-0.04, 0.06), 0));
      grp.add(new THREE.Mesh(taperedTube([start, mid, end], 0.012, 0.003, c, 6, 4), m.surface));
    }
    return grp;
  }
  return null;
}
