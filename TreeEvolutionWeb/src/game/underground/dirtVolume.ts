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

/** Dirt that fell apart (phase C): world positions of the sample points that turned to air. */
export interface Collapse {
  points: THREE.Vector3[];
  center: THREE.Vector3;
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

  /** Digging overhaul phase C: solid points near a dig that no longer reach the box edge through other solid points
   *  (6-neighbour) are a lump hanging in the air: they turn to air. A lump that comes within one point of the edge
   *  counts as held (soil blocks carry on into the neighbour, which shares those two layers), and so does one bigger
   *  than CollapseMaxPoints. Returns the world positions that fell (empty if none). */
  collapseNear(center: THREE.Vector3, radius: number): THREE.Vector3[] {
    const c = this.t.CellSize;
    const reach = radius + 2 * c;
    const cl = (v: number, o: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / c)));
    const ch = (v: number, o: number, n: number) => Math.max(0, Math.min(n - 1, Math.ceil((v - o) / c)));
    const x0 = cl(center.x - reach, this.origin.x, this.nx);
    const y0 = cl(center.y - reach, this.origin.y, this.ny);
    const z0 = cl(center.z - reach, this.origin.z, this.nz);
    const x1 = ch(center.x + reach, this.origin.x, this.nx);
    const y1 = ch(center.y + reach, this.origin.y, this.ny);
    const z1 = ch(center.z + reach, this.origin.z, this.nz);
    const max = this.t.CollapseMaxPoints;
    // 1 = in the lump being flooded, 2 = held (its flood reached the edge or grew too big).
    const state = new Uint8Array(this.d.length);
    const out: THREE.Vector3[] = [];
    const nxy = this.nx * this.ny;
    const nearEdge = (x: number, y: number, z: number) => x <= 1 || y <= 1 || z <= 1 || x >= this.nx - 2 || y >= this.ny - 2 || z >= this.nz - 2;
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const s = this.index(x, y, z);
          if (this.d[s] < 0 || state[s]) continue;
          // Flood the solid part this point belongs to, until it proves held.
          const lump = [s];
          state[s] = 1;
          let held = false;
          for (let k = 0; k < lump.length && !held; k++) {
            const i = lump[k];
            const px = i % this.nx;
            const py = Math.floor(i / this.nx) % this.ny;
            const pz = Math.floor(i / nxy);
            if (nearEdge(px, py, pz) || lump.length > max) {
              held = true;
              break;
            }
            for (const j of [i - 1, i + 1, i - this.nx, i + this.nx, i - nxy, i + nxy]) {
              if (this.d[j] < 0 || state[j] === 1) continue;
              if (state[j] === 2) {
                held = true; // touches dirt already shown to be held
                break;
              }
              state[j] = 1;
              lump.push(j);
            }
          }
          if (held) {
            for (const i of lump) state[i] = 2;
            continue;
          }
          let opened = 0;
          for (const i of lump) {
            if (this.solidAtStart[i]) opened++;
            this.d[i] = -c * 0.5;
            const px = i % this.nx;
            const py = Math.floor(i / this.nx) % this.ny;
            const pz = Math.floor(i / nxy);
            out.push(new THREE.Vector3(this.origin.x + px * c, this.origin.y + py * c, this.origin.z + pz * c));
            this.markPoint(px, py, pz);
          }
          this.dug += opened;
          this.version++;
          this.modified = true;
        }
    return out;
  }

  /** Sets one sample (marks its chunks stale). */
  setSample(i: number, v: number): void {
    if (this.solidAtStart[i] && this.d[i] >= 0 && v < 0) this.dug++;
    this.d[i] = v;
    this.version++;
    this.modified = true;
    this.markPoint(i % this.nx, Math.floor(i / this.nx) % this.ny, Math.floor(i / (this.nx * this.ny)));
  }

  /** Marks the chunks whose cubes use point (px, py, pz) stale. */
  private markPoint(px: number, py: number, pz: number): void {
    const C = this.t.ChunkCells;
    for (const dx of [-1, 0]) for (const dy of [-1, 0]) for (const dz of [-1, 0]) {
      const kx = Math.floor((px + dx) / C);
      const ky = Math.floor((py + dy) / C);
      const kz = Math.floor((pz + dz) / C);
      if (kx >= 0 && ky >= 0 && kz >= 0 && kx < this.chunksX && ky < this.chunksY && kz < this.chunksZ) this.dirty.add(this.chunkKey(kx, ky, kz));
    }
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
/** Numeric key of a soil block's grid cell (fast lookups during a collapse flood). */
const soilKey = (ix: number, iy: number, iz: number) => ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512);

