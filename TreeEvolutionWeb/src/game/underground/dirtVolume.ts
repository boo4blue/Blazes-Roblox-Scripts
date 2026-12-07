// Diggable voxel dirt inside nests and caves (underground system phase 2, user 2026-12-06: "big underground areas
// and i can tunnel in … i can destroy their bases by digging out enough of it"). Hybrid dirt: the root tunnels
// (tunnelNetwork.ts) are everywhere; a Chamber is a box of real dirt around a nest or cave, sampled every CellSize m
// as a signed distance (negative = air, positive = dirt, clamped to ±Range). Its halls / tubes start hollow, walls
// made lumpy by seeded noise. A root tip inside a chamber digs a DigRadius ball each time it has moved DigStep m.
// `dug` counts sample points that were dirt at the start and are air now (phase 3 uses it for "dug out X%").
// The outermost layer of points always stays dirt, so a chamber never opens onto its box edge (except above the
// ground in an `openToSky` chamber: a nest's exit shaft). Pure game state,
// saved (spec + quantized samples, run-length coded, only for chambers that were dug); world/underground/dirtView.ts
// draws it. Phases 3 / 4 add the chambers (nests, caves). Numbers: growthTuning.json Dirt.
import * as THREE from 'three';
import type { DirtTuning } from '../../data/growthTypes';
import type { Limb } from '../growth/limb';

/** Plain-number description of a chamber (saved as is). */
export interface ChamberSpec {
  id: string;
  /** Box corner (lowest x, y, z) and size, m. */
  min: [number, number, number];
  size: [number, number, number];
  /** Air balls [x, y, z, r]. */
  halls: [number, number, number, number][];
  /** Air tubes [ax, ay, az, bx, by, bz, r]. */
  tubes?: [number, number, number, number, number, number, number][];
  seed: number;
  /** Everything above the ground inside the box is air (a nest's exit shaft reaches the surface). */
  openToSky?: boolean;
  /** With openToSky: the air starts this far under the ground (a cave keeps its dirt ceiling under the terrain). */
  skySink?: number;
  /** Drawn from above the ground too (a cave seen through its mouth). */
  surface?: boolean;
  /** A block of plain soil (digging overhaul phase B): made where a root first digs outside the nests and caves,
   *  on a SoilChunk grid, overlapping its neighbours by one cell. Its edge can be dug (the neighbour carries on). */
  soil?: boolean;
}

export interface DirtSave {
  chambers: { spec: ChamberSpec; data?: string }[];
}

/** Repeatable 0..1 hash of a lattice point. */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b9) ^ Math.imul(seed | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth 3D value noise, −1..1, features about 1 unit apart. */
export function valueNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const fz = smooth(z - iz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz, seed);
  const x00 = lerp(c(0, 0, 0), c(1, 0, 0), fx);
  const x10 = lerp(c(0, 1, 0), c(1, 1, 0), fx);
  const x01 = lerp(c(0, 0, 1), c(1, 0, 1), fx);
  const x11 = lerp(c(0, 1, 1), c(1, 1, 1), fx);
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz) * 2 - 1;
}

/** Distance from p to segment ab. */
function segDist(px: number, py: number, pz: number, t: [number, number, number, number, number, number, number]): number {
  const [ax, ay, az, bx, by, bz] = t;
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const len2 = abx * abx + aby * aby + abz * abz;
  let k = len2 > 0 ? ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / len2 : 0;
  k = Math.max(0, Math.min(1, k));
  return Math.hypot(px - ax - abx * k, py - ay - aby * k, pz - az - abz * k);
}

export class Chamber {
  /** Sample points per axis. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly origin: THREE.Vector3;
  /** Signed distance per point, m (negative = air). Index x + nx·(y + ny·z). */
  readonly d: Float32Array;
  /** 1 where the point was dirt (d ≥ 0) when the chamber was made. Air is always d < 0. */
  private readonly solidAtStart: Uint8Array;
  /** Points that were dirt at the start. */
  readonly solid0: number;
  /** Of those, how many are air now. */
  dug = 0;
  /** Bumped on every dig. */
  version = 0;
  /** Was dug since it was made (only these are saved with their samples). */
  modified = false;
  /** Chunk keys whose mesh is stale (the view takes them). */
  private readonly dirty = new Set<number>();
  readonly chunksX: number;
  readonly chunksY: number;
  readonly chunksZ: number;

