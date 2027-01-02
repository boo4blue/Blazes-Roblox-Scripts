// In-game day / night clock. Runs on world time (so it slows while something is selected) and only
// while the game is open. Day 1 starts at dawn; every later dawn is reported so the tree can be
// paid its daily Evolution points.
import type { DayNightTuning } from '../data/types';

export interface DaylightState {
  isDay: boolean;
  /** 0..1 progress through the current day or night (drives the sun / moon arc). */
  arc: number;
  /** 0 at dawn / dusk, ramps to 1 over TwilightSeconds inside the phase. */
  strength: number;
  /** 0 = full night colours, 0.5 = at dawn / dusk, 1 = full day colours. */
  colorMix: number;
}

export class DayNightClock {
  /** World seconds since dawn of day 1. */
  private elapsed: number;

  constructor(private t: DayNightTuning) {
    this.elapsed = Math.max(0, t.StartSeconds);
  }

  private get cycle(): number {
    return this.t.DaySeconds + this.t.NightSeconds;
  }

  get seconds(): number {
    return this.elapsed;
  }

  get dayNumber(): number {
    return Math.floor(this.elapsed / this.cycle) + 1;
  }

  private get intoCycle(): number {
    return this.elapsed - Math.floor(this.elapsed / this.cycle) * this.cycle;
  }

  get isDay(): boolean {
    return this.intoCycle < this.t.DaySeconds;
  }

  /** Seconds until the current day or night ends. */
  get phaseRemaining(): number {
    const c = this.intoCycle;
    return this.isDay ? this.t.DaySeconds - c : this.cycle - c;
  }

  /** Advances by world seconds; returns how many dawns were crossed. */
  advance(worldDt: number): number {
    if (!(worldDt > 0)) return 0;
    const before = Math.floor(this.elapsed / this.cycle);
    this.elapsed += worldDt;
    return Math.floor(this.elapsed / this.cycle) - before;
  }

  restore(seconds: number): void {
    if (Number.isFinite(seconds) && seconds >= 0) this.elapsed = seconds;
  }

  daylight(): DaylightState {
    const isDay = this.isDay;
    const length = isDay ? this.t.DaySeconds : this.t.NightSeconds;
    const into = isDay ? this.intoCycle : this.intoCycle - this.t.DaySeconds;
    const arc = Math.min(Math.max(into / length, 0), 1);
    const edge = Math.min(into, length - into);
    const ramp = Math.min(Math.max(edge / Math.max(this.t.TwilightSeconds, 1e-3), 0), 1);
    const strength = ramp * ramp * (3 - 2 * ramp); // smoothstep
    return { isDay, arc, strength, colorMix: isDay ? 0.5 + 0.5 * strength : 0.5 - 0.5 * strength };
  }
}

/** "Day 3 · Night 4:12 left" */
export function formatClock(clock: DayNightClock): string {
  const left = Math.max(0, Math.ceil(clock.phaseRemaining));
  const m = Math.floor(left / 60);
  const s = left % 60;
  return `Day ${clock.dayNumber} · ${clock.isDay ? 'Day' : 'Night'} ${m}:${s.toString().padStart(2, '0')} left`;
}
