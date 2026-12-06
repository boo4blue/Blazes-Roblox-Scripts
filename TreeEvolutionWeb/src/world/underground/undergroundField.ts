// What lies under the clearing (game state, no meshes): rocks (some cracked and breakable), water
// pockets, mineral veins, mana crystals, old dead roots, buried seeds and bones, generated from a
// fixed seed so the underground is the same every visit. A uniform grid answers "what is near
// this point" for root collision and tip actions; the root growth space (bounds) lives here too.
import * as THREE from 'three';
import type { ResourceId } from '../../core/resourceLedger';
import type { UndergroundTuning } from '../../data/growthTypes';
import type { GrowthSpace, Sphere } from '../../game/growth/growthSteering';
import { SeededRandom } from '../random';

export type BuriedKind = 'rock' | 'water' | 'mineral' | 'crystal' | 'deadroot' | 'seed' | 'bone' | 'aquifer' | 'treeroots' | 'plantroots';

/**
 * A source tied to something on the surface (game/growth/linkedSources.ts): the aquifer under a pond (pond = index in
 * EssencePonds), the roots of a map tree (dead = a dead tree), or the roots of a plant / mushroom (item = its
 * interactable index; it shares the plant's stock).
 */
export type SourceLink = { type: 'pond'; pond: number } | { type: 'tree'; dead: boolean } | { type: 'plant'; item: number };

export interface BuriedObject {
  id: number;
  kind: BuriedKind;
  label: string;
  pos: THREE.Vector3;
  radius: number;
  cracked: boolean;
  resource: ResourceId | null;
  amount: number;
  capacity: number;
  /** Broken rock, or a seed / bone delivered to the trunk. */
  gone: boolean;
  /** Dead root centre line (obstacle spheres along it). */
  path: THREE.Vector3[] | null;
  /** World time until which a Sense pulse keeps it marked. */
  sensedUntil: number;
  /** Bumped when amount / gone / position changes (visuals react). */
  version: number;
  /** Tied to a surface thing (amount / resource are not used: linkedSources.ts reads the source). Not saved. */
  link: SourceLink | null;
  /** Linked sources: the aquifer lens radius / tree root clump scale, for the model (1 otherwise). */
  size: number;
}

export interface UndergroundSave {
  amounts: Record<string, number>;
  gone: number[];
  moved: Record<string, [number, number, number]>;
}

const LABELS: Record<BuriedKind, string> = {
  rock: 'rock',
  water: 'water pocket',
  mineral: 'mineral vein',
  crystal: 'mana crystal',
  deadroot: 'dead root',
  seed: 'buried seed',
  bone: 'old bone',
  aquifer: 'aquifer',
  treeroots: 'tree roots',
  plantroots: 'plant roots',
};
const SPACING = 0.35; // m of soil kept between generated objects
const PLACE_ATTEMPTS = 60;
const STARTER_MIN = 1.9; // the first water pocket, mineral vein and cracked rock sit this close to the trunk...
const STARTER_MAX = 3.4; // ...so the starting roots find something quickly
const STARTER_DEPTH_MAX = 1.1;
const COMMON_DEPTH_MAX = 5.5; // most objects sit in the upper part of the soil
const DEAD_ROOT_POINTS = 7;
const AREA_MARGIN = 0.8;

export class UndergroundField {
  readonly objects: BuriedObject[] = [];
  private readonly grid = new Map<string, BuriedObject[]>();
  private readonly originalPos = new Map<number, THREE.Vector3>();

  constructor(
    readonly t: UndergroundTuning,
    readonly origin: THREE.Vector3, // trunk base
    private ground: (x: number, z: number) => number,
  ) {
    const rng = new SeededRandom(t.Seed);
    const r = (min: number, max: number) => rng.range(min, max);
    this.place(rng, 'water', t.WaterPockets, () => r(t.WaterRadiusMin, t.WaterRadiusMax), true);
    this.place(rng, 'mineral', t.Minerals, () => t.MineralRadius, true);
    this.place(rng, 'rock', t.Rocks, () => r(t.RockRadiusMin, t.RockRadiusMax), true);
    this.place(rng, 'crystal', t.ManaCrystals, () => t.CrystalRadius, false);
    this.place(rng, 'seed', t.BuriedSeeds, () => t.SeedRadius, true);
    this.place(rng, 'bone', t.Bones, () => t.BoneRadius, false);
    this.placeDeadRoots(rng);
    for (const o of this.objects) {
      this.originalPos.set(o.id, o.pos.clone());
      this.insert(o);
    }
    this.baseCount = this.objects.length;
  }

