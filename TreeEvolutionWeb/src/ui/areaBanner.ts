// "Entering <Area>" banner (web only): a small "Entering" line over the area's name, centred in the upper
// third of the screen. It fades in, holds and fades out (Banner timings in worldTuning.json); a new one
// replaces the old at once. Game logic in game/areaBanner.ts.
import type { BannerTuning } from '../data/worldTypes';
import { el, setText } from './dom';

export class AreaBanner {
  readonly element: HTMLElement;
  private name: HTMLElement;
  private age = -1;

  constructor(parent: HTMLElement, private t: BannerTuning) {
    this.element = el('div', '', parent);
    this.element.id = 'area-banner';
    el('div', 'ab-small', this.element, 'Entering');
    this.name = el('div', 'ab-name', this.element);
    this.element.style.opacity = '0';
  }

  /** Text of the banner now ('' when hidden), for tests. */
  get text(): string {
    return this.age >= 0 ? this.name.textContent ?? '' : '';
  }

  show(name: string): void {
    setText(this.name, name);
    this.age = 0;
  }

  place(safe: { x: number; y: number; w: number; h: number }): void {
    this.element.style.left = `${safe.x + safe.w / 2}px`;
    this.element.style.top = `${safe.y + safe.h * this.t.TopFraction}px`;
  }

  update(realDt: number): void {
    if (this.age < 0) return;
    this.age += realDt;
    const t = this.t;
    const end = t.FadeInSeconds + t.ShowSeconds + t.FadeOutSeconds;
    let a: number;
    if (this.age >= end) {
      a = 0;
      this.age = -1;
    } else if (this.age < t.FadeInSeconds) a = this.age / t.FadeInSeconds;
    else if (this.age < t.FadeInSeconds + t.ShowSeconds) a = 1;
    else a = (end - this.age) / t.FadeOutSeconds;
    this.element.style.opacity = a.toFixed(3);
  }
}