  constructor(
    readonly spec: ChamberSpec,
    readonly t: DirtTuning,
    ground?: (x: number, z: number) => number,
  ) {
    const c = t.CellSize;
    this.origin = new THREE.Vector3(...spec.min);
    this.nx = Math.max(3, Math.round(spec.size[0] / c) + 1);
    this.ny = Math.max(3, Math.round(spec.size[1] / c) + 1);
    this.nz = Math.max(3, Math.round(spec.size[2] / c) + 1);
    const n = this.nx * this.ny * this.nz;
    this.d = new Float32Array(n);
    this.solidAtStart = new Uint8Array(n);
    const R = t.Range;
    let solid = 0;
    for (let z = 0; z < this.nz; z++)
      for (let y = 0; y < this.ny; y++)
        for (let x = 0; x < this.nx; x++) {
          const i = x + this.nx * (y + this.ny * z);
          let v = R;
          const px = this.origin.x + x * c;
          const py = this.origin.y + y * c;
          const pz = this.origin.z + z * c;
          if (!this.isBorder(x, y, z)) {
            for (const h of spec.halls) v = Math.min(v, Math.hypot(px - h[0], py - h[1], pz - h[2]) - h[3]);
            for (const tb of spec.tubes ?? []) v = Math.min(v, segDist(px, py, pz, tb) - tb[6]);
            const s = 1 / t.NoiseScale;
            v += t.NoiseAmp * valueNoise3(px * s, py * s, pz * s, spec.seed);
          }
          if (spec.openToSky && ground) v = Math.min(v, ground(px, pz) - (spec.skySink ?? 0) - py); // air above the ground, border too
          v = Math.max(-R, Math.min(R, v));
          this.d[i] = v;
          if (v >= 0) {
            this.solidAtStart[i] = 1;
            solid++;
          }
        }
    this.solid0 = solid;
    this.chunksX = Math.ceil((this.nx - 1) / t.ChunkCells);
    this.chunksY = Math.ceil((this.ny - 1) / t.ChunkCells);
    this.chunksZ = Math.ceil((this.nz - 1) / t.ChunkCells);
    for (let k = 0; k < this.chunksX * this.chunksY * this.chunksZ; k++) this.dirty.add(k);
  }

  get id(): string {
    return this.spec.id;
  }

  /** Share of the starting dirt dug out, 0..1. */
  get dugFraction(): number {
    return this.solid0 > 0 ? this.dug / this.solid0 : 0;
  }

  private isBorder(x: number, y: number, z: number): boolean {
    return x === 0 || y === 0 || z === 0 || x === this.nx - 1 || y === this.ny - 1 || z === this.nz - 1;
  }

  index(x: number, y: number, z: number): number {
    return x + this.nx * (y + this.ny * z);
  }

  contains(p: THREE.Vector3): boolean {
    const c = this.t.CellSize;
    return (
      p.x >= this.origin.x && p.y >= this.origin.y && p.z >= this.origin.z &&
      p.x <= this.origin.x + (this.nx - 1) * c && p.y <= this.origin.y + (this.ny - 1) * c && p.z <= this.origin.z + (this.nz - 1) * c
    );
  }

