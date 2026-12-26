// Spirit Servant tap-to-act: after the player picks an action on the tap card, she goes to the target by
// herself (in her own body or the body she holds) and does it there. One trip at a time; a new one
// replaces it. The trip ends when she arrives and acts, or fails with a message: the target is gone, she
// makes no progress, it takes too long, or a cooldown does not clear in time. The joystick cancels it
// (SpiritLink.steer). A job may hold after acting (drinking) and may chain a follow-up (carry back).
// Pure logic, world time; all numbers: spiritTuning.json Tap.
import type { SpiritTapTuning } from '../data/spiritTypes';

export interface AutoJob {
  /** What she does: "Attack", "Harvest", "Bring it to the tree". */
  verb: string;
  /** What she goes to: "the Hare Lv 3". */
  label: string;
  /** Where the target is (r = its edge radius, e.g. a pond), null when it is gone. */
  where(): { x: number; z: number; r: number } | null;
  /** m from the target's edge at which she can act. */
  reach: number;
  /** Seconds before she can act (a cooldown); 0 = now. */
  wait?(): number;
  /** Acts; the returned text is shown as a toast ('' for none). */
  run(): string;
  /** After run(): keeps going while it returns true (drinking). */
  hold?(dt: number): boolean;
  /** After run() / hold: the next trip (carry the load back), or null. */
  then?(): AutoJob | null;
}

export type AutoPhase = 'go' | 'wait' | 'hold';

const ZERO = { x: 0, z: 0 };

export class SpiritAutoMove {
  private job: AutoJob | null = null;
  private phase: AutoPhase = 'go';
  private best = Infinity;
  private stuck = 0;
  private elapsed = 0;
  private waited = 0;
  private lastD = Infinity;
  /** Messages for a toast (fails, cancels, what run() returned). */
  onMessage: (text: string) => void = () => {};

  constructor(private t: SpiritTapTuning) {}

  get active(): boolean {
    return this.job !== null;
  }

  get current(): AutoJob | null {
    return this.job;
  }

  get state(): AutoPhase {
    return this.phase;
  }

  /** m from her to the target's edge at the last tick (Infinity before the first). */
  get distance(): number {
    return this.lastD;
  }

  /** The distance at which she stops and acts for this reach. */
  arriveAt(reach: number): number {
    return Math.max(0, reach - Math.min(this.t.ArriveMargin, reach * 0.2));
  }

  start(job: AutoJob): void {
    this.job = job;
    this.phase = 'go';
    this.best = Infinity;
    this.stuck = 0;
    this.elapsed = 0;
    this.waited = 0;
    this.lastD = Infinity;
  }

  /** Stops the trip; `why` (if any) goes to a toast. */
  cancel(why = ''): void {
    if (!this.job) return;
    this.job = null;
    this.lastD = Infinity;
    if (why) this.onMessage(why);
  }

  private fail(why: string): typeof ZERO {
    this.cancel(why);
    return ZERO;
  }

  private next(j: AutoJob): typeof ZERO {
    const n = j.then?.() ?? null;
    if (this.job !== j) return ZERO; // run() started another trip itself
    if (n) this.start(n);
    else this.job = null;
    return ZERO;
  }

  /**
   * World time. `me` = where she is (or the body she holds). Returns the direction she should move
   * (length 0..1, world x / z); zero while waiting, acting or with no trip.
   */
  tick(dt: number, me: { x: number; z: number } | null): { x: number; z: number } {
    const j = this.job;
    if (!j) return ZERO;
    if (!me) return this.fail('She has no body right now');
    if (this.phase === 'hold') {
      if (!j.hold || !j.hold(dt)) return this.next(j);
      return ZERO;
    }
    const p = j.where();
    if (!p) return this.fail(`${j.verb}: ${j.label} is gone`);
    const dx = p.x - me.x;
    const dz = p.z - me.z;
    const centre = Math.hypot(dx, dz);
    const d = Math.max(0, centre - p.r);
    this.lastD = d;
    if (d <= this.arriveAt(j.reach)) {
      const w = j.wait?.() ?? 0;
      if (w > 0) {
        this.phase = 'wait';
        this.waited += dt;
        if (this.waited > this.t.WaitMaxSeconds) return this.fail(`${j.verb}: still not ready after ${this.t.WaitMaxSeconds} s`);
        return ZERO;
      }
      const msg = j.run();
      if (msg) this.onMessage(msg);
      if (this.job !== j) return ZERO;
      if (j.hold) {
        this.phase = 'hold';
        return ZERO;
      }
      return this.next(j);
    }
    this.phase = 'go';
    this.elapsed += dt;
    if (this.elapsed > this.t.MaxSeconds) return this.fail(`${j.verb}: gave up, ${j.label} is too far`);
    if (d < this.best - this.t.StuckProgress) {
      this.best = d;
      this.stuck = 0;
    } else {
      this.stuck += dt;
      if (this.stuck > this.t.StuckSeconds) return this.fail(`${j.verb}: she cannot get closer to ${j.label}`);
    }
    return centre > 1e-6 ? { x: dx / centre, z: dz / centre } : ZERO;
  }

  /** HUD text: "Attack → the Hare Lv 3 · 12.4 m", '' with no trip. */
  text(): string {
    const j = this.job;
    if (!j) return '';
    if (this.phase === 'hold') return `${j.verb} · ${j.label}`;
    if (this.phase === 'wait') return `${j.verb} → ${j.label} · waiting ${(j.wait?.() ?? 0).toFixed(1)} s`;
    return `${j.verb} → ${j.label}${Number.isFinite(this.lastD) ? ` · ${this.lastD.toFixed(1)} m` : ''}`;
  }
}
