// Settings (port of USettingsPanelWidget, plus web-only rows): look sensitivity with its numeric
// value, invert Y, graphics quality and reset save. Tapping outside the panel closes it.
import type { QualityLevel } from '../config/webTuning';
import { Ui } from '../config/webTuning';
import type { CameraTuning } from '../data/types';
import type { SettingsSave } from '../game/save';
import { el, onTap } from './dom';
import { createIcon } from './icons';

const QUALITY_LABELS: [QualityLevel, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
const RESET_ARM_SECONDS = 3;

export interface SettingsHandlers {
  sensitivity(v: number): void;
  invertY(v: boolean): void;
  quality(q: QualityLevel): void;
  resetSave(): void;
  closed(): void;
}

export class SettingsPanel {
  readonly element: HTMLElement;
  private slider: HTMLInputElement;
  private value: HTMLElement;
  private toggle: HTMLButtonElement;
  private seg: HTMLButtonElement[] = [];
  private reset: HTMLButtonElement;
  private resetTimer = 0;
  isOpen = false;

  constructor(parent: HTMLElement, cam: CameraTuning, private h: SettingsHandlers) {
    this.element = el('div', 'hit', parent);
    this.element.id = 'settings';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Settings', 52));
    el('div', 's-title', header, 'Settings');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close settings');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const sensRow = el('div', 's-row', panel);
    el('div', 's-label', sensRow, 'Look sensitivity');
    this.slider = el('input', 's-slider hit', sensRow);
    this.slider.type = 'range';
    this.slider.min = String(cam.MinSensitivity);
    this.slider.max = String(cam.MaxSensitivity);
    this.slider.step = String(Ui.sensitivityStep);
    this.value = el('div', 's-value', sensRow);
    this.slider.addEventListener('input', () => {
      const v = Number(this.slider.value);
      this.value.textContent = `${v.toFixed(2)}x`;
      this.h.sensitivity(v);
    });

    const invRow = el('div', 's-row', panel);
    el('div', 's-label', invRow, 'Invert vertical look');
    this.toggle = el('button', 'toggle', invRow);
    this.toggle.setAttribute('aria-label', 'Invert vertical look');
    onTap(this.toggle, () => {
      const on = !this.toggle.classList.contains('on');
      this.toggle.classList.toggle('on', on);
      this.h.invertY(on);
    });

    const qRow = el('div', 's-row', panel);
    el('div', 's-label', qRow, 'Graphics');
    const seg = el('div', 'seg', qRow);
    for (const [q, label] of QUALITY_LABELS) {
      const b = el('button', '', seg, label);
      b.dataset.q = q;
      onTap(b, () => !b.classList.contains('on') && this.h.quality(q));
      this.seg.push(b);
    }

    const resetRow = el('div', 's-row', panel);
    const resetLabel = el('div', 's-label', resetRow);
    el('div', '', resetLabel, 'Progress');
    el('div', 's-note', resetLabel, 'Saved on this phone automatically');
    this.reset = el('button', 'pill danger', resetRow, 'Reset save');
    onTap(this.reset, () => {
      if (this.resetTimer > 0) {
        this.disarm();
        this.h.resetSave();
      } else {
        this.resetTimer = RESET_ARM_SECONDS;
        this.reset.classList.add('armed');
        this.reset.textContent = 'Tap again to reset';
      }
    });
  }

  private disarm(): void {
    this.resetTimer = 0;
    this.reset.classList.remove('armed');
    this.reset.textContent = 'Reset save';
  }

  open(s: SettingsSave): void {
    this.slider.value = String(s.sensitivity);
    this.value.textContent = `${s.sensitivity.toFixed(2)}x`;
    this.toggle.classList.toggle('on', s.invertY);
    for (const b of this.seg) b.classList.toggle('on', b.dataset.q === s.quality);
    this.disarm();
    this.isOpen = true;
    this.element.classList.add('open');
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.h.closed();
  }

  update(realDt: number): void {
    if (this.resetTimer > 0) {
      this.resetTimer -= realDt;
      if (this.resetTimer <= 0) this.disarm();
    }
  }
}