  /** Signed distance at p (trilinear; +Range outside the box). */
  sample(p: THREE.Vector3): number {
    if (!this.contains(p)) return this.t.Range;
    const c = this.t.CellSize;
    const fx = (p.x - this.origin.x) / c;
    const fy = (p.y - this.origin.y) / c;
    const fz = (p.z - this.origin.z) / c;
    const x = Math.min(Math.floor(fx), this.nx - 2);
    const y = Math.min(Math.floor(fy), this.ny - 2);
    const z = Math.min(Math.floor(fz), this.nz - 2);
    const tx = fx - x;
    const ty = fy - y;
    const tz = fz - z;
    const v = (dx: number, dy: number, dz: number) => this.d[this.index(x + dx, y + dy, z + dz)];
    const l = (a: number, b: number, k: number) => a + (b - a) * k;
    return l(l(l(v(0, 0, 0), v(1, 0, 0), tx), l(v(0, 1, 0), v(1, 1, 0), tx), ty), l(l(v(0, 0, 1), v(1, 0, 1), tx), l(v(0, 1, 1), v(1, 1, 1), tx), ty), tz);
  }

  /** Hollows a ball (never the outer layer). Returns how many points turned from dirt to air. */
  dig(center: THREE.Vector3, radius: number): number {
    const c = this.t.CellSize;
    const edge = this.spec.soil ? 0 : 1; // soil: the edge too (its neighbour overlaps it)
    const lo = (v: number, o: number) => Math.max(edge, Math.floor((v - radius - o) / c));
    const hi = (v: number, o: number, n: number) => Math.min(n - 1 - edge, Math.ceil((v + radius - o) / c));
    const x0 = lo(center.x, this.origin.x);
    const y0 = lo(center.y, this.origin.y);
    const z0 = lo(center.z, this.origin.z);
    const x1 = hi(center.x, this.origin.x, this.nx);
    const y1 = hi(center.y, this.origin.y, this.ny);
    const z1 = hi(center.z, this.origin.z, this.nz);
    if (x0 > x1 || y0 > y1 || z0 > z1) return 0;
    let opened = 0;
    let changed = false;
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const dist = Math.hypot(this.origin.x + x * c - center.x, this.origin.y + y * c - center.y, this.origin.z + z * c - center.z) - radius;
          const i = this.index(x, y, z);
          if (dist >= this.d[i]) continue;
          if (this.d[i] >= 0 && dist < 0 && this.solidAtStart[i]) opened++;
          this.d[i] = Math.max(dist, -this.t.Range);
          changed = true;
        }
    if (!changed) return 0;
    this.dug += opened;
    this.version++;
    this.modified = true;
    // Points x0..x1 feed cubes x0-1..x1.
    const C = this.t.ChunkCells;
    const cr = (a: number, b: number, n: number) => [Math.max(0, Math.floor((a - 1) / C)), Math.min(n - 1, Math.floor(b / C))];
    const [cx0, cx1] = cr(x0, x1, this.chunksX);
    const [cy0, cy1] = cr(y0, y1, this.chunksY);
    const [cz0, cz1] = cr(z0, z1, this.chunksZ);
    for (let z = cz0; z <= cz1; z++) for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) this.dirty.add(this.chunkKey(x, y, z));
    return opened;
  }

  chunkKey(x: number, y: number, z: number): number {
    return x + this.chunksX * (y + this.chunksY * z);
  }

  /** Stale chunk keys since the last call (for the view). */
  takeDirty(): number[] {
    const out = [...this.dirty];
    this.dirty.clear();
    return out;
  }

  /** Samples quantized to bytes, run-length coded ([value, count ≤ 255] pairs), base64. */
  encode(): string {
    const R = this.t.Range;
    const pairs: number[] = [];
    let prev = -1;
    let run = 0;
    for (let i = 0; i < this.d.length; i++) {
      // 127 = 0; the sign is kept (air stays air, dirt stays dirt).
      const raw = Math.round(((this.d[i] / R) * 0.5 + 0.5) * 254);
      const q = this.d[i] < 0 ? Math.min(raw, 126) : Math.max(raw, 127);
      if (q === prev && run < 255) run++;
      else {
        if (run) pairs.push(prev, run);
        prev = q;
        run = 1;
      }
    }
    if (run) pairs.push(prev, run);
    let s = '';
    for (let i = 0; i < pairs.length; i += 4096) s += String.fromCharCode(...pairs.slice(i, i + 4096));
    return btoa(s);
  }

  /** Applies saved samples (ignored if the size does not match). */
  decode(data: string): boolean {
    const raw = atob(data);
    const R = this.t.Range;
    const out = new Float32Array(this.d.length);
    let k = 0;
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const v = ((raw.charCodeAt(i) / 254) * 2 - 1) * R;
      const n = raw.charCodeAt(i + 1);
      if (k + n > out.length) return false;
      out.fill(v, k, k + n);
      k += n;
    }
    if (k !== out.length) return false;
    this.d.set(out);
    let dug = 0;
    for (let i = 0; i < out.length; i++) if (this.solidAtStart[i] && out[i] < 0) dug++;
    this.dug = dug;
    this.modified = true;
    this.version++;
    for (let i = 0; i < this.chunksX * this.chunksY * this.chunksZ; i++) this.dirty.add(i);
    return true;
  }
}