  /** Generated objects (saved); linked sources come after them. */
  readonly baseCount: number;

  /** A source tied to a surface thing (pond aquifer, tree roots, plant roots). Added in a fixed order, never saved. */
  addLinked(kind: 'aquifer' | 'treeroots' | 'plantroots', pos: THREE.Vector3, radius: number, label: string, link: SourceLink, path: THREE.Vector3[] | null = null, size = 1): BuriedObject {
    const o: BuriedObject = {
      id: this.objects.length,
      kind,
      label,
      pos,
      radius,
      cracked: false,
      resource: null,
      amount: 0,
      capacity: 0,
      gone: false,
      path,
      sensedUntil: 0,
      version: 0,
      link,
      size,
    };
    this.objects.push(o);
    this.insert(o);
    return o;
  }

  get areaFloorY(): number {
    return this.origin.y - this.t.MaxDepth;
  }

  private make(kind: BuriedKind, pos: THREE.Vector3, radius: number, rng: SeededRandom): BuriedObject {
    const t = this.t;
    let resource: ResourceId | null = null;
    let capacity = 0;
    if (kind === 'water') [resource, capacity] = ['Water', t.WaterAmount];
    else if (kind === 'mineral') [resource, capacity] = ['Nutrients', t.MineralAmount];
    else if (kind === 'crystal') [resource, capacity] = ['Mana', t.CrystalAmount];
    else if (kind === 'deadroot') [resource, capacity] = ['Nutrients', t.DeadRootNutrients];
    else if (kind === 'bone') [resource, capacity] = ['Nutrients', t.BoneNutrients];
    const cracked = kind === 'rock' && rng.next() < t.CrackedFraction;
    return {
      id: this.objects.length,
      kind,
      label: cracked ? 'cracked rock' : LABELS[kind],
      pos,
      radius,
      cracked,
      resource,
      amount: capacity,
      capacity,
      gone: false,
      path: null,
      sensedUntil: 0,
      version: 0,
      link: null,
      size: 1,
    };
  }

  private fits(p: THREE.Vector3, radius: number): boolean {
    if (Math.hypot(p.x - this.origin.x, p.z - this.origin.z) < this.t.TrunkKeepOut + radius) return false;
    return this.objects.every((o) => {
      if (o.path) return o.path.every((q) => q.distanceTo(p) > o.radius + radius + SPACING);
      return o.pos.distanceTo(p) > o.radius + radius + SPACING;
    });
  }

  private randomPoint(rng: SeededRandom, radius: number, starter: boolean): THREE.Vector3 {
    const a = rng.range(0, Math.PI * 2);
    const maxR = this.t.AreaHalfExtent - AREA_MARGIN - radius;
    const d = starter ? rng.range(STARTER_MIN, STARTER_MAX) + radius : this.t.TrunkKeepOut + radius + Math.sqrt(rng.next()) * (maxR - this.t.TrunkKeepOut - radius);
    const x = this.origin.x + Math.cos(a) * d;
    const z = this.origin.z + Math.sin(a) * d;
    const top = this.ground(x, z) - this.t.MinDepth - radius - 0.1;
    const bottom = this.areaFloorY + radius + 0.2;
    const deepest = Math.max(bottom, top - (starter ? STARTER_DEPTH_MAX : COMMON_DEPTH_MAX));
    return new THREE.Vector3(x, rng.range(deepest, top), z);
  }

  private place(rng: SeededRandom, kind: BuriedKind, count: number, radius: () => number, firstIsStarter: boolean): void {
    for (let i = 0; i < count; i++) {
      const rad = radius();
      const starter = firstIsStarter && i === 0;
      for (let a = 0; a < PLACE_ATTEMPTS; a++) {
        const p = this.randomPoint(rng, rad, starter);
        if (!this.fits(p, rad)) continue;
        const o = this.make(kind, p, rad, rng);
        if (starter && kind === 'rock') {
          o.cracked = true;
          o.label = 'cracked rock';
        }
        this.objects.push(o);
        break;
      }
    }
  }

