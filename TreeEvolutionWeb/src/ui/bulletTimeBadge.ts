// Fight slow-mo readout (game/bulletTime.ts): while a fight slows the world, a small pill shows the numbers:
// world speed, your speed, the slowest / fastest foe's speed and the seconds left. Hidden otherwise.
import { el, setText } from './dom';

export class BulletTimeBadge {
  readonly element: HTMLElement;

  constructor(parent: HTMLElement) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'bullet-time';
    this.element.style.display = 'none';
  }

  place(safe: { x: number; y: number; w: number; h: number }): void {
    this.element.style.left = `${safe.x + safe.w / 2}px`;
    this.element.style.top = `${safe.y + safe.h * 0.6}px`;
  }

  /** `text` '' hides it. */
  set(text: string): void {
    this.element.style.display = text ? 'block' : 'none';
    if (text) setText(this.element, text);
  }
}
