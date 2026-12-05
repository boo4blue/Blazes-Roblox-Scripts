// Resource column (port of UResourcePanelWidget): icon, name, bar and "value / capacity" per
// resource; numbers count toward the real value and a "+6" label flashes on change.
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import { linearToCss, type DataStore } from '../data/dataStore';
import type { TreeResources } from '../game/treeResources';
import { Ui } from '../config/webTuning';
import { el, setText } from './dom';
import { createIcon } from './icons';

const DELTA_MIN = 0.5; // smaller changes (regen ticks) do not flash a label
const ICON_SIZE = 40;

interface Row {
  fill: HTMLElement;
  value: HTMLElement;
  delta: HTMLElement;
  displayed: number;
  deltaRemaining: number;
}

export class ResourcePanel {
  readonly element: HTMLElement;
  private rows = new Map<ResourceId, Row>();

  constructor(parent: HTMLElement, data: DataStore, private resources: TreeResources) {
    this.element = el('div', 'panel', parent);
    this.element.id = 'resources';
    for (const id of RESOURCE_IDS) {
      const def = data.resource(id);
      const row = el('div', 'res-row', this.element);
      const icon = createIcon(id, ICON_SIZE);
      icon.style.color = linearToCss(def.Color);
      row.appendChild(icon);
      const mid = el('div', 'res-mid', row);
      const line = el('div', 'res-line', mid);
      el('div', 'res-name', line, def.DisplayName);
      const value = el('div', 'res-value', line);
      const track = el('div', 'res-track', mid);
      const fill = el('div', 'res-fill', track);
      fill.style.background = linearToCss(def.Color);
      const delta = el('div', 'res-delta', row);
      this.rows.set(id, { fill, value, delta, displayed: resources.get(id), deltaRemaining: 0 });
    }
    resources.onChange((id, _value, delta) => this.flash(id, delta));
    this.update(0);
  }

  /** Values jump straight to the saved state (no count-up after loading a save). */
  snap(): void {
    for (const [id, row] of this.rows) row.displayed = this.resources.get(id);
  }

  private flash(id: ResourceId, delta: number): void {
    const row = this.rows.get(id);
    if (!row || Math.abs(delta) < DELTA_MIN) return;
    const r = Math.round(delta);
    row.delta.textContent = `${r > 0 ? '+' : ''}${r}`;
    row.delta.style.color = r > 0 ? 'var(--accent)' : 'var(--warning)';
    row.deltaRemaining = Ui.deltaLabelSeconds;
  }

  /** Real time. */
  update(realDt: number): void {
    const chase = Math.min(Math.max(realDt * Ui.valueCountSpeed, 0), 1);
    for (const [id, row] of this.rows) {
      const target = this.resources.get(id);
      const cap = Math.max(this.resources.capacity(id), 1);
      row.displayed = Math.abs(target - row.displayed) < 0.05 ? target : row.displayed + (target - row.displayed) * chase;
      row.fill.style.width = `${100 * Math.min(Math.max(row.displayed / cap, 0), 1)}%`;
      setText(row.value, `${Math.floor(row.displayed + 0.001)} / ${Math.round(cap)}`);
      if (row.deltaRemaining > 0) {
        row.deltaRemaining = Math.max(0, row.deltaRemaining - realDt);
        row.delta.style.opacity = String(Math.min(Math.max(row.deltaRemaining / (Ui.deltaLabelSeconds * 0.5), 0), 1));
      }
    }
  }
}
