// Settings › Dev tab body: one row per dev tool (label, number box you type into, button), grouped in
// sections (game/devTools.ts). The spawn row also has a list of kinds to pick from.
import type { DevSection } from '../game/devTools';
import { el, onTap } from './dom';

export class DevPanel {
  readonly element: HTMLElement;

  constructor(parent: HTMLElement, sections: DevSection[], toast: (text: string) => void) {
    this.element = el('div', 'dev-body', parent);
    this.element.id = 'dev-body';
    for (const s of sections) {
      el('div', 'st-section', this.element, s.title);
      for (const r of s.rows) {
        const row = el('div', 'dev-row', this.element);
        row.dataset.dev = r.id;
        let pick: HTMLSelectElement | null = null;
        if (r.choices) {
          pick = el('select', 'dev-select', row);
          for (const c of r.choices) {
            const o = el('option', '', pick, c.name);
            o.value = c.id;
          }
        }
        el('div', 'dev-label', row, r.label);
        let box: HTMLInputElement | null = null;
        if (r.amount) {
          box = el('input', 'dev-num', row);
          box.type = 'number';
          box.inputMode = 'decimal';
          box.min = String(r.amount.min);
          box.max = String(r.amount.max);
          box.step = String(r.amount.step);
          box.value = String(r.amount.value);
        }
        const b = el('button', 'pill dev-go', row, r.button);
        onTap(b, () => {
          const msg = r.run(box ? Number(box.value) : 0, pick?.value ?? '');
          if (msg) toast(msg);
        });
      }
    }
    // Typing must not move the camera or tap through.
    for (const ev of ['pointerdown', 'pointerup', 'keydown'] as const) this.element.addEventListener(ev, (e) => e.stopPropagation());
  }
}
