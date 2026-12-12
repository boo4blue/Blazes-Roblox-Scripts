// Where bodies can stand and move: over the ground and down in the dug spaces under it (connected underground phase 1,
// user 2026-12-07: "anything underground and above is connected so you can ... go in the tunnels and stuff if its big
// enough or your small enough"). The terrain is a solid lid Lid m thick except at openings (holes and trenches torn by
// shallow roots, cave mouths); under it, open space is the dug air of the dirt volume (soil, nests, caves) and the
// roots' tunnels. A body is a vertical capsule (radius, height) standing on its feet:
//  - on the surface away from openings it stands on the ground, as before;
//  - over an opening, or once underground, it stands on the first solid floor under it, if it fits there;
//  - a step up of more than StepUp m is a wall; a space it does not fit is blocked (over a too-small hole it simply
//    walks across on the ground).
// Pure: the world comes in through WalkWorld. The spirit and creatures use it (phases 2 and 3).
// Numbers: growthTuning.json WalkSpace.
import * as THREE from 'three';
import type { WalkSpaceTuning } from '../../data/growthTypes';

export interface WalkWorld {
  ground(x: number, z: number): number;
  /** Open dug space under the ground (dirt air or a root's tunnel). */
  dugAir(p: THREE.Vector3): boolean;
  /** The terrain is open at (x, z) (a hole, a trench, a cave mouth). */
  opening(x: number, z: number): boolean;
}

export interface Footing {
  /** Feet height. */
  y: number;
  /** Below the surface (in the dug spaces). */
  under: boolean;
  /** No room at all here (inside dirt). */
  solid: boolean;
}

export interface WalkStep {
  x: number;
  y: number;
  z: number;
  under: boolean;
  /** The move is refused (a wall, or no room for the body): stay where you are. */
  blocked: boolean;
}

export class WalkSpace {
  private readonly p = new THREE.Vector3();

  constructor(
    readonly t: WalkSpaceTuning,
    private readonly w: WalkWorld,
  ) {}

  ground(x: number, z: number): number {
    return this.w.ground(x, z);
  }

  /** The terrain is open at (x, z). */
  opening(x: number, z: number): boolean {
    return this.w.opening(x, z);
  }

  /** Is the point open (sky above the ground, or dug space below it; the lid is solid except at openings)? */
  air(x: number, y: number, z: number): boolean {
    const g = this.w.ground(x, z);
    if (y >= g) return true;
    if (y >= g - this.t.Lid && !this.w.opening(x, z)) return false;
    return this.w.dugAir(this.p.set(x, y, z));
  }

  /** Feet at y under the surface? */
  isUnder(x: number, y: number, z: number): boolean {
    return y < this.w.ground(x, z) - this.t.SurfaceSlack;
  }

  /** Is there room for a body (radius, height) standing with its feet at feetY? */
  fits(x: number, feetY: number, z: number, radius: number, height: number): boolean {
    const t = this.t;
    const lo = feetY + Math.min(radius, height / 2, t.StepUp);
    const hi = feetY + Math.max(height - radius, lo - feetY);
    const step = Math.max(radius, 0.05);
    for (let y = lo; y < hi + 1e-6; y += step) if (!this.air(x, y, z)) return false;
    if (!this.air(x, hi, z)) return false;
    const mid = feetY + height / 2;
    const r = radius * 0.9;
    for (let i = 0; i < t.SideSamples; i++) {
      const a = (i / t.SideSamples) * Math.PI * 2;
      if (!this.air(x + Math.cos(a) * r, mid, z + Math.sin(a) * r)) return false;
    }
    return true;
  }

  /** Where feet coming from fromY land at (x, z). */
  floor(x: number, z: number, fromY: number): Footing {
    const t = this.t;
    const g = this.w.ground(x, z);
    const under = fromY < g - t.SurfaceSlack;
    const open = this.w.opening(x, z);
    if (!under && !open) return { y: g, under: false, solid: false };
    // Underground, never search from inside or above the lid (that would pop out through it).
    let y = under ? Math.min(fromY + t.StepUp, open ? g : g - t.Lid - t.ScanStep) : g;
    if (!this.air(x, y, z)) return { y, under, solid: true };
    const bottom = y - t.MaxDrop;
    while (y > bottom && this.air(x, y - t.ScanStep, z)) y -= t.ScanStep;
    if (y >= g - t.SurfaceSlack) return { y: Math.max(y, g), under: false, solid: false };
    return { y, under: true, solid: false };
  }

  /** Climbing out (a climb button, or an animal leaving): from under an opening within ClimbOut m and reach of
   *  its rim, onto the ground at the nearest spot of the opening's edge the body fits; null if there is none. */
  climbOut(feet: THREE.Vector3, radius: number, height: number): WalkStep | null {
    const t = this.t;
    if (!this.isUnder(feet.x, feet.y, feet.z)) return null;
    if (this.w.ground(feet.x, feet.z) - feet.y > t.ClimbOut) return null;
    // Straight up has to be open: an opening over the body.
    for (const [dx, dz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
      const x = feet.x + dx;
      const z = feet.z + dz;
      if (!this.w.opening(x, z)) continue;
      const g = this.w.ground(x, z);
      let open = true;
      for (let y = feet.y + height; y < g; y += t.ScanStep * 2) if (!this.air(x, y, z)) open = false;
      if (open && this.fits(x, g, z, radius, height)) return { x, y: g, z, under: false, blocked: false };
    }
    return null;
  }

  /** A body with its feet at `feet` moves to (x, z). */
  step(feet: THREE.Vector3, x: number, z: number, radius: number, height: number): WalkStep {
    const f = this.floor(x, z, feet.y);
    const stay: WalkStep = { x: feet.x, y: feet.y, z: feet.z, under: this.isUnder(feet.x, feet.y, feet.z), blocked: true };
    if (f.solid) return stay;
    if ((f.under || stay.under) && f.y - feet.y > this.t.StepUp) return stay;
    if (f.under && !this.fits(x, f.y, z, radius, height)) {
      // From the surface: too small to go down here, walk over it. Underground: a wall.
      if (!stay.under) return { x, y: this.w.ground(x, z), z, under: false, blocked: false };
      return stay;
    }
    return { x, y: f.y, z, under: f.under, blocked: false };
  }
}
