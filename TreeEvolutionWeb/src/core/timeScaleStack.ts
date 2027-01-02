// Port of Core/TimeScaleStack.cpp. Any system pushes a slow-motion request; the slowest active
// request wins. The value eases toward the target on REAL time, so the blend speed never depends
// on the current slow-motion amount.

interface Request {
  id: number;
  target: number;
  ease: number;
}

export const MIN_TIME_SCALE = 0.02; // never fully stop the world
const SNAP_EPSILON = 0.002;

export class TimeScaleStack {
  private requests: Request[] = [];
  private nextId = 1;
  private current = 1;

  push(targetScale: number, easeSeconds: number): number {
    const id = this.nextId++;
    this.requests.push({ id, target: Math.min(Math.max(targetScale, MIN_TIME_SCALE), 1), ease: Math.max(easeSeconds, 0) });
    return id;
  }

  release(id: number): boolean {
    const i = this.requests.findIndex((r) => r.id === id);
    if (i < 0) return false;
    this.requests.splice(i, 1);
    return true;
  }

  releaseAll(): void {
    this.requests = [];
  }

  getTarget(): number {
    return this.requests.reduce((t, r) => Math.min(t, r.target), 1);
  }

  getCurrent(): number {
    return this.current;
  }

  requestCount(): number {
    return this.requests.length;
  }

  /** realDt must be undilated wall-clock time. restoreEase is used when returning toward 1. */
  tick(realDt: number, restoreEase: number): void {
    const target = this.getTarget();
    let ease = restoreEase;
    if (target < this.current) {
      const setter = this.requests.find((r) => r.target === target);
      if (setter) ease = setter.ease;
    }
    if (ease <= 0 || realDt <= 0) {
      if (realDt > 0) this.current = target;
      return;
    }
    const alpha = 1 - Math.exp(-realDt / ease);
    this.current += (target - this.current) * alpha;
    if (Math.abs(this.current - target) < SNAP_EPSILON) this.current = target;
  }
}
