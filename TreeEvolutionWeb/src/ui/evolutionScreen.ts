// The evolution screen (Advanced Tree Evolution part 5): a full-screen view with a rotatable 3D preview
// of the tree on the left and the species / mutation lists (evolutionTab.ts) on the right. Tapping a
// species or mutation row tries it on: the preview rebuilds as the tree WOULD look, and the numbers
// show "now → with it". "Current tree" goes back. Evolve / Take still buy. The preview (and its WebGL
// context) exists only while the screen is open.
import type { TreeForm, FormAddon } from '../game/treeForm';
import { UE_TO_M } from '../wasm/coreBridge';
import type { TreePreview } from '../world/treePreview';
import { el, onTap, setText } from './dom';
import { EvolutionTab, type EvolutionTabSource, type PreviewRequest } from './evolutionTab';
import { createIcon } from './icons';

const ADDON_NAMES: Record<FormAddon['kind'], string> = { thorns: 'thorns', motes: 'glowing motes', buttresses: 'root buttresses', blossoms: 'blossoms', plates: 'stone plates', heartglow: 'glowing heart' };

export interface EvolutionScreenHandlers {
  choose(id: string): void;
  take(id: string): void;
  /** The tree's form with the candidate (null = as it is now). */
  formFor(r: PreviewRequest | null): TreeForm;
  /** Name of what a request tries on. */
  nameOf(r: PreviewRequest): string;
  /** Size storage the form's Tier adds. */
  storage(f: TreeForm): number;
  makePreview(host: HTMLElement): TreePreview;
  closed(): void;
}

const m2 = (f: TreeForm) => (f.heightCm * UE_TO_M).toFixed(2);
const dia = (f: TreeForm) => (f.trunkRadiusCm * 2).toFixed(1);
const change = (a: string | number, b: string | number) => (String(a) === String(b) ? String(a) : `${a} → ${b}`);

export class EvolutionScreen {
  readonly element: HTMLElement;
  readonly tab: EvolutionTab;
  private host: HTMLElement;
  private title: HTMLElement;
  private numbers: HTMLElement;
  private look: HTMLElement;
  private currentButton: HTMLButtonElement;
  private preview: TreePreview | null = null;
  private candidate: PreviewRequest | null = null;
  isOpen = false;

  constructor(parent: HTMLElement, src: EvolutionTabSource, private h: EvolutionScreenHandlers) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'evo-screen';
    el('div', 'backdrop', this.element);
    const panel = el('div', 'panel evo-panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const left = el('div', 'evo-left', panel);
    const header = el('div', 's-header', left);
    header.appendChild(createIcon('Plant', 52));
    el('div', 's-title', header, 'Evolution');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close evolution');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());
    this.host = el('div', 'evo-view', left);
    el('div', 'evo-hint', this.host, 'Drag to turn · pinch to zoom');
    this.title = el('div', 'evo-title', left);
    this.title.id = 'evo-previewing';
    this.numbers = el('div', 'evo-numbers', left);
    this.numbers.id = 'evo-numbers';
    this.look = el('div', 'evo-look', left);
    this.currentButton = el('button', 'pill evo-current', left, 'Current tree') as HTMLButtonElement;
    this.currentButton.id = 'evo-current';
    onTap(this.currentButton, () => this.tryOn(null));

    const right = el('div', 'evo-right', panel);
    this.tab = new EvolutionTab(right, src, (id) => h.choose(id), (id) => h.take(id), (r) => this.tryOn(r));
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.element.classList.add('open');
    this.candidate = null;
    this.tab.element.scrollTop = 0;
    this.preview = this.h.makePreview(this.host);
    this.refresh();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.preview?.dispose();
    this.preview = null;
    this.h.closed();
  }

  /** Shows the tree with `r` (null = as it is now). */
  tryOn(r: PreviewRequest | null): void {
    this.candidate = r;
    this.refresh();
  }

  /** Re-reads the lists and the preview (after a purchase, a tick of Evolution, …). */
  refresh(): void {
    if (!this.isOpen) return;
    this.tab.refresh();
    const now = this.h.formFor(null);
    const r = this.candidate;
    const f = r ? this.h.formFor(r) : now;
    this.preview?.show(f);
    this.tab.setPreviewing(r ? ('species' in r ? `species:${r.species}` : `mutation:${r.mutation}`) : '');
    setText(this.title, `Previewing: ${r ? this.h.nameOf(r) : 'your tree now'}`);
    const store = this.h.storage(f);
    setText(
      this.numbers,
      [
        `Height ${change(m2(now), m2(f))} m`,
        `Trunk Ø ${change(dia(now), dia(f))} cm`,
        `Branches ${change(now.branches, f.branches)}`,
        `Roots ${change(now.roots, f.roots)}`,
        `Size storage +${store}`,
      ].join(' · '),
    );
    let look = '';
    if (r && f.key === now.key) look = 'No visible change to the tree.';
    else if (f.addons.length) look = `Look: ${f.addons.map((a) => `${ADDON_NAMES[a.kind]} ×${a.count}`).join(' · ')}`;
    else look = 'Look: plain bark and leaves';
    setText(this.look, look);
    this.currentButton.classList.toggle('disabled', !r);
  }

  /** Real seconds. */
  update(realDt: number, realTime: number): void {
    if (this.isOpen) this.preview?.update(realDt, realTime);
  }

  /** Test hook. */
  info(): { open: boolean; candidate: PreviewRequest | null; heightM: number; addons: Record<string, number>; yaw: number; pitch: number; zoom: number; spinning: boolean; title: string; numbers: string } {
    const p = this.preview;
    return {
      open: this.isOpen,
      candidate: this.candidate,
      heightM: p?.heightM ?? 0,
      addons: p?.addonCounts ?? {},
      yaw: p?.orbit.yaw ?? 0,
      pitch: p?.orbit.pitch ?? 0,
      zoom: p?.orbit.zoom ?? 1,
      spinning: p?.orbit.spinning ?? false,
      title: this.title.textContent ?? '',
      numbers: this.numbers.textContent ?? '',
    };
  }
}