  private placeDeadRoots(rng: SeededRandom): void {
    const t = this.t;
    for (let i = 0; i < t.DeadRoots; i++) {
      for (let a = 0; a < PLACE_ATTEMPTS; a++) {
        const start = this.randomPoint(rng, t.DeadRootRadius, false);
        let yaw = rng.range(0, Math.PI * 2);
        let pitch = rng.range(-0.5, 0.1);
        const path = [start];
        const step = t.DeadRootLength / (DEAD_ROOT_POINTS - 1);
        for (let k = 1; k < DEAD_ROOT_POINTS; k++) {
          yaw += rng.range(-0.35, 0.35);
          pitch = Math.min(Math.max(pitch + rng.range(-0.2, 0.2), -0.7), 0.3);
          const prev = path[k - 1];
          path.push(new THREE.Vector3(prev.x + Math.cos(pitch) * Math.cos(yaw) * step, prev.y + Math.sin(pitch) * step, prev.z + Math.cos(pitch) * Math.sin(yaw) * step));
        }
        const inside = path.every(
          (q) =>
            Math.abs(q.x - this.origin.x) < t.AreaHalfExtent - AREA_MARGIN &&
            Math.abs(q.z - this.origin.z) < t.AreaHalfExtent - AREA_MARGIN &&
            q.y < this.ground(q.x, q.z) - t.MinDepth - t.DeadRootRadius &&
            q.y > this.areaFloorY + t.DeadRootRadius,
        );
        if (!inside || !path.every((q) => this.fits(q, t.DeadRootRadius))) continue;
        const o = this.make('deadroot', path[Math.floor(DEAD_ROOT_POINTS / 2)].clone(), t.DeadRootRadius, rng);
        o.path = path;
        this.objects.push(o);
        break;
      }
    }
  }

  // ---- Grid
  private key(ix: number, iz: number): string {
    return `${ix},${iz}`;
  }

  private cellsOf(minX: number, maxX: number, minZ: number, maxZ: number, visit: (k: string) => void): void {
    const c = this.t.GridCellSize;
    for (let ix = Math.floor(minX / c); ix <= Math.floor(maxX / c); ix++) for (let iz = Math.floor(minZ / c); iz <= Math.floor(maxZ / c); iz++) visit(this.key(ix, iz));
  }

  private bounds(o: BuriedObject): [number, number, number, number] {
    const pts = o.path ?? [o.pos];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity; // prettier-ignore
    for (const p of pts) {
      minX = Math.min(minX, p.x - o.radius);
      maxX = Math.max(maxX, p.x + o.radius);
      minZ = Math.min(minZ, p.z - o.radius);
      maxZ = Math.max(maxZ, p.z + o.radius);
    }
    return [minX, maxX, minZ, maxZ];
  }

  private insert(o: BuriedObject): void {
    const [a, b, c, d] = this.bounds(o);
    this.cellsOf(a, b, c, d, (k) => {
      let list = this.grid.get(k);
      if (!list) this.grid.set(k, (list = []));
      if (!list.includes(o)) list.push(o);
    });
  }

  private unlink(o: BuriedObject): void {
    const [a, b, c, d] = this.bounds(o);
    this.cellsOf(a, b, c, d, (k) => {
      const list = this.grid.get(k);
      const i = list ? list.indexOf(o) : -1;
      if (list && i >= 0) list.splice(i, 1);
    });
  }

  /** Objects whose bounds may come within `radius` of p (grid query, no exact test). */
  near(p: THREE.Vector3, radius: number): BuriedObject[] {
    const out = new Set<BuriedObject>();
    this.cellsOf(p.x - radius, p.x + radius, p.z - radius, p.z + radius, (k) => this.grid.get(k)?.forEach((o) => out.add(o)));
    return [...out];
  }

  /** Distance from p to the object's surface (negative inside). */
  surfaceDistance(o: BuriedObject, p: THREE.Vector3): number {
    if (o.path) return Math.min(...o.path.map((q) => q.distanceTo(p))) - o.radius;
    return o.pos.distanceTo(p) - o.radius;
  }

  /** Nearest object (not gone) within reach of p matching the filter. */
  nearest(p: THREE.Vector3, reach: number, filter: (o: BuriedObject) => boolean): { obj: BuriedObject; dist: number } | null {
    let best: { obj: BuriedObject; dist: number } | null = null;
    for (const o of this.near(p, reach + 1.5)) {
      if (o.gone || !filter(o)) continue;
      const d = this.surfaceDistance(o, p);
      if (d <= reach && (!best || d < best.dist)) best = { obj: o, dist: d };
    }
    return best;
  }

  byId(id: number): BuriedObject | undefined {
    return this.objects[id];
  }

