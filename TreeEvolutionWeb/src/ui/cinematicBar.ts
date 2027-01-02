// Caption and Skip button shown while the tree transforms (Advanced Tree Evolution part 4): what it
// became, its height before → after and the storage its size adds, all as numbers.
import { el, onTap, setText } from './dom';

export class CinematicBar {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private detail: HTMLElement;
  private time: HTMLElement;

  constructor(parent: HTMLElement, skip: () => void) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'cinematic';
    const text = el('div', 'cin-text', this.element);
    this.title = el('div', 'cin-title', text);
    this.detail = el('div', 'cin-detail', text);
    this.time = el('div', 'cin-time', text);
    const b = el('button', 'pill', this.element, 'Skip');
    b.id = 'cinematic-skip';
    onTap(b, skip);
  }

  show(title: string, detail: string): void {
    setText(this.title, title);
    setText(this.detail, detail);
    this.element.classList.add('open');
  }

  /** Real seconds left. */
  setRemaining(seconds: number): void {
    setText(this.time, `${seconds.toFixed(1)} s`);
  }

  hide(): void {
    this.element.classList.remove('open');
  }

  get isOpen(): boolean {
    return this.element.classList.contains('open');
  }
}
