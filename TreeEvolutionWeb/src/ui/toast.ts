// Short message at the top centre (port of UToastWidget): holds, then fades out.
import { Ui } from '../config/webTuning';
import { el } from './dom';

export class Toast {
  readonly element: HTMLElement;
  private remaining = 0;
  private waiting: { message: string; seconds: number }[] = [];

  constructor(parent: HTMLElement) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'toast';
  }

  show(message: string, seconds: number): void {
    this.element.textContent = message;
    this.remaining = seconds;
    this.element.style.opacity = '1';
  }

  /** Shows the message once the current one has run out (news that must not overwrite another). */
  queue(message: string, seconds: number): void {
    if (this.remaining <= 0) this.show(message, seconds);
    else this.waiting.push({ message, seconds });
  }

  place(centreX: number, top: number, maxWidth: number): void {
    this.element.style.left = `${centreX}px`;
    this.element.style.top = `${top}px`;
    this.element.style.maxWidth = `${maxWidth}px`;
  }

  update(realDt: number): void {
    if (this.remaining <= 0) return;
    this.remaining = Math.max(0, this.remaining - realDt);
    const next = this.remaining <= 0 ? this.waiting.shift() : undefined;
    if (next) {
      this.show(next.message, next.seconds);
      return;
    }
    this.element.style.opacity = String(Math.min(Math.max(this.remaining / Ui.toastFadeSeconds, 0), 1));
  }
}
