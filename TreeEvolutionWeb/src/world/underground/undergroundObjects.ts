// Meshes for everything underground: buried objects (rocks with visible cracks, translucent water
// pockets, mineral clusters, glowing mana crystals, seeds, bones, old dead roots), soil creatures,
// scattered pebbles for depth, the underside of the surface as a ceiling, bedrock and the edge of
// the dig area. Low-poly, built once; per frame only moved / changed things are touched.
import * as THREE from 'three';
import { GrowthLook } from '../../config/webTuning';
import { createMaterial } from '../../render/materials';
import { SeededRandom } from '../random';
import type { SoilCreature, SoilCreatures } from './soilCreatures';
import { sourceModel } from './sourceModels';
import type { BuriedObject, UndergroundField } from './undergroundField';

const CEILING_STEP = 1.25; // m between ceiling grid vertices
const CEILING_OFFSET = 0.015; // m below the terrain
const PEBBLE_SEED_SALT = 0x51ab;
const MIN_VISIBLE_FRACTION = 0.35; // drained pockets / crystals shrink to this scale

function vertexColoured(g: THREE.BufferGeometry, colour: (i: number, p: THREE.Vector3) => THREE.Color): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const c = colour(i, p);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function rockGeometry(radius: number, cracked: boolean, seed: number): THREE.BufferGeometry {
  const rng = new SeededRandom(seed);
  const g = new THREE.IcosahedronGeometry(radius, 1);
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    p.multiplyScalar(rng.range(0.82, 1.1));
    p.y *= 0.8;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.computeVertexNormals();
  const base = new THREE.Color(GrowthLook.rock);
  const crack = new THREE.Color(GrowthLook.rockCrack);
  const tilt = rng.range(-0.6, 0.6);
  return vertexColoured(g, (_i, q) => {
    const c = base.clone().multiplyScalar(rng.range(0.8, 1.1));
    // A bright jagged band around the rock marks it as cracked (breakable).
    if (cracked && Math.abs(q.y - q.x * tilt + Math.sin(q.z * 9) * radius * 0.08) < radius * 0.12) return crack;
    return c;
  });
}

interface ObjectVisual {
  obj: BuriedObject;
  node: THREE.Object3D;
  version: number;
}

interface CreatureVisual {
  c: SoilCreature;
  node: THREE.Group;
  parts: THREE.Object3D[];
}

export class UndergroundObjects {
  readonly group = new THREE.Group();
  private readonly visuals: ObjectVisual[] = [];
  private readonly creatures: CreatureVisual[] = [];
  private readonly water: THREE.Material;
  private readonly goldWater: THREE.Material;
  /** Aquifers under a pond holding Life Essence glow gold (set by limbControl). */
  golden: (o: BuriedObject) => boolean = () => false;

