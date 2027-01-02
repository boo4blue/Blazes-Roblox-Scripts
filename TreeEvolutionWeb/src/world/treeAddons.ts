// Add-on meshes on the player's tree (Advanced Tree Evolution part 4): thorns, glowing motes, root
// buttresses, blossoms, stone plates and a glowing heart knot, from the species path and the mutations
// (game/treeForm.ts). Pieces sit on the generated tree itself: thorns and plates on bark vertices,
// blossoms and motes on leaf vertices, buttresses round the trunk base. Blossoms, motes and the heart
// knot are unlit (emissive). Seeded, so the same form always
// gets the same pieces. Counts / sizes / colours: formTuning.json; the shape proportions are below.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TransitionTuning } from '../data/formTypes';
import type { FormAddon, TreeForm } from '../game/treeForm';
import { createMaterial, type MaterialKind, type TreeMaterial } from '../render/materials';
import type { MeshArrays } from '../wasm/coreBridge';
import { UE_TO_M } from '../wasm/coreBridge';
import { SeededRandom } from './random';

// Shape proportions (multiples of the add-on's Size).
const THORN_LENGTH = 2.2;
const THORN_SEGMENTS = 5;
const BUTTRESS_HEIGHT = 2.6;
const BUTTRESS_REACH = 2.2;
const BUTTRESS_THICKNESS = 0.3;
const PLATE_THICKNESS = 0.25;
const MOTE_DRIFT = 2.5; // motes float this many sizes out from their leaf
const HEART_PULSE = 0.15; // heart knot scale swing
const HEART_PULSE_SPEED = 2.2;
// Where on the tree (fractions of the tree height / trunk radius).
const THORN_MIN_HEIGHT = 0.12;
const PLATE_HEIGHT: [number, number] = [0.04, 0.6];
const PLATE_MAX_TRUNK_RADII = 1.6;
const HEART_HEIGHT = 0.4;
const HEART_DEPTH = 0.75; // centre this far out of the trunk radius (partly embedded)
const BUTTRESS_INSET = 0.7;
const ADDON_SEED_SALT = 0x7a3;

interface Vertex {
  p: THREE.Vector3;
  n: THREE.Vector3;
}

function vertices(m: MeshArrays | null): Vertex[] {
  if (!m) return [];
  const out: Vertex[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    out.push({ p: new THREE.Vector3(m.positions[i], m.positions[i + 1], m.positions[i + 2]), n: new THREE.Vector3(m.normals[i], m.normals[i + 1], m.normals[i + 2]).normalize() });
  }
  return out;
}

/** A template geometry with every vertex coloured `color` (the tree materials use vertex colours). */
function coloured(g: THREE.BufferGeometry, color: [number, number, number]): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(color, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.deleteAttribute('uv');
  return geo;
}