const soilId = (ix: number, iy: number, iz: number) => `soil:${ix}:${iy}:${iz}`;

export class DirtVolume {
  readonly chambers = new Map<string, Chamber>();
  /** Bumped when chambers are added / removed or dug. */
  version = 0;
  private readonly lastDig = new Map<number, THREE.Vector3>(); // limb id -> tip when it last dug
  /** Nest and cave chambers (not soil). */
  private readonly special: Chamber[] = [];

  constructor(
    private readonly t: DirtTuning,
    private readonly ground?: (x: number, z: number) => number,
    /** Bedrock: no soil is made below it. */
    private readonly floorY = -Infinity,
  ) {}

  /** Adds a chamber (no-op if the id exists). */
  add(spec: ChamberSpec): Chamber {
    const had = this.chambers.get(spec.id);
    if (had) return had;
    const ch = new Chamber(spec, this.t, this.ground);
    this.chambers.set(spec.id, ch);
    if (!spec.soil) this.special.push(ch);
    this.version++;
    return ch;
  }

  remove(id: string): void {
    const ch = this.chambers.get(id);
    if (!ch) return;
    this.chambers.delete(id);
    const k = this.special.indexOf(ch);
    if (k >= 0) this.special.splice(k, 1);
    this.version++;
  }

  /** Nests and caves first, then the soil block whose grid cell holds p. */
  chamberAt(p: THREE.Vector3): Chamber | null {
    for (const ch of this.special) if (ch.contains(p)) return ch;
    const S = this.t.SoilChunk;
    const ch = this.chambers.get(soilId(Math.floor(p.x / S), Math.floor(p.y / S), Math.floor(p.z / S)));
    return ch && ch.contains(p) ? ch : null;
  }

  /** The nest or cave chamber holding p (not soil). */
  specialAt(p: THREE.Vector3): Chamber | null {
    for (const ch of this.special) if (ch.contains(p)) return ch;
    return null;
  }

  /** Spec of the soil block at grid cell (ix, iy, iz), or null where it would be above the ground / under bedrock.
   *  Its top is SoilTopGap under the lowest ground over it (the terrain stays the roof until phase D). */
  soilSpec(ix: number, iy: number, iz: number): ChamberSpec | null {
    const S = this.t.SoilChunk;
    const c = this.t.CellSize;
    const x0 = ix * S;
    const y0 = iy * S;
    const z0 = iz * S;
    let top = Infinity;
    if (this.ground) for (let x = 0; x <= S + c + 1e-6; x += S / 4) for (let z = 0; z <= S + c + 1e-6; z += S / 4) top = Math.min(top, this.ground(x0 + x, z0 + z));
    top -= this.t.SoilTopGap;
    const lo = Math.max(y0, Math.floor((this.floorY - c) / c) * c);
    const hi = Math.min(y0 + S + c, lo + Math.floor((top - lo) / c) * c);
    if (hi - lo < 2 * c) return null;
    return { id: soilId(ix, iy, iz), min: [x0, lo, z0], size: [S + c, hi - lo, S + c], halls: [], seed: this.t.SoilSeed, soil: true };
  }

