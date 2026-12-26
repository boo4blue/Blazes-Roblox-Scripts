// Damage to the ground's surface (digging overhaul phase D, user 2026-12-07: "the ground above gets holes and tunnels
// and dirt dug if your root goes along the ground or if a branch or skill messes up or scratches the ground the dirt
// and grass and everything can be destroyed"). A grid over the root area, Cell m per cell, two layers:
//  - scar: the grass and ground cover are torn away there and the ground shows bare dirt;
//  - hole: the terrain itself is open there, so the soil tunnel under it (dirtVolume.ts) shows through.
// What makes them:
//  - any limb tip (root, branch, vine…) moving within ScarHeight of the ground scars a ScarRadius disc each ScarStep m;
//  - a root tip under the ground but shallower than HoleDepth (its soil tunnel breaks through the top of the soil)
//    opens a HoleRadius hole with a scar ring HoleRimRadius round it. Not within TrunkKeepOut of the trunk (the young
//    roots start there);
//  - a skill hit (Razor Leaves, species skills with damage) scars SkillScarRadius where it lands (strike()).
// Damage stays (saved: both layers, run-length coded). render/groundDamageMask.ts draws it. Numbers: growthTuning.json
// GroundDamage.
import * as THREE from 'three';
import type { GroundDamageTuning } from '../../data/growthTypes';
import type { Limb } from '../growth/limb';

export interface GroundDamageSave {
  /** Base64 of [value, run ≤ 255] pairs over scar | hole << 1 per cell. */
  data: string;
  n: number;
}

export class GroundDamage {
  /** Cells per side. */
  readonly n: number;
  /** World x / z of cell (0, 0)'s corner. */
  readonly x0: number;
  readonly z0: number;
  /** Side of the grid, m. */
  readonly size: number;
  /** 255 = torn up, per cell (x + n·z). */
  readonly scar: Uint8Array;
  /** 255 = open, per cell. */
  readonly hole: Uint8Array;
  /** Bumped on every change (the view uploads). */
  version = 0;
  /** Counts, for the HUD / tests. */
  scarCells = 0;
  holeCells = 0;
  private readonly last = new Map<number, THREE.Vector3>(); // limb id -> tip where it last marked

  constructor(
    readonly t: GroundDamageTuning,
    /** Trunk base. */
    private readonly origin: THREE.Vector3,
    halfExtent: number,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.n = Math.ceil((2 * halfExtent) / t.Cell);
    this.size = this.n * t.Cell;
    this.x0 = origin.x - this.size / 2;
    this.z0 = origin.z - this.size / 2;
    this.scar = new Uint8Array(this.n * this.n);
    this.hole = new Uint8Array(this.n * this.n);
  }

  /** Marks a disc. Returns how many cells changed. */
  private mark(layer: Uint8Array, x: number, z: number, r: number): number {
    const c = this.t.Cell;
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / c));
    const i1 = Math.min(this.n - 1, Math.floor((x + r - this.x0) / c));
    const k0 = Math.max(0, Math.floor((z - r - this.z0) / c));
    const k1 = Math.min(this.n - 1, Math.floor((z + r - this.z0) / c));
    let changed = 0;
    for (let k = k0; k <= k1; k++)
      for (let i = i0; i <= i1; i++) {
        const cx = this.x0 + (i + 0.5) * c;
        const cz = this.z0 + (k + 0.5) * c;
        if ((cx - x) ** 2 + (cz - z) ** 2 > r * r) continue;
        const j = i + this.n * k;
        if (layer[j]) continue;
        layer[j] = 255;
        changed++;
      }
    if (changed) {
      if (layer === this.scar) this.scarCells += changed;
      else this.holeCells += changed;
      this.version++;
    }
    return changed;
  }

  /** Tears up the ground in a disc (grass gone, bare dirt). */
  scarAt(x: number, z: number, r: number): number {
    return this.mark(this.scar, x, z, r);
  }

  /** Opens the terrain in a disc, with a torn rim. */
  holeAt(x: number, z: number, r: number): number {
    this.mark(this.scar, x, z, r + this.t.HoleRimRadius);
    return this.mark(this.hole, x, z, r);
  }

  /** A skill landing at (x, z). */
  strike(x: number, z: number): void {
    this.scarAt(x, z, this.t.SkillScarRadius);
  }

  isScarred(x: number, z: number): boolean {
    const j = this.cell(x, z);
    return j >= 0 && this.scar[j] > 0;
  }

  isHole(x: number, z: number): boolean {
    const j = this.cell(x, z);
    return j >= 0 && this.hole[j] > 0;
  }

  private cell(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.t.Cell);
    const k = Math.floor((z - this.z0) / this.t.Cell);
    return i < 0 || k < 0 || i >= this.n || k >= this.n ? -1 : i + this.n * k;
  }

  /** Limb tips near the ground scar it; shallow root tips break through it. */
  update(limbs: readonly Limb[]): void {
    const t = this.t;
    const alive = new Set<number>();
    for (const l of limbs) {
      if (l.withered) continue;
      alive.add(l.id);
      const tip = l.tip();
      const last = this.last.get(l.id);
      if (last && last.distanceTo(tip) < t.ScarStep) continue;
      if (last) last.copy(tip);
      else this.last.set(l.id, tip.clone());
      const h = tip.y - this.ground(tip.x, tip.z);
      const fromTrunk = Math.hypot(tip.x - this.origin.x, tip.z - this.origin.z);
      if (l.kind === 'root' && h < 0 && -h < t.HoleDepth && fromTrunk > t.TrunkKeepOut) this.holeAt(tip.x, tip.z, t.HoleRadius);
      else if (Math.abs(h) < t.ScarHeight) this.scarAt(tip.x, tip.z, t.ScarRadius);
    }
    for (const id of this.last.keys()) if (!alive.has(id)) this.last.delete(id);
  }

  // ---------------------------------------------------------------- save
  toSave(): GroundDamageSave | undefined {
    if (this.scarCells === 0 && this.holeCells === 0) return undefined;
    const pairs: number[] = [];
    let prev = -1;
    let run = 0;
    for (let j = 0; j < this.scar.length; j++) {
      const v = (this.scar[j] ? 1 : 0) | (this.hole[j] ? 2 : 0);
      if (v === prev && run < 255) run++;
      else {
        if (run) pairs.push(prev, run);
        prev = v;
        run = 1;
      }
    }
    if (run) pairs.push(prev, run);
    let s = '';
    for (let i = 0; i < pairs.length; i += 4096) s += String.fromCharCode(...pairs.slice(i, i + 4096));
    return { data: btoa(s), n: this.n };
  }

  /** Ignored if the grid size changed. */
  restore(s: GroundDamageSave | undefined): void {
    if (!s || s.n !== this.n || typeof s.data !== 'string') return;
    const raw = atob(s.data);
    let j = 0;
    const total = this.n * this.n;
    const scar = new Uint8Array(total);
    const hole = new Uint8Array(total);
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const v = raw.charCodeAt(i);
      const run = raw.charCodeAt(i + 1);
      if (j + run > total) return;
      if (v & 1) scar.fill(255, j, j + run);
      if (v & 2) hole.fill(255, j, j + run);
      j += run;
    }
    if (j !== total) return;
    this.scar.set(scar);
    this.hole.set(hole);
    this.scarCells = scar.reduce((a, v) => a + (v ? 1 : 0), 0);
    this.holeCells = hole.reduce((a, v) => a + (v ? 1 : 0), 0);
    this.version++;
  }
}