function buttressGeometry(): THREE.BufferGeometry {
  // A right-triangle fin: tall against the trunk (x = 0), reaching out along +x on the ground.
  const h = BUTTRESS_HEIGHT;
  const l = BUTTRESS_REACH;
  const w = BUTTRESS_THICKNESS / 2;
  const v = [
    [0, h, -w], [0, 0, -w], [l, 0, -w],
    [0, h, w], [l, 0, w], [0, 0, w],
    [0, h, -w], [l, 0, -w], [l, 0, w], [0, h, -w], [l, 0, w], [0, h, w],
    [0, 0, -w], [0, 0, w], [l, 0, w], [0, 0, -w], [l, 0, w], [l, 0, -w],
  ].flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Picks `count` vertices (repeats allowed when there are fewer). */
function pick<T>(rng: SeededRandom, list: T[], count: number): T[] {
  if (!list.length) return [];
  return Array.from({ length: count }, () => list[rng.int(0, list.length - 1)]);
}

interface Mote {
  mesh: THREE.Mesh;
  home: THREE.Vector3;
  phase: number;
}

export class TreeAddons {
  readonly group = new THREE.Group();
  private motes: Mote[] = [];
  private hearts: THREE.Mesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];

  constructor(
    form: TreeForm,
    bark: MeshArrays | null,
    leaves: MeshArrays | null,
    seed: number,
    private materials: TreeMaterial[],
    private tr: TransitionTuning,
  ) {
    const rng = new SeededRandom((seed ^ ADDON_SEED_SALT) >>> 0);
    const height = form.heightCm * UE_TO_M;
    const radius = form.trunkRadiusCm * UE_TO_M;
    const barkV = vertices(bark);
    const leafV = vertices(leaves);
    for (const a of form.addons) this.build(a, rng, height, radius, barkV, leafV);
  }

  private material(kind: MaterialKind): THREE.Material {
    const m = createMaterial(kind);
    this.materials.push(m);
    return m.material;
  }

  /** Merges `count` transformed copies of `template` into one mesh. */
  private merged(addon: FormAddon['kind'], template: THREE.BufferGeometry, matrices: THREE.Matrix4[], kind: MaterialKind): void {
    this.counted(addon, matrices.length);
    if (!matrices.length) return;
    const parts = matrices.map((m) => template.clone().applyMatrix4(m));
    const g = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    template.dispose();
    if (!g) return;
    this.geometries.push(g);
    const mesh = new THREE.Mesh(g, this.material(kind));
    mesh.castShadow = kind !== 'emissive';
    this.group.add(mesh);
  }

  private build(a: FormAddon, rng: SeededRandom, height: number, radius: number, barkV: Vertex[], leafV: Vertex[]): void {
    const s = a.size;
    const q = new THREE.Quaternion();
    const m = (pos: THREE.Vector3, rot: THREE.Quaternion, scale: THREE.Vector3) => new THREE.Matrix4().compose(pos, rot, scale);
    switch (a.kind) {
      case 'thorns': {
        const spots = pick(rng, barkV.filter((v) => v.p.y > height * THORN_MIN_HEIGHT), a.count);
        const cone = new THREE.ConeGeometry(0.5, 1, THORN_SEGMENTS).translate(0, 0.5, 0);
        this.merged(
          a.kind,
          coloured(cone, a.color),
          spots.map((v) => m(v.p, q.clone().setFromUnitVectors(UP, v.n), new THREE.Vector3(s, s * THORN_LENGTH, s))),
          'surface',
        );
        break;
      }
      case 'plates': {
        const near = barkV.filter((v) => v.p.y > height * PLATE_HEIGHT[0] && v.p.y < height * PLATE_HEIGHT[1] && Math.hypot(v.p.x, v.p.z) < radius * PLATE_MAX_TRUNK_RADII);
        const spots = pick(rng, near, a.count);
        this.merged(
          a.kind,
          coloured(new THREE.BoxGeometry(1, 1, 1), a.color),
          spots.map((v) => m(v.p, q.clone().setFromUnitVectors(UP, v.n), new THREE.Vector3(s * rng.range(0.8, 1.3), s * PLATE_THICKNESS, s * rng.range(0.8, 1.3)))),
          'surface',
        );
        break;
      }
      case 'buttresses': {
        const mats: THREE.Matrix4[] = [];
        const offset = rng.range(0, Math.PI * 2);
        for (let i = 0; i < a.count; i++) {
          const ang = offset + (Math.PI * 2 * i) / a.count + rng.range(-0.2, 0.2);
          const dir = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
          const pos = dir.clone().multiplyScalar(radius * BUTTRESS_INSET);
          // Fin's +x points out from the trunk.
          const rot = new THREE.Quaternion().setFromAxisAngle(UP, -ang);
          mats.push(m(pos, rot, new THREE.Vector3(s * rng.range(0.85, 1.15), s * rng.range(0.85, 1.15), s)));
        }
        this.merged(a.kind, coloured(buttressGeometry(), a.color), mats, 'surface');
        break;
      }
      case 'blossoms': {
        const spots = pick(rng, leafV, a.count);
        this.merged(
          a.kind,
          coloured(new THREE.IcosahedronGeometry(1, 0), a.color),
          spots.map((v) => m(v.p.clone().addScaledVector(v.n, s * 0.5), q.clone(), new THREE.Vector3(s, s * 0.7, s))),
          'emissive', // unlit: reads as a blossom in shade too
        );
        break;
      }
      case 'motes': {
        const geo = coloured(new THREE.IcosahedronGeometry(1, 1), a.color);
        this.geometries.push(geo);
        const mat = this.material('emissive');
        for (const v of pick(rng, leafV, a.count)) {
          const out = new THREE.Vector3(v.p.x, 0, v.p.z).normalize();
          const home = v.p.clone().addScaledVector(out, s * MOTE_DRIFT * rng.range(0.5, 1.5));
          home.y += s * rng.range(0, MOTE_DRIFT);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.scale.setScalar(s * rng.range(0.7, 1.2));
          mesh.position.copy(home);
          this.group.add(mesh);
          this.motes.push({ mesh, home, phase: rng.range(0, Math.PI * 2) });
          this.counted(a.kind, 1);
        }
        break;
      }
      case 'heartglow': {
        const geo = coloured(new THREE.IcosahedronGeometry(1, 2), a.color);
        this.geometries.push(geo);
        const mat = this.material('emissive');
        for (let i = 0; i < a.count; i++) {
          const ang = rng.range(0, Math.PI * 2);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(Math.cos(ang) * radius * HEART_DEPTH, height * HEART_HEIGHT * rng.range(0.9, 1.1), Math.sin(ang) * radius * HEART_DEPTH);
          mesh.scale.setScalar(s);
          mesh.userData.size = s;
          this.group.add(mesh);
          this.hearts.push(mesh);
          this.counted(a.kind, 1);
        }
        break;
      }
    }
  }

  /** Pieces placed, by kind (test hook). */
  readonly counts: Partial<Record<FormAddon['kind'], number>> = {};

  private counted(kind: FormAddon['kind'], n: number): void {
    this.counts[kind] = (this.counts[kind] ?? 0) + n;
  }

  /** Real time: motes bob, the heart knot pulses. */
  update(realTime: number): void {
    const bob = this.tr.MoteBobMetres;
    const sp = this.tr.MoteBobSpeed;
    for (const mo of this.motes) {
      mo.mesh.position.set(mo.home.x, mo.home.y + Math.sin(realTime * sp + mo.phase) * bob, mo.home.z);
    }
    for (const h of this.hearts) h.scale.setScalar((h.userData.size as number) * (1 + HEART_PULSE * Math.sin(realTime * HEART_PULSE_SPEED)));
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.group.removeFromParent();
  }
}
