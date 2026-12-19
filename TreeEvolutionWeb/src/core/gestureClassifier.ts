// Port of Core/GestureClassifier.cpp: raw touches -> "tap" (select) or "look drag" (camera).
// A touch that ends quickly without leaving the slop is a tap; one that leaves the slop becomes a
// drag, and only the first drag that started in the look zone (right part of the screen) turns
// the camera.

export interface GestureParams {
  tapSlopFraction: number; // of min(viewport width, height)
  tapMaxSeconds: number;
  lookZoneStartFraction: number; // drags starting at x >= this fraction of width rotate the camera
}

export type GestureEvent =
  | { type: 'none' }
  | { type: 'look'; dx: number; dy: number }
  | { type: 'tap'; x: number; y: number };

interface TouchState {
  dragging: boolean;
  inLookZone: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startTime: number;
  slop: number;
}

const MIN_SLOP_PX = 4;
const NONE: GestureEvent = { type: 'none' };

export class GestureClassifier {
  private touches = new Map<number, TouchState>();
  private lookOwner: number | null = null;

  constructor(private params: GestureParams) {}

  setParams(params: GestureParams): void {
    this.params = params;
  }

  touchBegan(id: number, x: number, y: number, time: number, viewportW: number, viewportH: number): void {
    this.touches.set(id, {
      dragging: false,
      inLookZone: x >= viewportW * this.params.lookZoneStartFraction,
      startX: x,
      startY: y,
      lastX: x,
      lastY: y,
      startTime: time,
      slop: Math.max(MIN_SLOP_PX, this.params.tapSlopFraction * Math.min(viewportW, viewportH)),
    });
  }

  touchMoved(id: number, x: number, y: number): GestureEvent {
    const t = this.touches.get(id);
    if (!t) return NONE;
    if (!t.dragging && Math.hypot(x - t.startX, y - t.startY) > t.slop) {
      t.dragging = true;
      if (t.inLookZone && this.lookOwner === null) this.lookOwner = id;
      // Movement inside the slop is discarded so the camera does not jump when the drag starts.
      t.lastX = x;
      t.lastY = y;
    }
    let event = NONE;
    if (t.dragging && this.lookOwner === id) {
      event = { type: 'look', dx: x - t.lastX, dy: y - t.lastY };
    }
    t.lastX = x;
    t.lastY = y;
    return event;
  }

  touchEnded(id: number, x: number, y: number, time: number): GestureEvent {
    const t = this.touches.get(id);
    if (!t) return NONE;
    const withinSlop = Math.hypot(x - t.startX, y - t.startY) <= t.slop;
    const quick = time - t.startTime <= this.params.tapMaxSeconds;
    const event: GestureEvent = !t.dragging && withinSlop && quick ? { type: 'tap', x, y } : NONE;
    if (this.lookOwner === id) this.lookOwner = null;
    this.touches.delete(id);
    return event;
  }

  /** Drops every tracked touch (page hidden, panel opened). Never produces a tap. */
  cancelAll(): void {
    this.touches.clear();
    this.lookOwner = null;
  }

  isLookActive(): boolean {
    return this.lookOwner !== null;
  }

  activeTouchCount(): number {
    return this.touches.size;
  }
}