  constructor(private field: UndergroundField, soil: SoilCreatures, ground: (x: number, z: number) => number) {
    const L = GrowthLook;
    const surface = createMaterial('surface').material;
    const emissive = createMaterial('emissive').material;
    const water = new THREE.MeshPhongMaterial({ color: L.water, transparent: true, opacity: L.waterOpacity, shininess: 80, emissive: new THREE.Color(L.water).multiplyScalar(0.25), depthWrite: false });

    this.goldWater = new THREE.MeshPhongMaterial({ color: L.aquiferGold, transparent: true, opacity: L.waterOpacity, shininess: 80, emissive: new THREE.Color(L.aquiferGold).multiplyScalar(0.45), depthWrite: false });
    this.water = water;
    for (const o of field.objects) {
      let node: THREE.Object3D;
      const linked = sourceModel(o, { surface, water });
      if (linked) node = linked;
      else switch (o.kind) {
        case 'rock':
          node = new THREE.Mesh(rockGeometry(o.radius, o.cracked, 1000 + o.id), surface);
          break;
        case 'water':
          node = new THREE.Mesh(new THREE.SphereGeometry(o.radius, 16, 10), water);
          node.scale.y = 0.7;
          break;
        case 'mineral': {
          const grp = new THREE.Group();
          const rng = new SeededRandom(2000 + o.id);
          for (let k = 0; k < 6; k++) {
            const m = new THREE.Mesh(vertexColoured(new THREE.OctahedronGeometry(o.radius * rng.range(0.3, 0.5)), () => new THREE.Color(L.mineral).multiplyScalar(rng.range(0.75, 1.15))), surface);
            m.position.set(rng.range(-0.5, 0.5) * o.radius, rng.range(-0.4, 0.4) * o.radius, rng.range(-0.5, 0.5) * o.radius);
            m.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
            grp.add(m);
          }
          node = grp;
          break;
        }
        case 'crystal': {
          const grp = new THREE.Group();
          const rng = new SeededRandom(3000 + o.id);
          for (let k = 0; k < 4; k++) {
            const g = vertexColoured(new THREE.OctahedronGeometry(o.radius * 0.45), () => new THREE.Color(L.crystal).multiplyScalar(rng.range(0.55, 0.9)));
            g.scale(0.6, 1.9, 0.6);
            const m = new THREE.Mesh(g, emissive);
            m.position.set(rng.range(-0.3, 0.3) * o.radius, 0, rng.range(-0.3, 0.3) * o.radius);
            m.rotation.set(rng.range(-0.5, 0.5), rng.range(0, 3), rng.range(-0.5, 0.5));
            grp.add(m);
          }
          node = grp;
          break;
        }
        case 'seed': {
          const g = vertexColoured(new THREE.SphereGeometry(o.radius, 12, 8), (_i, q) => new THREE.Color(L.seed).multiplyScalar(0.8 + q.y / o.radius * 0.25));
          g.scale(1.35, 1, 1);
          const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: L.seedGlow }));
          node = m;
          break;
        }
        case 'bone': {
          const g = vertexColoured(new THREE.CapsuleGeometry(o.radius * 0.35, o.radius * 2.2, 3, 8), () => new THREE.Color(L.bone));
          const m = new THREE.Mesh(g, surface);
          m.rotation.set(Math.PI / 2, 0, 0.6 + o.id);
          node = m;
          break;
        }
        case 'deadroot': {
          const curve = new THREE.CatmullRomCurve3(o.path!.map((p) => p.clone().sub(o.pos)));
          node = new THREE.Mesh(vertexColoured(new THREE.TubeGeometry(curve, 20, o.radius, 6, false), () => new THREE.Color(L.deadRoot)), surface);
          break;
        }
        default:
          node = new THREE.Group();
      }
      node.position.copy(o.pos);
      this.group.add(node);
      this.visuals.push({ obj: o, node, version: -1 });
    }

    // Soil creatures
    const grubMat = new THREE.MeshLambertMaterial({ color: L.grub });
    const beetleMat = new THREE.MeshPhongMaterial({ color: L.beetle, shininess: 90, specular: 0x8899aa });
    const seg = new THREE.SphereGeometry(0.05, 10, 8);
    const shell = new THREE.SphereGeometry(0.07, 12, 8).scale(1.4, 0.7, 1);
    const leg = new THREE.CylinderGeometry(0.006, 0.006, 0.09, 4);
    for (const c of soil.list) {
      const node = new THREE.Group();
      const parts: THREE.Object3D[] = [];
      if (c.kind === 'grub') {
        for (let k = 0; k < 4; k++) {
          const m = new THREE.Mesh(seg, grubMat);
          m.position.x = -k * 0.065;
          m.scale.setScalar(1 - k * 0.12);
          node.add(m);
          parts.push(m);
        }
      } else {
        node.add(new THREE.Mesh(shell, beetleMat));
        for (let k = 0; k < 6; k++) {
          const m = new THREE.Mesh(leg, beetleMat);
          const side = k < 3 ? 1 : -1;
          m.position.set(((k % 3) - 1) * 0.05, -0.02, side * 0.07);
          m.rotation.x = side * 1.1;
          node.add(m);
          parts.push(m);
        }
      }
      this.group.add(node);
      this.creatures.push({ c, node, parts });
    }

    this.buildPebbles(ground);
    this.buildBounds(ground);
  }

  private buildPebbles(ground: (x: number, z: number) => number): void {
    const t = this.field.t;
    const rng = new SeededRandom(t.Seed ^ PEBBLE_SEED_SALT);
    const geo = vertexColoured(new THREE.DodecahedronGeometry(1, 0), () => new THREE.Color(GrowthLook.pebble));
    const half = t.RootAreaHalfExtent;
    const count = Math.round(t.DecorStones * (half / t.AreaHalfExtent) ** 2); // same density over the whole root area
    const im = new THREE.InstancedMesh(geo, createMaterial('surface').material, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const o = this.field.origin;
    for (let i = 0; i < count; i++) {
      const x = o.x + rng.range(-half, half);
      const z = o.z + rng.range(-half, half);
      const y = rng.range(this.field.areaFloorY, ground(x, z) - 0.05);
      const s = rng.range(0.02, 0.09);
      q.setFromEuler(new THREE.Euler(rng.range(0, 3), rng.range(0, 3), 0));
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * 0.7, s));
      im.setMatrixAt(i, m);
    }
    this.group.add(im);
  }

  /** Underside of the surface, bedrock and the four soil walls of the dig area. */
  private buildBounds(ground: (x: number, z: number) => number): void {
    const L = GrowthLook;
    const t = this.field.t;
    const o = this.field.origin;
    const half = t.RootAreaHalfExtent + 1;
    const n = Math.ceil((half * 2) / CEILING_STEP);
    const ceil = new THREE.PlaneGeometry(half * 2, half * 2, n, n);
    ceil.rotateX(Math.PI / 2); // faces down
    const pos = ceil.getAttribute('position');
    const rng = new SeededRandom(t.Seed + 17);
    const dark = new THREE.Color(L.soilCeiling);
    const light = new THREE.Color(L.soilCeilingLight);
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + o.x;
      const z = pos.getZ(i) + o.z;
      pos.setY(i, ground(x, z) - CEILING_OFFSET - o.y);
      const c = dark.clone().lerp(light, rng.next() * 0.6);
      col.set([c.r, c.g, c.b], i * 3);
    }
    ceil.setAttribute('color', new THREE.BufferAttribute(col, 3));
    ceil.computeVertexNormals();
    const ceiling = new THREE.Mesh(ceil, createMaterial('surface').material);
    ceiling.position.copy(o);
    this.group.add(ceiling);

    const floor = new THREE.Mesh(vertexColoured(new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2), () => new THREE.Color(L.bedrock)), createMaterial('surface').material);
    floor.position.set(o.x, this.field.areaFloorY - 0.05, o.z);
    this.group.add(floor);

    const depth = t.MaxDepth + 2;
    const wallGeo = vertexColoured(new THREE.PlaneGeometry(half * 2, depth), () => new THREE.Color(L.wall));
    for (let k = 0; k < 4; k++) {
      const w = new THREE.Mesh(wallGeo, createMaterial('surface').material);
      const a = (k * Math.PI) / 2;
      w.position.set(o.x + Math.cos(a) * half, o.y - depth / 2 + 0.5, o.z + Math.sin(a) * half);
      w.rotation.y = -a - Math.PI / 2; // faces the centre
      this.group.add(w);
    }
  }

  update(): void {
    for (const v of this.visuals) {
      const o = v.obj;
      if (o.kind === 'aquifer') {
        const lens = v.node.userData.lens as THREE.Mesh | undefined;
        if (lens) lens.material = this.golden(o) ? this.goldWater : this.water;
      }
      if (o.version === v.version) continue;
      v.version = o.version;
      v.node.visible = !o.gone;
      if (o.kind !== 'deadroot') v.node.position.copy(o.pos);
      if (o.capacity > 0 && (o.kind === 'water' || o.kind === 'crystal' || o.kind === 'mineral')) {
        const s = MIN_VISIBLE_FRACTION + (1 - MIN_VISIBLE_FRACTION) * (o.amount / o.capacity);
        v.node.scale.set(s, o.kind === 'water' ? s * 0.7 : s, s);
        v.node.visible = !o.gone && o.amount > 0.01;
      }
    }
    for (const cv of this.creatures) {
      const c = cv.c;
      cv.node.visible = c.alive;
      if (!c.alive) continue;
      cv.node.position.copy(c.pos);
      cv.node.rotation.y = -c.heading;
      cv.parts.forEach((p, k) => {
        if (c.kind === 'grub') p.position.y = Math.sin(c.phase + k * 0.9) * 0.012;
        else p.rotation.z = Math.sin(c.phase * 2 + k * 1.7) * 0.5;
      });
    }
  }
}
