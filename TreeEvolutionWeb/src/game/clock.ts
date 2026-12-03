// Real time vs world time. The camera, UI, wisps and highlight pulses use real time; creatures,
// regeneration, respawns and protection use world time, which the time-scale stack slows down.
import { TimeScaleStack } from '../core/timeScaleStack';

const MAX_FRAME_SECONDS = 0.1; // a long hitch (tab switch, GC) never fast-forwards the world

export class GameClock {
  readonly timeScale = new TimeScaleStack();
  realTime = 0;
  worldTime = 0;
  realDt = 0;
  worldDt = 0;

  constructor(private restoreEaseSeconds: number) {}

  advance(rawRealDt: number): void {
    this.realDt = Math.min(Math.max(rawRealDt, 0), MAX_FRAME_SECONDS);
    this.timeScale.tick(this.realDt, this.restoreEaseSeconds);
    this.worldDt = this.realDt * this.timeScale.getCurrent();
    this.realTime += this.realDt;
    this.worldTime += this.worldDt;
  }
}
