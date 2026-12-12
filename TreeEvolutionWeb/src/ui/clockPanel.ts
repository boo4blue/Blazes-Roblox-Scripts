// Day clock and Evolution points, under the resource column: "Day 3 · Night 4:12 left" and
// "Evolution 0.35", with a "+0.05" label that flashes beside it on every gain. Tapping it opens
// the tree status / upgrades sheet.
import { Ui } from '../config/webTuning';
import { formatPoints } from '../game/creatureStats';
import { formatClock, type DayNightClock } from '../game/dayNight';
import type { Evolution } from '../game/evolution';
import { el, onTap, setText } from './dom';

export class ClockPanel {
  readonly element: HTMLElement;
  private clockText: HTMLElement;
  private phase: HTMLElement;
  private points: HTMLElement;
  private delta: HTMLElement;
  private rank: HTMLElement;
  private deltaRemaining = 0;

  constructor(parent: HTMLElement, private clock: DayNightClock, private evolution: Evolution, onOpen: () => void) {
    this.element = el('button', 'panel hit', parent);
    this.element.setAttribute('aria-label', 'Tree status and upgrades');
    onTap(this.element, onOpen);
    this.element.id = 'clock';
    const top = el('div', 'clk-line', this.element);
    this.phase = el('div', 'clk-phase', top);
    this.clockText = el('div', 'clk-text', top);
    const bottom = el('div', 'clk-line', this.element);
    el('div', 'clk-label', bottom, 'Evolution');
    this.points = el('div', 'clk-points', bottom);
    el('div', 'clk-more', bottom, '›');
    const rank = el('div', 'clk-line', this.element);
    this.rank = el('div', 'clk-rank', rank);
    this.delta = el('div', 'res-delta', this.element);
    evolution.onGain((amount) => {
      this.delta.textContent = `+${formatPoints(amount)}`;
      this.delta.style.color = 'var(--accent)';
      this.deltaRemaining = Ui.deltaLabelSeconds;
    });
    this.update(0);
  }

  /** "Tier 0 · Life 3.4 / 20 yrs"; warn turns it orange (lifespan nearly / fully spent). */
  setRank(text: string, warn: boolean): void {
    setText(this.rank, text);
    this.rank.classList.toggle('warn', warn);
  }

  place(x: number, y: number, w: number): void {
    this.element.style.left = `${x}px`;
    this.element.style.top = `${y}px`;
    this.element.style.width = `${w}px`;
  }

  /** Real time. */
  update(realDt: number): void {
    const day = this.clock.isDay;
    this.phase.classList.toggle('night', !day);
    setText(this.clockText, formatClock(this.clock));
    setText(this.points, formatPoints(this.evolution.points));
    if (this.deltaRemaining > 0) {
      this.deltaRemaining = Math.max(0, this.deltaRemaining - realDt);
      this.delta.style.opacity = String(Math.min(Math.max(this.deltaRemaining / (Ui.deltaLabelSeconds * 0.5), 0), 1));
    }
  }
}
