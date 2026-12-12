// Models for the generated buried things (user 2026-12-06: "the models underground make sense and look good"), built
// once per object, positions relative to o.pos:
//  - rock: a faceted layered boulder (horizontal strata, dark crack veins, darker at the foot) with a few smaller
//    stones and a skirt of dark soil at its foot; cracked rocks show a pale jagged split (RockLook);
//  - water pocket: a lumpy lens of water resting in a bed of dark, damp soil;
//  - mineral vein: a flat seam of grey stone studded with ochre ore nubs;
//  - mana crystal: a fan of six-sided glowing crystals growing from a small dark stone;
//  - buried seed: an acorn-like nut with a cap and a pale sprout curling out;
//  - old bone: a long bone with knobbed ends and a smaller one across it;
//  - dead root: a gnarled tapering root with knots and side rootlets.
// The bounding size stays within o.radius (path radius for dead roots) so what you see matches what roots hit.
import * as THREE from 'three';
import { GrowthLook, RockLook } from '../../config/webTuning';
import { SeededRandom } from '../random';
import { taperedTube } from './sourceModels';
import type { BuriedObject } from './undergroundField';

export interface BuriedMaterials {
  surface: THREE.Material;
  /** Flat-shaded (crisp facets) for rocks. */
  rock: THREE.Material;
  emissive: THREE.Material;
  water: THREE.Material;
  seed: THREE.Material;
}

function coloured(g: THREE.BufferGeometry, colour: (p: THREE.Vector3, i: number) => THREE.Color): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const c = colour(p, i);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Lumpy sphere: each vertex pushed in / out by a smooth seeded noise (so neighbours agree and no cracks open). */
function lumpy(radius: number, detail: number, amount: number, rng: SeededRandom): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  const f = [rng.range(1.5, 3), rng.range(1.5, 3), rng.range(1.5, 3)];
  const ph = [rng.range(0, 6), rng.range(0, 6), rng.range(0, 6)];
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n = p.clone().normalize();
    const k = 1 + amount * (Math.sin(n.x * f[0] + ph[0]) * Math.sin(n.y * f[1] + ph[1]) + 0.5 * Math.sin(n.z * f[2] * 2 + ph[2]));
    p.multiplyScalar(k);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  return g;
}

function rock(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const R = RockLook;
  const rng = new SeededRandom(1000 + o.id);
  const grp = new THREE.Group();
  const r = o.radius;
  const base = new THREE.Color(L.rock);
  const strata = new THREE.Color(L.rockStrata);
  const crack = new THREE.Color(L.rockCrack);
  const vein = new THREE.Color(R.veinColor);
  const tilt = rng.range(-0.6, 0.6);
  const bandPhase = rng.range(0, 6);
  // Dark crack veins: thin slices through the rock along random planes.
  const veins = Array.from({ length: R.veins }, () => ({
    n: new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize(),
    d: rng.range(-0.4, 0.4) * r,
  }));
  const shade = (q: THREE.Vector3) => R.baseShade + (1 - R.baseShade) * THREE.MathUtils.smoothstep(q.y, -r * 0.7, 0);
  const main = lumpy(r * 0.92, R.detail, 0.14, rng);
  main.scale(1, 0.78, 1.05);
  coloured(main, (q) => {
    // Pale jagged split around a cracked (breakable) rock.
    if (o.cracked && Math.abs(q.y - q.x * tilt + Math.sin(q.z * 9) * r * 0.08) < r * 0.1) return crack;
    if (veins.some((v) => Math.abs(q.dot(v.n) - v.d) < R.veinWidth * r)) return vein.clone().multiplyScalar(shade(q));
    // Horizontal strata of the stone, darker towards the foot (soil occlusion).
    const band = Math.sin((q.y / r) * 9 + bandPhase) > 0.35 ? strata : base;
    return band.clone().multiplyScalar((0.85 + 0.2 * Math.sin(q.x * 7 + q.z * 5)) * shade(q));
  });
  grp.add(new THREE.Mesh(main, m.rock));
  // A few loose stones at its foot.
  for (let k = 0; k < 3; k++) {
    const s = r * rng.range(0.14, 0.24);
    const a = rng.range(0, Math.PI * 2);
    const g = coloured(lumpy(s, 0, 0.15, rng), () => base.clone().multiplyScalar(rng.range(0.55, 0.8)));
    const mesh = new THREE.Mesh(g, m.rock);
    mesh.position.set(Math.cos(a) * r * 0.78, -r * 0.55 + s * 0.5, Math.sin(a) * r * 0.78);
    grp.add(mesh);
  }
  // The dark soil it sits in.
  const dirt = new THREE.Color(R.skirtColor);
  const skirt = coloured(lumpy(r * R.skirtRadius, 1, 0.12, rng), () => dirt.clone().multiplyScalar(rng.range(0.8, 1.3)));
  skirt.scale(1, R.skirtHeight / R.skirtRadius, 1);
  const skirtMesh = new THREE.Mesh(skirt, m.rock);
  skirtMesh.position.y = -r * 0.5;
  grp.add(skirtMesh);
  return grp;
}

