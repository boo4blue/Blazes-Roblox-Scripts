// Timing of the tree's transformation cinematic (Advanced Tree Evolution part 4), in real seconds.
// request() queues it; it starts on the first tick where the game allows it (no panel open, not
// controlling a limb or a creature), so a pick made in the Evolution tab plays once the tab closes.
// The tree grows over GrowSeconds while the camera orbits for OrbitSeconds; skip() ends both at once.
// Pure: the view (world/treeFormView.ts) reads grow / orbit and moves the meshes and the camera.
import type { TransitionTuning } from '../data/formTypes';

export type FormPhase = 'idle' | 'waiting' | 'playing';

const easeInOut = (t: number) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

export class FormTransition {
  private _phase: FormPhase = 'idle';
  private elapsed = 0;
  private started = false;

  constructor(private t: TransitionTuning) {}

  get phase(): FormPhase {
    return this._phase;
  }

  /** Queue a cinematic (a later request while one waits or plays restarts it). */
  request(): void {
    this._phase = 'waiting';
    this.elapsed = 0;
  }

  /** Real seconds. Returns true on the tick it starts (the view builds the new form then). */
  tick(realDt: number, canStart: boolean): boolean {
    this.started = false;
    if (this._phase === 'waiting') {
      if (!canStart) return false;
      this._phase = 'playing';
      this.elapsed = 0;
      this.started = true;
      return true;
    }
    if (this._phase === 'playing') {
      this.elapsed += Math.max(0, realDt);
      if (this.elapsed >= this.duration) this._phase = 'idle';
    }
    return false;
  }

  get justStarted(): boolean {
    return this.started;
  }

  /** Real seconds the whole cinematic lasts. */
  get duration(): number {
    return Math.max(this.t.GrowSeconds, this.t.OrbitSeconds);
  }

  /** 0..1 eased growth into the new form (1 when not playing). */
  get grow(): number {
    if (this._phase !== 'playing') return 1;
    return easeInOut(this.elapsed / this.t.GrowSeconds);
  }

  /** 0..1 eased orbit progress, or -1 when the camera is not in the cinematic. */
  get orbit(): number {
    if (this._phase !== 'playing' || this.elapsed >= this.t.OrbitSeconds) return -1;
    return easeInOut(this.elapsed / this.t.OrbitSeconds);
  }

  /** Real seconds left (0 when idle). */
  get remaining(): number {
    return this._phase === 'playing' ? Math.max(0, this.duration - this.elapsed) : 0;
  }

  /** Ends the cinematic now (the tree snaps to its new form). A waiting one is dropped too. */
  skip(): void {
    this._phase = 'idle';
    this.elapsed = 0;
  }
}
