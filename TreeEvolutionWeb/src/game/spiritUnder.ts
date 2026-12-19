// Spirit Servant underground (connected underground phase 2, user 2026-12-07: "go in the tunnels and stuff if
// its big enough or your small enough"). While the player steers her own body on foot, every move goes through
// the walk space (game/underground/walkSpace.ts): over a hole, trench or cave mouth she fits, she drops into
// the dug space under it, then walks the tunnels, nests and caves she fits; a wall or a too-tight spot stops
// her. Shrink makes her ShrinkScale of her size (and slower), so she fits the roots' thin tunnels; growing back
// needs room. Climb out lifts her from under an opening onto its rim.
//  - The brain never takes her underground: when the player lets go (or she flies, possesses, fades), she is
//    back on the surface (reset()); her depth and shrink are not saved (a reload puts her on the ground).
// Numbers: spiritTuning.json Under.
import * as THREE from 'three';
import type { SpiritUnderTuning } from '../data/spiritTypes';
import type { WalkStep } from './underground/walkSpace';

/** The parts of the walk space she uses (WalkSpace in the game; a stub in tests). */
export interface SpiritWalk {
  ground(x: number, z: number): number;
  step(feet: THREE.Vector3, x: number, z: number, radius: number, height: number): WalkStep;
  fits(x: number, feetY: number, z: number, radius: number, height: number): boolean;
  climbOut(feet: THREE.Vector3, radius: number, height: number): WalkStep | null;
}

export class SpiritUnder {
  /** Feet height while she walks the walk space (NaN = on the surface, not tracked). */
  y = NaN;
  /** Down in the dug spaces. */
  under = false;
  /** Shrunk to ShrinkScale. */
  shrunk = false;
  /** The walk space (set by the app once the underground exists; null = surface only). */
  walk: SpiritWalk | null = null;
  private readonly feet = new THREE.Vector3();

  constructor(readonly t: SpiritUnderTuning) {}

  /** × her size now (1, or ShrinkScale shrunk). */
  get scale(): number {
    return this.shrunk ? this.t.ShrinkScale : 1;
  }

  /** × her speed now. */
  get speedScale(): number {
    return this.shrunk ? this.t.ShrinkSpeedScale : 1;
  }

  /** Her body (m) at form size `bodyScale`, shrunk or not. */
  radius(bodyScale: number, shrunk = this.shrunk): number {
    return this.t.Radius * bodyScale * (shrunk ? this.t.ShrinkScale : 1);
  }

  height(bodyScale: number, shrunk = this.shrunk): number {
    return this.t.Height * bodyScale * (shrunk ? this.t.ShrinkScale : 1);
  }

  /** m below the ground at (x, z) (0 on the surface). */
  depth(x: number, z: number): number {
    if (!this.under || !this.walk) return 0;
    return Math.max(0, this.walk.ground(x, z) - this.y);
  }

  /** Back on the surface (brain, flight, a body, re-forming). */
  reset(): void {
    this.y = NaN;
    this.under = false;
  }

  /** She walks from (x0, z0) toward (x, z): where she ends up. */
  move(x0: number, z0: number, x: number, z: number, bodyScale: number): { x: number; z: number } {
    const w = this.walk;
    if (!w) return { x, z };
    if (!Number.isFinite(this.y)) this.y = w.ground(x0, z0);
    const s = w.step(this.feet.set(x0, this.y, z0), x, z, this.radius(bodyScale), this.height(bodyScale));
    if (s.blocked) return { x: x0, z: z0 };
    this.y = s.y;
    this.under = s.under;
    return { x: s.x, z: s.z };
  }

  /** Shrink / grow back ('' when done, else why not). */
  toggleShrink(x: number, z: number, bodyScale: number): string {
    if (!this.shrunk) {
      this.shrunk = true;
      return '';
    }
    if (this.under && this.walk && !this.walk.fits(x, this.y, z, this.radius(bodyScale, false), this.height(bodyScale, false))) return 'No room to grow back here';
    this.shrunk = false;
    return '';
  }

  /** Where Climb out would put her, or null when she can't climb out here. */
  climbSpot(x: number, z: number, bodyScale: number): WalkStep | null {
    if (!this.under || !this.walk) return null;
    return this.walk.climbOut(this.feet.set(x, this.y, z), this.radius(bodyScale), this.height(bodyScale));
  }
}
