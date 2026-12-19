// Meshes for everything underground: buried objects (models in buriedModels.ts / sourceModels.ts, rims on usable
// things in buriedOutline.ts), soil creatures,
// scattered pebbles for depth, the underside of the surface as a ceiling, bedrock and the edge of
// the dig area. Low-poly, built once; per frame only moved / changed things are touched.
import * as THREE from 'three';
import { GrowthLook, NestLook } from '../../config/webTuning';
import { createMaterial } from '../../render/materials';
import { SeededRandom } from '../random';
import type { SoilCreature, SoilCreatures } from './soilCreatures';
import { addOutline, outlineColour } from './buriedOutline';
import { buriedModel } from './buriedModels';
import { NodeSparkles } from './nodeSparkles';
import { sourceModel } from './sourceModels';
import { waterPocketMaterial, waterTime } from './waterPocketShader';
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
  /** Bedrock bed and the four side walls; lowered when Digging Roots lets roots dig past the bedrock line. */
  private floorMesh: THREE.Mesh | null = null;
  private walls: THREE.Mesh[] = [];
  private extraDepth = 0;
  private readonly creatures: CreatureVisual[] = [];
  private readonly water: THREE.Material;
  private readonly goldWater: THREE.Material;
  private readonly sparkles: NodeSparkles;
  private readonly soil: SoilCreatures;
  private readonly grubMat = new THREE.MeshLambertMaterial({ color: GrowthLook.grub });
  private readonly beetleMat = new THREE.MeshPhongMaterial({ color: GrowthLook.beetle, shininess: 90, specular: 0x8899aa });
  private readonly antMat = new THREE.MeshPhongMaterial({ color: NestLook.ant, shininess: 60, specular: 0x664433 });
  private readonly seg = new THREE.SphereGeometry(0.05, 10, 8);
  private readonly shell = new THREE.SphereGeometry(0.07, 12, 8).scale(1.4, 0.7, 1);
  private readonly leg = new THREE.CylinderGeometry(0.006, 0.006, 0.09, 4);
  private readonly antPart = new THREE.SphereGeometry(0.022, 8, 6);
  private readonly antLeg = new THREE.CylinderGeometry(0.003, 0.003, 0.05, 4);
  /** Aquifers under a pond holding Life Essence glow gold (set by limbControl). */
  golden: (o: BuriedObject) => boolean = () => false;

  constructor(private field: UndergroundField, soil: SoilCreatures, ground: (x: number, z: number) => number) {
    const L = GrowthLook;
    const surface = createMaterial('surface').material;
    const emissive = createMaterial('emissive').material;
    const water = waterPocketMaterial();
    this.goldWater = waterPocketMaterial(true);
    this.water = water;
    const rock = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const seedMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: L.seedGlow });
    for (const o of field.objects) {
      const node = sourceModel(o, { surface, water }) ?? buriedModel(o, { surface, rock, emissive, water, seed: seedMat }) ?? new THREE.Group();
      const rim = outlineColour(o);
      if (rim !== null) addOutline(node, rim);
      node.position.copy(o.pos);
      this.group.add(node);
      this.visuals.push({ obj: o, node, version: -1 });
    }
    this.sparkles = new NodeSparkles(field.objects);
    this.group.add(this.sparkles.points);

    // Soil creatures (nests breed more later: visuals are added as the list grows, see syncCreatures).
    this.soil = soil;
    this.syncCreatures();

    this.buildPebbles(ground);
    this.buildBounds(ground);
  }

  /** Adds visuals for creatures the list gained (nests breed new bugs; slots are reused, so this only grows). */
  private syncCreatures(): void {
    for (let i = this.creatures.length; i < this.soil.list.length; i++) {
      const c = this.soil.list[i];
      const node = new THREE.Group();
      const parts: THREE.Object3D[] = [];
      if (c.kind === 'grub') {
        for (let k = 0; k < 4; k++) {
          const m = new THREE.Mesh(this.seg, this.grubMat);
          m.position.x = -k * 0.065;
          m.scale.setScalar(1 - k * 0.12);
          node.add(m);
          parts.push(m);
        }
      } else if (c.kind === 'ant') {
        // Head, thorax, a big abdomen, six thin legs.
        for (const [x, s] of [[0.035, 0.8], [0, 0.75], [-0.045, 1.25]] as const) {
          const m = new THREE.Mesh(this.antPart, this.antMat);
          m.position.x = x;
          m.scale.set(s * 1.2, s * 0.9, s);
          node.add(m);
        }
        for (let k = 0; k < 6; k++) {
          const m = new THREE.Mesh(this.antLeg, this.antMat);
          const side = k < 3 ? 1 : -1;
          m.position.set(((k % 3) - 1) * 0.018, -0.01, side * 0.025);
          m.rotation.x = side * 1.2;
          node.add(m);
          parts.push(m);
        }
      } else {
        node.add(new THREE.Mesh(this.shell, this.beetleMat));
        for (let k = 0; k < 6; k++) {
          const m = new THREE.Mesh(this.leg, this.beetleMat);
          const side = k < 3 ? 1 : -1;
          m.position.set(((k % 3) - 1) * 0.05, -0.02, side * 0.07);
          m.rotation.x = side * 1.1;
          node.add(m);
          parts.push(m);
        }
      }
      if (c.queen) node.scale.setScalar(NestLook.queenScale);
      this.group.add(node);
      this.creatures.push({ c, node, parts });
    }
  }

  private buildPebbles(ground: (x: number, z: number) => number): void {
    const t = this.field.t;
    const rng = new SeededRandom(t.Seed ^ PEBBLE_SEED_SALT);
    const geo = vertexColoured(new THREE.DodecahedronGeometry(1, 0), () => new THREE.Color(1, 1, 1));
    // Pebble colour by soil layer: dark topsoil stones, reddish clay lumps, grey deep stone.
    const layers = [new THREE.Color(GrowthLook.pebble), new THREE.Color(GrowthLook.pebbleClay), new THREE.Color(GrowthLook.pebbleDeep)];
    const Ly = t.Layers;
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
      const d = ground(x, z) - t.MinDepth - y;
      im.setColorAt(i, layers[d < Ly.TopsoilDepth ? 0 : d < Ly.SubsoilDepth ? 1 : 2].clone().multiplyScalar(rng.range(0.8, 1.15)));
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
    const ceiling = new THREE.Mesh(ceil, createMaterial('surface', false, false, 1, true).material); // cut by cave mouths
    ceiling.position.copy(o);
    this.group.add(ceiling);

    // Bedrock: a rough, faceted stone bed (dips only, so it never rises into root space) in light and dark slate,
    // not a flat plane, so it reads as stone instead of a dark pool under the soil bands (user 2026-12-06).
    const bed = new THREE.PlaneGeometry(half * 2, half * 2, n, n).rotateX(-Math.PI / 2);
    const bedPos = bed.getAttribute('position');
    const bedDark = new THREE.Color(L.bedrock);
    const bedLight = new THREE.Color(L.bedrockLight);
    const bedCol = new Float32Array(bedPos.count * 3);
    for (let i = 0; i < bedPos.count; i++) {
      bedPos.setY(i, -rng.range(0, L.bedrockRoughness));
      const c = bedDark.clone().lerp(bedLight, rng.next());
      bedCol.set([c.r, c.g, c.b], i * 3);
    }
    bed.setAttribute('color', new THREE.BufferAttribute(bedCol, 3));
    bed.computeVertexNormals();
    const floor = new THREE.Mesh(bed.toNonIndexed(), createMaterial('surface').material);
    floor.geometry.computeVertexNormals(); // flat facets
    floor.position.set(o.x, this.field.areaFloorY - 0.05, o.z);
    this.group.add(floor);
    this.floorMesh = floor;

    const depth = t.MaxDepth + 2;
    const wallGeo = vertexColoured(new THREE.PlaneGeometry(half * 2, depth), () => new THREE.Color(L.wall));
    for (let k = 0; k < 4; k++) {
      const w = new THREE.Mesh(wallGeo, createMaterial('surface').material);
      const a = (k * Math.PI) / 2;
      w.position.set(o.x + Math.cos(a) * half, o.y - depth / 2 + 0.5, o.z + Math.sin(a) * half);
      w.rotation.y = -a - Math.PI / 2; // faces the centre
      this.group.add(w);
      this.walls.push(w);
    }
  }

  /** Digging Roots: the drawn bedrock sits `extra` m below the bedrock line (the deepest any root may reach). */
  setExtraDepth(extra: number): void {
    if (extra === this.extraDepth || !this.floorMesh) return;
    this.extraDepth = extra;
    this.floorMesh.position.y = this.field.areaFloorY - 0.05 - extra;
    const depth = this.field.t.MaxDepth + 2;
    for (const w of this.walls) {
      w.scale.y = (depth + extra) / depth;
      w.position.y = this.field.origin.y - (depth + extra) / 2 + 0.5;
    }
  }

  /** Real time drives the water ripples / caustics and the node sparkles. */
  update(realTime: number): void {
    waterTime.value = realTime;
    this.sparkles.update(realTime);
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
        v.node.scale.setScalar(s);
        v.node.visible = !o.gone && o.amount > 0.01;
      }
    }
    this.syncCreatures();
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
