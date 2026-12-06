// Spirit dash (user, 2026-12-06: "a dash for walking/running spirit and flying to get around faster"):
// a short burst in her own body, on foot or in flight. For Dash.Seconds she moves Dash.SpeedMultiplier times
// her speed along the joystick (or straight ahead when the stick is centred), then it needs
// Dash.CooldownSeconds before the next. No cost: she costs no Mana (spiritServant.ts). World time.
import type { SpiritDashTuning } from '../data/spiritTypes';

export class SpiritDash {
  private until = -Infinity;
  private readyAt = -Infinity;
  private dirX = 0;
  private dirZ = 0;

  constructor(private t: SpiritDashTuning) {}

  /** Seconds until the next dash ('0' = ready). */
  cooldownLeft(now: number): number {
    return Math.max(0, this.readyAt - now);
  }

  active(now: number): boolean {
    return now < this.until;
  }

  /** Starts a dash along (x, z) (normalised here; a zero vector uses `heading`). '' or why not.
   *  cooldownScale: × CooldownSeconds (her Dash cooldown upgrade). */
  start(now: number, x: number, z: number, heading: number, cooldownScale = 1): string {
    const left = this.cooldownLeft(now);
    if (left > 0) return `Dash ready in ${left.toFixed(1)} s`;
    const len = Math.hypot(x, z);
    this.dirX = len > 1e-3 ? x / len : Math.cos(heading);
    this.dirZ = len > 1e-3 ? z / len : Math.sin(heading);
    this.until = now + this.t.Seconds;
    this.readyAt = now + this.t.Seconds + this.t.CooldownSeconds * cooldownScale;
    return '';
  }

  /** Speed multiplier now (1 when not dashing). */
  scale(now: number): number {
    return this.active(now) ? this.t.SpeedMultiplier : 1;
  }

  /** The dash's direction now: the stick when pushed (it steers), else the direction it started in. */
  direction(x: number, z: number): { x: number; z: number } {
    const len = Math.hypot(x, z);
    if (len > 1e-3) {
      this.dirX = x / len;
      this.dirZ = z / len;
    }
    return { x: this.dirX, z: this.dirZ };
  }

  /** Ends any dash at once (she was released, faded, took a body). The cooldown stays. */
  stop(): void {
    this.until = -Infinity;
  }
}
