// A creature's body motion for abilities and hits (kick lunge, dash stretch, flutter, coming out of the
// ground, flinch): a short pose on top of its normal movement. Pure maths; creature.ts applies it to the
// body mesh. A new motion replaces the one playing. World time, so it slows with the world.
import type { MotionDef } from '../../data/fxTypes';

export interface Pose {
  /** World-space unit direction the motion faces (x, z). */
  dirX: number;
  dirZ: number;
  forward: number; // m along the direction
  up: number; // m
  pitch: number; // radians, nose down along the direction
  roll: number; // radians around the direction
  yaw: number; // radians around the vertical
  stretch: number; // scale along the body (others shrink to keep volume)
  scale: number; // uniform scale (Pop)
}

const DEG = Math.PI / 180;
const BACK_OVERSHOOT = 1.70158; // standard ease-out-back constant

function easeOutBack(k: number): number {
  const c3 = BACK_OVERSHOOT + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + BACK_OVERSHOOT * Math.pow(k - 1, 2);
}

export class CreatureMotion {
  private def: MotionDef | null = null;
  private age = 0;
  private dirX = 1;
  private dirZ = 0;

  play(def: MotionDef, dirX: number, dirZ: number): void {
    const len = Math.hypot(dirX, dirZ);
    this.def = def;
    this.age = 0;
    this.dirX = len > 1e-6 ? dirX / len : 1;
    this.dirZ = len > 1e-6 ? dirZ / len : 0;
  }

  get playing(): boolean {
    return this.def !== null;
  }

  /** Advances by dt and returns the pose now, or null when no motion plays. */
  update(dt: number): Pose | null {
    const d = this.def;
    if (!d) return null;
    this.age += dt;
    const k = Math.min(this.age / d.Seconds, 1);
    if (k >= 1) {
      this.def = null;
      return null;
    }
    const out = Math.sin(Math.PI * k); // out and back
    return {
      dirX: this.dirX,
      dirZ: this.dirZ,
      forward: d.Lunge * out,
      up: d.Lift * out,
      pitch: d.Pitch * DEG * out,
      roll: d.Roll * DEG * Math.sin(2 * Math.PI * d.WobbleHz * this.age) * (1 - k),
      yaw: d.Spin * 2 * Math.PI * (1 - Math.pow(1 - k, 2)),
      stretch: 1 + d.Stretch * out,
      scale: d.Pop > 0 ? 1 - d.Pop + d.Pop * easeOutBack(k) : 1,
    };
  }
}