  /** Rocks and dead roots block roots (water, minerals and crystals can be grown into). */
  obstacleSpheres(p: THREE.Vector3, radius: number, out: Sphere[]): Sphere[] {
    for (const o of this.near(p, radius + 0.2)) {
      if (o.gone) continue;
      if (o.kind === 'rock') out.push({ x: o.pos.x, y: o.pos.y, z: o.pos.z, r: o.radius, label: o.label });
      else if (o.kind === 'deadroot' && o.path) for (const q of o.path) out.push({ x: q.x, y: q.y, z: q.z, r: o.radius, label: o.label });
    }
    return out;
  }

  /** Where roots may grow: under the soil (MinDepth), above MaxDepth, inside the clearing area. */
  /**
   * Where roots may grow. aboveGround > 0 lets them break out of the soil and grow up to that many metres above
   * the ground (they pass straight through the surface; the area edge and bedrock still hold).
   */
  rootSpace(aboveGround = 0): GrowthSpace {
    const t = this.t;
    return {
      obstacles: (p, radius, out) => this.obstacleSpheres(p, radius, out),
      clamp: (p) => {
        const q = p.clone();
        const half = t.RootAreaHalfExtent;
        const dx = q.x - this.origin.x;
        const dz = q.z - this.origin.z;
        if (Math.abs(dx) > half) {
          q.x = this.origin.x + Math.sign(dx) * half;
          return { point: q, normal: new THREE.Vector3(Math.sign(dx), 0, 0), reason: 'The edge of the forest floor - too far from the trunk' };
        }
        if (Math.abs(dz) > half) {
          q.z = this.origin.z + Math.sign(dz) * half;
          return { point: q, normal: new THREE.Vector3(0, 0, Math.sign(dz)), reason: 'The edge of the forest floor - too far from the trunk' };
        }
        const ceiling = aboveGround > 0 ? this.ground(q.x, q.z) + aboveGround : this.ground(q.x, q.z) - t.MinDepth;
        if (q.y > ceiling) {
          q.y = ceiling;
          return { point: q, normal: new THREE.Vector3(0, 1, 0), reason: aboveGround > 0 ? 'Roots reach no higher' : 'Roots stay under the soil' };
        }
        if (q.y < this.areaFloorY) {
          q.y = this.areaFloorY;
          return { point: q, normal: new THREE.Vector3(0, -1, 0), reason: 'Bedrock - too hard to go deeper' };
        }
        return { point: p, normal: null, reason: '' };
      },
    };
  }

  /** Moves a carried object (follows the tip that holds it). */
  moveTo(o: BuriedObject, p: THREE.Vector3): void {
    this.unlink(o);
    o.pos.copy(p);
    this.insert(o);
    o.version++;
  }

  take(o: BuriedObject, amount: number): number {
    const got = Math.min(Math.max(amount, 0), o.amount);
    o.amount -= got;
    if (got > 0) o.version++;
    return got;
  }

  remove(o: BuriedObject): void {
    o.gone = true;
    o.version++;
  }

  /** Sense pulse: marks everything within the radius until now + SenseSeconds. */
  sense(p: THREE.Vector3, now: number): number {
    let n = 0;
    for (const o of this.near(p, this.t.SenseRadius)) {
      if (o.gone || this.surfaceDistance(o, p) > this.t.SenseRadius) continue;
      o.sensedUntil = now + this.t.SenseSeconds;
      n++;
    }
    return n;
  }

  toSave(): UndergroundSave {
    const s: UndergroundSave = { amounts: {}, gone: [], moved: {} };
    for (const o of this.objects.slice(0, this.baseCount)) {
      if (o.amount !== o.capacity) s.amounts[o.id] = Math.round(o.amount * 100) / 100;
      if (o.gone) s.gone.push(o.id);
      const orig = this.originalPos.get(o.id);
      if (orig && orig.distanceToSquared(o.pos) > 1e-6) s.moved[o.id] = [o.pos.x, o.pos.y, o.pos.z];
    }
    return s;
  }

  restore(s: UndergroundSave | undefined): void {
    if (!s) return;
    for (const [id, v] of Object.entries(s.amounts ?? {})) {
      const o = Number(id) < this.baseCount ? this.objects[Number(id)] : undefined;
      if (o && Number.isFinite(v)) o.amount = Math.min(Math.max(v, 0), o.capacity);
    }
    for (const id of s.gone ?? []) {
      const o = id < this.baseCount ? this.objects[id] : undefined;
      if (o) o.gone = true;
    }
    for (const [id, p] of Object.entries(s.moved ?? {})) {
      const o = Number(id) < this.baseCount ? this.objects[Number(id)] : undefined;
      if (o && Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) this.moveTo(o, new THREE.Vector3(p[0], p[1], p[2]));
    }
    for (const o of this.objects) o.version++;
  }
}
