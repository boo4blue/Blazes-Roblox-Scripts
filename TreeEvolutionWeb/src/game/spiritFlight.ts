// Spirit Servant fly mode: ground → takeoff (a short crouch, then she climbs) → air → landing (she sinks,
// touches down and settles) → ground. Height is metres above her normal float height. Flying only
// changes how fast she moves (Fly.SpeedMultiplier) and how high she is; combat and possession rules stay
// the same. The player toggles it (Fly / Land, Rise / Descend); on her own the brain decides (autoWant).
// World time. Pure logic: the poses are world/spiritAnimator.ts.
import type { SpiritFlyTuning, SpiritMode } from '../data/spiritTypes';

export type FlightPhase = 'ground' | 'takeoff' | 'air' | 'landing';

export interface FlightSave {
  air: boolean;
  height: number;
  cruise: number;
}

const EPS = 1e-4;

export class SpiritFlight {
  phase: FlightPhase = 'ground';
  /** m above her float height. */
  height = 0;
  /** m she flies at (Rise / Descend change it). */
  cruise: number;
  /** takeoff: crouch time left; landing: settle time left once down (-1 = still sinking). */
  private timer = 0;

  constructor(private t: SpiritFlyTuning) {
    this.cruise = t.CruiseHeight;
  }

  /** She is flying or on her way up. */
  get airborne(): boolean {
    return this.phase === 'takeoff' || this.phase === 'air';
  }

  set(air: boolean): void {
    if (air && (this.phase === 'ground' || this.phase === 'landing')) {
      this.phase = 'takeoff';
      this.timer = this.height < EPS ? this.t.TakeoffSeconds : 0; // no crouch when already in the air
    } else if (!air && this.airborne) {
      this.phase = 'landing';
      this.timer = -1;
    }
  }

  /** Rise (+1) / Descend (-1) by HeightStep, within MinHeight..MaxHeight. */
  adjust(steps: number): void {
    this.cruise = Math.min(this.t.MaxHeight, Math.max(this.t.MinHeight, this.cruise + steps * this.t.HeightStep));
  }

  reset(): void {
    this.phase = 'ground';
    this.height = 0;
    this.timer = 0;
  }

  tick(dt: number): void {
    if (!(dt > 0)) return;
    const climb = this.t.ClimbSpeed * dt;
    if (this.phase === 'takeoff') {
      if (this.timer > 0) {
        this.timer = Math.max(0, this.timer - dt);
        return;
      }
      this.height = Math.min(this.cruise, this.height + climb);
      if (this.height >= this.cruise - EPS) this.phase = 'air';
    } else if (this.phase === 'air') {
      const d = this.cruise - this.height;
      this.height += Math.sign(d) * Math.min(Math.abs(d), climb);
    } else if (this.phase === 'landing') {
      if (this.timer < 0) {
        this.height = Math.max(0, this.height - climb);
        if (this.height <= EPS) {
          this.height = 0;
          this.timer = this.t.LandSeconds;
        }
      } else {
        this.timer -= dt;
        if (this.timer <= 0) this.reset();
      }
    }
  }

  /** 0..1 crouch: the takeoff squat and the touchdown settle. */
  crouch(): number {
    if (this.phase === 'takeoff' && this.timer > 0 && this.t.TakeoffSeconds > 0) return Math.sin((Math.PI / 2) * (1 - this.timer / this.t.TakeoffSeconds));
    if (this.phase === 'landing' && this.timer >= 0 && this.t.LandSeconds > 0) return Math.sin(Math.PI * (1 - this.timer / this.t.LandSeconds));
    return 0;
  }

  /** 0 on the ground .. 1 at MinHeight and above: how much of the flying speed and pose applies. */
  lift(): number {
    return Math.min(1, this.height / this.t.MinHeight);
  }

  speedScale(): number {
    return 1 + (this.t.SpeedMultiplier - 1) * this.lift();
  }

  /** On her own: fly to far goals and whenever she moves in AutoFlyModes. */
  static autoWant(t: SpiritFlyTuning, mode: SpiritMode, goalDistance: number | null): boolean {
    if (goalDistance === null) return false;
    return goalDistance > t.AutoFlyDistance || t.AutoFlyModes.includes(mode);
  }

  toSave(): FlightSave {
    return { air: this.airborne, height: this.height, cruise: this.cruise };
  }

  restore(s: FlightSave | undefined): void {
    this.reset();
    this.cruise = this.t.CruiseHeight;
    if (!s) return;
    if (Number.isFinite(s.cruise)) this.cruise = Math.min(this.t.MaxHeight, Math.max(this.t.MinHeight, s.cruise));
    if (s.air && Number.isFinite(s.height)) {
      this.height = Math.min(this.t.MaxHeight, Math.max(0, s.height));
      this.phase = this.height >= this.cruise - EPS ? 'air' : 'takeoff';
      this.timer = 0;
    }
  }
}