export class DirtVolume {
  readonly chambers = new Map<string, Chamber>();
  /** Bumped when chambers are added / removed or dug. */
  version = 0;
  private readonly lastDig = new Map<number, THREE.Vector3>(); // limb id -> tip when it last dug
  /** Nest and cave chambers (not soil). */
  private readonly special: Chamber[] = [];
  private readonly collapses: Collapse[] = [];
  /** Soil blocks by soilKey. */
  private readonly soil = new Map<number, Chamber>();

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
    else {
      const S = this.t.SoilChunk;
      this.soil.set(soilKey(Math.round(spec.min[0] / S), Math.floor(spec.min[1] / S + 1e-6), Math.round(spec.min[2] / S)), ch);
    }
    this.version++;
    return ch;
  }

  remove(id: string): void {
    const ch = this.chambers.get(id);
    if (!ch) return;
    this.chambers.delete(id);
    for (const [k, v] of this.soil) if (v === ch) this.soil.delete(k);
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
   *  Phase D: open to the sky like a cave. Its top is above the highest ground over it and its dirt starts SoilSkySink
   *  under the ground, so its dirt surface sits just under the terrain (hidden by it) and a tunnel dug up through it
   *  opens a real hole (game/surface/groundDamage.ts cuts the terrain over it). */
  soilSpec(ix: number, iy: number, iz: number): ChamberSpec | null {
    const S = this.t.SoilChunk;
    const c = this.t.CellSize;
    const x0 = ix * S;
    const y0 = iy * S;
    const z0 = iz * S;
    let top = -Infinity;
    if (this.ground) for (let x = 0; x <= S + c + 1e-6; x += S / 8) for (let z = 0; z <= S + c + 1e-6; z += S / 8) top = Math.max(top, this.ground(x0 + x, z0 + z));
    else top = Infinity;
    top += 2 * c;
    if (y0 > top - 2 * c) return null; // all above the ground
    const lo = Math.max(y0, Math.floor((this.floorY - c) / c) * c);
    const hi = Math.min(y0 + S + c, lo + Math.ceil((top - lo) / c) * c);
    if (hi - lo < 2 * c) return null;
    return { id: soilId(ix, iy, iz), min: [x0, lo, z0], size: [S + c, hi - lo, S + c], halls: [], seed: this.t.SoilSeed, soil: true, openToSky: true, skySink: this.t.SoilSkySink };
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

  /** Digs a ball in every chamber it reaches, then lets any dirt it cut loose fall (phase C). Returns points opened. */
  dig(center: THREE.Vector3, radius: number): number {
    let opened = 0;
    const touched: Chamber[] = [];
    for (const ch of this.chambers.values()) {
      const v = ch.version;
      opened += ch.dig(center, radius);
      if (ch.version !== v) touched.push(ch);
    }
    if (touched.length === 0) return opened;
    this.version++;
    for (const ch of touched) {
      if (ch.spec.soil) continue;
      const fell = ch.collapseNear(center, radius);
      if (fell.length === 0) continue;
      this.copyAir(ch, fell);
      this.report(fell);
    }
    if (touched.some((ch) => ch.spec.soil)) {
      const fell = this.collapseSoil(center, radius);
      if (fell.length) this.report(fell);
    }
    return opened;
  }

  private report(fell: THREE.Vector3[]): void {
    const mid = new THREE.Vector3();
    for (const p of fell) mid.add(p);
    this.collapses.push({ points: fell, center: mid.divideScalar(fell.length) });
  }

  /** Phase C in plain soil: like Chamber.collapseNear, but flooded on the world sample grid across soil blocks (they
   *  share one CellSize grid). A lump is held if its flood reaches a point no soil block holds (unmade soil is solid,
   *  the dirt above a block's top and the bedrock under it hold too) or grows past CollapseMaxPoints. A fallen point
   *  turns to air in every block that holds it (the overlaps). Returns the world positions that fell. */
  private collapseSoil(center: THREE.Vector3, radius: number): THREE.Vector3[] {
    const c = this.t.CellSize;
    const K = Math.round(this.t.SoilChunk / c); // grid points per block step
    const max = this.t.CollapseMaxPoints;
    /** The block holding grid point g (lowest block index whose range covers it), and the local index. */
    const look = (gx: number, gy: number, gz: number): { ch: Chamber; i: number } | null => {
      const bx = Math.floor(gx / K);
      const bz = Math.floor(gz / K);
      const by = Math.floor(gy / K);
      for (const dy of [0, -1]) {
        const ch = this.soil.get(soilKey(bx, by + dy, bz));
        if (!ch) continue;
        const lx = gx - bx * K;
        const lz = gz - bz * K;
        const ly = gy - Math.round(ch.origin.y / c);
        if (ly < 0 || ly >= ch.ny) continue;
        return { ch, i: ch.index(lx, ly, lz) };
      }
      return null;
    };
    const key = (gx: number, gy: number, gz: number) => ((gx + 20000) * 40000 + (gy + 20000)) * 40000 + (gz + 20000);
    const state = new Map<number, number>(); // 1 = in the lump being flooded, 2 = held
    const out: THREE.Vector3[] = [];
    const reach = radius + 2 * c;
    const g0 = (v: number) => Math.floor((v - reach) / c);
    const g1 = (v: number) => Math.ceil((v + reach) / c);
    const N: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let gz = g0(center.z); gz <= g1(center.z); gz++)
      for (let gy = g0(center.y); gy <= g1(center.y); gy++)
        for (let gx = g0(center.x); gx <= g1(center.x); gx++) {
          const s0 = look(gx, gy, gz);
          if (!s0 || s0.ch.d[s0.i] < 0 || state.has(key(gx, gy, gz))) continue;
          const lump: [number, number, number][] = [[gx, gy, gz]];
          state.set(key(gx, gy, gz), 1);
          let held = false;
          for (let k = 0; k < lump.length && !held; k++) {
            if (lump.length > max) {
              held = true;
              break;
            }
            const [x, y, z] = lump[k];
            for (const [dx, dy, dz] of N) {
              const nx = x + dx;
              const ny = y + dy;
              const nz = z + dz;
              const st = state.get(key(nx, ny, nz));
              if (st === 1) continue;
              if (st === 2) {
                held = true;
                break;
              }
              const n = look(nx, ny, nz);
              if (!n) {
                held = true; // unmade soil, the dirt over the top, or bedrock
                break;
              }
              if (n.ch.d[n.i] < 0) continue;
              state.set(key(nx, ny, nz), 1);
              lump.push([nx, ny, nz]);
            }
          }
          if (held) {
            for (const [x, y, z] of lump) state.set(key(x, y, z), 2);
            continue;
          }
          for (const [x, y, z] of lump) {
            this.setSoilAir(x, y, z, K, -c * 0.5);
            out.push(new THREE.Vector3(x * c, y * c, z * c));
          }
        }
    return out;
  }

  /** Turns grid point g to air in every soil block that holds it. */
  private setSoilAir(gx: number, gy: number, gz: number, K: number, v: number): void {
    const c = this.t.CellSize;
    const opts = (g: number) => {
      const b = Math.floor(g / K);
      return g - b * K <= 1 ? [b, b - 1] : [b];
    };
    for (const bx of opts(gx))
      for (const by of opts(gy))
        for (const bz of opts(gz)) {
          const ch = this.soil.get(soilKey(bx, by, bz));
          if (!ch) continue;
          const lx = gx - bx * K;
          const lz = gz - bz * K;
          const ly = gy - Math.round(ch.origin.y / c);
          if (lx < 0 || lz < 0 || ly < 0 || lx >= ch.nx || ly >= ch.ny || lz >= ch.nz) continue;
          const i = ch.index(lx, ly, lz);
          if (ch.d[i] >= 0) ch.setSample(i, v);
        }
  }

  /** Lumps that fell since the last call (for the view). */
  takeCollapses(): Collapse[] {
    return this.collapses.splice(0);
  }

  /** After a collapse in `from`: other chambers over the fallen points take its air (soil copies of a nest, etc.). */
  private copyAir(from: Chamber, fell: THREE.Vector3[]): void {
    const c = this.t.CellSize;
    const lo = fell[0].clone();
    const hi = fell[0].clone();
    for (const p of fell) {
      lo.min(p);
      hi.max(p);
    }
    const q = new THREE.Vector3();
    for (const o of this.chambers.values()) {
      if (o === from) continue;
      const a = o.origin;
      const x0 = Math.max(0, Math.floor((lo.x - a.x) / c));
      const y0 = Math.max(0, Math.floor((lo.y - a.y) / c));
      const z0 = Math.max(0, Math.floor((lo.z - a.z) / c));
      const x1 = Math.min(o.nx - 1, Math.ceil((hi.x - a.x) / c));
      const y1 = Math.min(o.ny - 1, Math.ceil((hi.y - a.y) / c));
      const z1 = Math.min(o.nz - 1, Math.ceil((hi.z - a.z) / c));
      if (x0 > x1 || y0 > y1 || z0 > z1) continue;
      for (let z = z0; z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            q.set(a.x + x * c, a.y + y * c, a.z + z * c);
            if (!from.contains(q)) continue;
            const v = from.sample(q);
            const i = o.index(x, y, z);
            if (v < 0 && o.d[i] >= 0) o.setSample(i, v);
          }
    }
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
      if (!inSpecial && !(this.ground && tip.y < this.ground(tip.x, tip.z) - this.t.SoilSkySink)) continue;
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