  /** Makes the soil blocks a ball at p with radius r reaches (nest / cave air copied in). */
  ensureSoil(p: THREE.Vector3, r: number): void {
    const S = this.t.SoilChunk;
    const c = this.t.CellSize;
    const f = (v: number) => Math.floor(v / S);
    // A point on a block's low edge also lies in the block below (one-cell overlap).
    const g = (v: number) => Math.floor((v - c) / S);
    for (let ix = g(p.x - r); ix <= f(p.x + r); ix++)
      for (let iy = g(p.y - r); iy <= f(p.y + r); iy++)
        for (let iz = g(p.z - r); iz <= f(p.z + r); iz++) {
          if (this.chambers.has(soilId(ix, iy, iz))) continue;
          const spec = this.soilSpec(ix, iy, iz);
          if (!spec) continue;
          const ch = this.add(spec);
          this.mergeSpecial(ch);
        }
  }

  /** Copies the nests' / caves' air into a new soil block where they overlap. */
  private mergeSpecial(ch: Chamber): void {
    const c = this.t.CellSize;
    const p = new THREE.Vector3();
    for (const o of this.special) {
      const a = o.origin;
      const b = a.clone().add(new THREE.Vector3(...o.spec.size));
      const hi = ch.origin.clone().add(new THREE.Vector3(...ch.spec.size));
      if (b.x < ch.origin.x || b.y < ch.origin.y || b.z < ch.origin.z || a.x > hi.x || a.y > hi.y || a.z > hi.z) continue;
      for (let z = 0; z < ch.nz; z++)
        for (let y = 0; y < ch.ny; y++)
          for (let x = 0; x < ch.nx; x++) {
            p.set(ch.origin.x + x * c, ch.origin.y + y * c, ch.origin.z + z * c);
            if (!o.contains(p)) continue;
            const i = ch.index(x, y, z);
            const v = o.sample(p);
            if (v < ch.d[i]) {
              ch.d[i] = v;
              ch.modified = true; // saved with its samples
            }
          }
    }
  }

  /** True inside a chamber's air (outside chambers: false — the tunnels answer there). */
  isAir(p: THREE.Vector3): boolean {
    const ch = this.chamberAt(p);
    return ch ? ch.sample(p) < 0 : false;
  }

  /** Digs a ball in every chamber it reaches. Returns points opened. */
  dig(center: THREE.Vector3, radius: number): number {
    let opened = 0;
    let changed = false;
    for (const ch of this.chambers.values()) {
      const v = ch.version;
      opened += ch.dig(center, radius);
      if (ch.version !== v) changed = true;
    }
    if (changed) this.version++;
    return opened;
  }

  /** Root tips inside chambers dig as they move. */
  update(limbs: readonly Limb[]): void {
    if (this.chambers.size === 0) return;
    const alive = new Set<number>();
    for (const l of limbs) {
      if (l.kind !== 'root' || l.withered) continue;
      alive.add(l.id);
      const tip = l.tip();
      const inSpecial = !!this.specialAt(tip);
      // Outside the nests and caves: plain soil, dug wherever the tip is under the ground (phase B).
      if (!inSpecial && !(this.ground && tip.y < this.ground(tip.x, tip.z) - this.t.SoilTopGap)) continue;
      const last = this.lastDig.get(l.id);
      if (last && last.distanceTo(tip) < this.t.DigStep) continue;
      const r = inSpecial ? this.t.DigRadius : this.t.SoilDigRadius;
      this.ensureSoil(tip, r);
      this.dig(tip, r);
      if (last) last.copy(tip);
      else this.lastDig.set(l.id, tip.clone());
    }
    for (const id of this.lastDig.keys()) if (!alive.has(id)) this.lastDig.delete(id);
  }

  toSave(): DirtSave {
    return { chambers: [...this.chambers.values()].map((ch) => (ch.modified ? { spec: ch.spec, data: ch.encode() } : { spec: ch.spec })) };
  }

  restore(s: DirtSave | undefined): void {
    if (!s?.chambers) return;
    for (const c of s.chambers) {
      const ch = this.add(c.spec);
      if (c.data) ch.decode(c.data);
    }
    this.version++;
  }
}