function water(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const rng = new SeededRandom(4000 + o.id);
  const grp = new THREE.Group();
  const r = o.radius;
  const lens = new THREE.Mesh(lumpy(r * 0.9, 2, 0.1, rng), m.water);
  lens.scale.set(1, 0.62, 1);
  grp.add(lens);
  // The damp soil it rests in: a dark bowl under the water.
  const damp = new THREE.Color(L.dampSoil);
  const bowl = coloured(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), (q) => damp.clone().multiplyScalar(0.9 + 0.2 * Math.sin(q.x * 11 + q.z * 7)));
  const bed = new THREE.Mesh(bowl, m.surface);
  bed.scale.set(1, 0.7, 1);
  grp.add(bed);
  return grp;
}

function mineral(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const rng = new SeededRandom(2000 + o.id);
  const grp = new THREE.Group();
  const r = o.radius;
  const seam = new THREE.Color(L.seam);
  const slab = coloured(lumpy(r, 1, 0.12, rng), (q) => seam.clone().multiplyScalar(0.85 + 0.25 * Math.sin(q.x * 13)));
  slab.scale(1, 0.38, 0.7);
  const slabMesh = new THREE.Mesh(slab, m.surface);
  slabMesh.rotation.set(rng.range(-0.4, 0.4), rng.range(0, Math.PI), rng.range(-0.6, 0.6));
  grp.add(slabMesh);
  const ore = new THREE.Color(L.mineral);
  for (let k = 0; k < 8; k++) {
    const g = coloured(new THREE.OctahedronGeometry(r * rng.range(0.2, 0.32)), () => ore.clone().multiplyScalar(rng.range(0.9, 1.3)));
    const nub = new THREE.Mesh(g, m.surface);
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(0.1, 0.65) * r;
    // On the seam's faces (top and bottom), poking out of the stone.
    nub.position.set(Math.cos(a) * d, (k % 2 ? 1 : -1) * r * 0.32, Math.sin(a) * d * 0.7);
    nub.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
    slabMesh.add(nub);
  }
  return grp;
}

function crystal(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const rng = new SeededRandom(3000 + o.id);
  const grp = new THREE.Group();
  const r = o.radius;
  const stone = coloured(lumpy(r * 0.38, 1, 0.15, rng), () => new THREE.Color(L.crystalBase).multiplyScalar(rng.range(0.8, 1.1)));
  const foot = new THREE.Mesh(stone, m.surface);
  foot.position.y = -r * 0.45;
  grp.add(foot);
  const glow = new THREE.Color(L.crystal);
  for (let k = 0; k < 6; k++) {
    const len = r * rng.range(0.55, 1.05) * (k === 0 ? 1.25 : 1);
    const w = r * rng.range(0.1, 0.16);
    const shaft = new THREE.CylinderGeometry(w, w * 1.1, len * 0.75, 6).translate(0, len * 0.375, 0);
    const tip = new THREE.ConeGeometry(w, len * 0.25, 6).translate(0, len * 0.875, 0);
    for (const g of [shaft, tip]) {
      coloured(g, (q) => glow.clone().multiplyScalar(0.5 + 0.5 * (q.y / len)));
      const c = new THREE.Mesh(g, m.emissive);
      c.position.set(rng.range(-0.12, 0.12) * r, -r * 0.4, rng.range(-0.12, 0.12) * r);
      // The first stands up; the rest fan out around it.
      const a = (k / 6) * Math.PI * 2;
      const lean = k === 0 ? 0.1 : rng.range(0.35, 0.8);
      c.rotation.set(Math.sin(a) * lean, 0, Math.cos(a) * lean);
      grp.add(c);
    }
  }
  return grp;
}

