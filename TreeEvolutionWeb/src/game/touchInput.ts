// Pointer events on the 3D canvas -> GestureClassifier -> look drags and taps. HTML UI elements
// sit above the canvas and receive their own touches, so they never reach this.
import { GestureClassifier } from '../core/gestureClassifier';
import type { InputTuning } from '../data/types';

export interface TouchHandlers {
  look(dx: number, dy: number, viewportHeight: number): void;
  tap(x: number, y: number): void;
}

export class TouchInput {
  private readonly classifier: GestureClassifier;

  constructor(private el: HTMLElement, t: InputTuning, private handlers: TouchHandlers) {
    this.classifier = new GestureClassifier({
      tapSlopFraction: t.TapSlopFraction,
      tapMaxSeconds: t.TapMaxSeconds,
      lookZoneStartFraction: t.LookZoneStartFraction,
    });
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private now = () => performance.now() / 1000;

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      this.el.setPointerCapture(e.pointerId); // keep receiving moves if the finger slides off
    } catch {
      /* pointer already gone */
    }
    const r = this.el.getBoundingClientRect();
    this.classifier.touchBegan(e.pointerId, e.clientX - r.left, e.clientY - r.top, this.now(), r.width, r.height);
  };

  private move = (e: PointerEvent) => {
    const r = this.el.getBoundingClientRect();
    const ev = this.classifier.touchMoved(e.pointerId, e.clientX - r.left, e.clientY - r.top);
    if (ev.type === 'look') this.handlers.look(ev.dx, ev.dy, r.height);
  };

  private up = (e: PointerEvent) => {
    const r = this.el.getBoundingClientRect();
    const ev = this.classifier.touchEnded(e.pointerId, e.clientX - r.left, e.clientY - r.top, this.now());
    if (ev.type === 'tap') this.handlers.tap(ev.x, ev.y);
  };

  private cancel = () => this.classifier.cancelAll();

  /** Drop every touch in progress (e.g. when a panel opens or the tab is hidden). */
  reset(): void {
    this.classifier.cancelAll();
  }
}
