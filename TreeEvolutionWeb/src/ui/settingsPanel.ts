// Settings (port of USettingsPanelWidget, plus web-only rows): look sensitivity with its numeric value, invert Y,
// play as and reset save. Tapping outside the panel closes it. A second tab, Graphics, holds every graphics setting
// with presets (ui/graphicsTab.ts); a third, Dev, holds the dev tools (ui/devPanel.ts), built by the caller.
import { Ui } from '../config/webTuning';
import { resolveGraphics, type GraphicsSettings } from '../config/graphicsSettings';
import { GraphicsTab } from './graphicsTab';
import type { CameraTuning } from '../data/types';
import type { SettingsSave } from '../game/save';
import type { Gender } from '../data/playerTypes';
import type { Role, RoleSave } from '../game/role';
import { el, onTap } from './dom';
import { createIcon } from './icons';

const RESET_ARM_SECONDS = 3;

export interface SettingsHandlers {
  sensitivity(v: number): void;
  invertY(v: boolean): void;
  /** Graphics tab: the whole new settings after every change. */
  graphics(g: GraphicsSettings): void;
  resetSave(): void;
  closed(): void;
  /** Who you play now (main menu choice) and switching it (one save; the panel closes after a switch). */
  role?(): RoleSave;
  playAs?(role: Role, gender: Gender): void;
}

type SettingsTab = 'settings' | 'graphics' | 'dev';

export class SettingsPanel {
  readonly element: HTMLElement;
  private slider: HTMLInputElement;
  private value: HTMLElement;
  private toggle: HTMLButtonElement;
  private graphicsTab: GraphicsTab;
  private reset: HTMLButtonElement;
  private resetTimer = 0;
  private roleBtns: HTMLButtonElement[] = [];
  private tabs = new Map<SettingsTab, { button: HTMLElement; body: HTMLElement }>();
  isOpen = false;

  /** dev builds the Dev tab's content into the element it is given. */
  constructor(parent: HTMLElement, cam: CameraTuning, private h: SettingsHandlers, dev?: (body: HTMLElement) => void) {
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

    const tabRow = el('div', 'seg st-tabs', panel);
    const main = el('div', 'st-tab-body', panel);
    const gfxBody = el('div', 'st-tab-body st-scroll', panel);
    const devBody = el('div', 'st-tab-body st-dev', panel);
    devBody.id = 'settings-dev';
    const tabList: [SettingsTab, string, HTMLElement][] = [['settings', 'Settings', main], ['graphics', 'Graphics', gfxBody], ['dev', 'Dev', devBody]];
    for (const [id, label, body] of tabList) {
      const b = el('button', '', tabRow, label);
      b.dataset.tab = id;
      onTap(b, () => this.showTab(id));
      this.tabs.set(id, { button: b, body });
    }
    dev?.(devBody);
    this.graphicsTab = new GraphicsTab(gfxBody, resolveGraphics(undefined), (g) => this.h.graphics(g));
    this.showTab('settings');

    const sensRow = el('div', 's-row', main);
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

    const invRow = el('div', 's-row', main);
    el('div', 's-label', invRow, 'Invert vertical look');
    this.toggle = el('button', 'toggle', invRow);
    this.toggle.setAttribute('aria-label', 'Invert vertical look');
    onTap(this.toggle, () => {
      const on = !this.toggle.classList.contains('on');
      this.toggle.classList.toggle('on', on);
      this.h.invertY(on);
    });

    if (h.role && h.playAs) {
      const roleRow = el('div', 's-row', main);
      const roleLabel = el('div', 's-label', roleRow);
      el('div', '', roleLabel, 'Play as');
      el('div', 's-note', roleLabel, 'The tree or a human of New Hope · one save');
      const seg = el('div', 'seg', roleRow);
      seg.id = 'settings-role';
      const opts: [string, Role, Gender | null][] = [['Tree', 'tree', null], ['Man', 'human', 'male'], ['Woman', 'human', 'female']];
      for (const [label, role, gender] of opts) {
        const b = el('button', '', seg, label);
        b.dataset.role = gender ?? role;
        onTap(b, () => {
          const cur = this.h.role?.();
          this.h.playAs?.(role, gender ?? cur?.gender ?? 'male');
          this.close();
        });
        this.roleBtns.push(b);
      }
    }

    const resetRow = el('div', 's-row', main);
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

  private showTab(id: SettingsTab): void {
    for (const [k, t] of this.tabs) {
      t.button.classList.toggle('on', k === id);
      t.body.style.display = k === id ? '' : 'none';
    }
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
    this.graphicsTab.show(resolveGraphics(s.graphics, s));
    const r = this.h.role?.();
    for (const b of this.roleBtns) b.classList.toggle('on', !!r && b.dataset.role === (r.role === 'tree' ? 'tree' : r.gender));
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