function seed(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const grp = new THREE.Group();
  const r = o.radius;
  const nutCol = new THREE.Color(L.seed);
  const nut = coloured(new THREE.SphereGeometry(r * 0.75, 14, 10), (q) => nutCol.clone().multiplyScalar(0.8 + (q.y / r) * 0.3));
  nut.scale(0.85, 1.15, 0.85);
  grp.add(new THREE.Mesh(nut, m.seed));
  const capCol = new THREE.Color(L.seedCap);
  const cap = coloured(new THREE.SphereGeometry(r * 0.72, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), (q) => capCol.clone().multiplyScalar(0.8 + 0.3 * Math.abs(Math.sin(q.x * 40) * Math.sin(q.z * 40))));
  const capMesh = new THREE.Mesh(cap, m.surface);
  capMesh.position.y = r * 0.42;
  capMesh.scale.y = 0.6;
  grp.add(capMesh);
  // A pale sprout curling out of the tip.
  const sprout = taperedTube([new THREE.Vector3(0, r * 0.75, 0), new THREE.Vector3(r * 0.25, r * 1.0, 0), new THREE.Vector3(r * 0.5, r * 0.95, r * 0.1)], r * 0.09, r * 0.03, new THREE.Color(L.sprout), 6, 5);
  grp.add(new THREE.Mesh(sprout, m.surface));
  grp.rotation.set(0.4, o.id, 0.3); // lying a little on its side
  return grp;
}

function bone(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const grp = new THREE.Group();
  const r = o.radius;
  const col = new THREE.Color(L.bone);
  const shade = new THREE.Color(L.boneShade);
  const make = (len: number, thick: number) => {
    const b = new THREE.Group();
    const shaft = coloured(new THREE.CylinderGeometry(thick, thick, len, 8), (q) => col.clone().lerp(shade, 0.5 + 0.5 * Math.sin(q.y * 20)));
    b.add(new THREE.Mesh(shaft, m.surface));
    for (const end of [-1, 1])
      for (const side of [-1, 1]) {
        const knob = new THREE.Mesh(coloured(new THREE.SphereGeometry(thick * 1.45, 8, 6), () => col), m.surface);
        knob.position.set(side * thick * 0.9, (end * len) / 2, 0);
        b.add(knob);
      }
    return b;
  };
  const big = make(r * 1.6, r * 0.16);
  big.rotation.set(Math.PI / 2, 0, 0.6 + o.id);
  grp.add(big);
  const small = make(r * 0.9, r * 0.1);
  small.rotation.set(Math.PI / 2, 0, 0.6 + o.id + 1.2);
  small.position.set(r * 0.15, -r * 0.1, r * 0.05);
  grp.add(small);
  return grp;
}

function deadRoot(o: BuriedObject, m: BuriedMaterials): THREE.Object3D {
  const L = GrowthLook;
  const rng = new SeededRandom(6000 + o.id);
  const grp = new THREE.Group();
  const pts = o.path!.map((p) => p.clone().sub(o.pos));
  const bark = new THREE.Color(L.deadRoot);
  grp.add(new THREE.Mesh(taperedTube(pts, o.radius * 1.15, o.radius * 0.35, bark, 28, 7), m.surface));
  // Knots and side rootlets along it.
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k];
    const along = pts[k + 1].clone().sub(pts[k - 1]).normalize();
    const side = new THREE.Vector3(-along.z, rng.range(-0.4, 0.1), along.x).normalize().multiplyScalar(rng.next() < 0.5 ? -1 : 1);
    const width = o.radius * (1.15 - (0.8 * k) / pts.length);
    if (k % 2 === 1) {
      const knot = new THREE.Mesh(coloured(new THREE.SphereGeometry(width * 1.25, 7, 5), () => bark.clone().multiplyScalar(0.8)), m.surface);
      knot.position.copy(p);
      knot.scale.set(1, 0.8, 1);
      grp.add(knot);
    }
    const len = rng.range(0.25, 0.5);
    const end = p.clone().addScaledVector(side, len).addScaledVector(along, len * 0.4).add(new THREE.Vector3(0, -len * 0.25, 0));
    const mid = p.clone().lerp(end, 0.5).add(new THREE.Vector3(0, rng.range(-0.05, 0.05), 0));
    grp.add(new THREE.Mesh(taperedTube([p, mid, end], width * 0.45, 0.008, bark, 6, 5), m.surface));
  }
  return grp;
}

/** The model for a generated buried object (null for linked sources: sourceModels.ts). */
export function buriedModel(o: BuriedObject, m: BuriedMaterials): THREE.Object3D | null {
  switch (o.kind) {
    case 'rock':
      return rock(o, m);
    case 'water':
      return water(o, m);
    case 'mineral':
      return mineral(o, m);
    case 'crystal':
      return crystal(o, m);
    case 'seed':
      return seed(o, m);
    case 'bone':
      return bone(o, m);
    case 'deadroot':
      return o.path ? deadRoot(o, m) : null;
    default:
      return null;
  }
}
