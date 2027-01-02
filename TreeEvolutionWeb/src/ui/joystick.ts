// On-screen joystick (one pointer): reports the knob offset, each axis -1..1 in screen space
// (negative y = pushed up). Used by the possession HUD; same look as the limb control joystick.
import { el } from './dom';

export class Joystick {
  readonly element: HTMLElement;
  private knob: HTMLElement;
  private pointer: number | null = null;
  /** HUD units -> CSS pixels (set on layout). */
  scale = 1;

  constructor(
    parent: HTMLElement,
    readonly size: number, // HUD units
    knobSize: number,
    private radiusUnits: number,
    hint: string,
    private moved: (x: number, y: number) => void,
  ) {
    this.element = el('div', 'hit joystick', parent);
    this.element.style.width = this.element.style.height = `${size}px`;
    this.knob = el('div', 'joy-knob', this.element);
    this.knob.style.width = this.knob.style.height = `${knobSize}px`;
    el('div', 'joy-hint joy-up', this.element, hint);
    this.element.addEventListener('pointerdown', this.down);
    this.element.addEventListener('pointermove', this.move);
    this.element.addEventListener('pointerup', this.up);
    this.element.addEventListener('pointercancel', this.up);
  }

  private vector(e: PointerEvent): [number, number] {
    const r = this.element.getBoundingClientRect();
    const radiusPx = this.radiusUnits * this.scale;
    let x = (e.clientX - (r.left + r.width / 2)) / radiusPx;
    let y = (e.clientY - (r.top + r.height / 2)) / radiusPx;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return [x, y];
  }

  private setKnob(x: number, y: number): void {
    this.knob.style.transform = `translate(calc(-50% + ${x * this.radiusUnits}px), calc(-50% + ${y * this.radiusUnits}px))`;
  }

  private down = (e: PointerEvent) => {
    e.stopPropagation();
    if (this.pointer !== null) return;
    this.pointer = e.pointerId;
    try {
      this.element.setPointerCapture(e.pointerId);
    } catch {
      /* gone */
    }
    this.move(e);
  };

  private move = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    e.stopPropagation();
    const [x, y] = this.vector(e);
    this.setKnob(x, y);
    this.moved(x, y);
  };

  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    e.stopPropagation();
    this.release();
  };

  release(): void {
    this.pointer = null;
    this.setKnob(0, 0);
    this.moved(0, 0);
  }
}
