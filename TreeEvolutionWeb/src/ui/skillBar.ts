// Learned active skills as buttons along the bottom-left of the tree view. Each shows its name and
// either its cost, the time its effect still lasts, its cooldown, or (greyed) why it can't be used.
// Tier skills (game/activeSkills.ts) and species skills (game/speciesSkills.ts) share it.
import type { ResourceId } from '../core/resourceLedger';
import type { IconName } from '../data/types';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

const BUTTON_W = 250; // UI units
const BUTTON_H = 112;

/** What a button shows (ActiveSkills / SpeciesSkills views both fit). */
export interface BarSkill {
  def: { Id: string; Name: string; Icon: IconName; Cost: number; CostResource: ResourceId };
  cooldown: number;
  active: number;
  blocked: string;
  /** A toggle (Mana Sense): this text replaces the cost / cooldown line, and `on` lights the button. */
  stateText?: string;
  on?: boolean;
}

interface Btn {
  root: HTMLButtonElement;
  name: HTMLElement;
  state: HTMLElement;
  id: string | null;
}

export class SkillBar {
  readonly element: HTMLElement;
  private buttons: Btn[] = [];

  constructor(parent: HTMLElement, private onUse: (id: string) => void) {
    this.element = el('div', '', parent);
    this.element.id = 'skillbar';
  }

  place(x: number, bottom: number): void {
    this.element.style.left = `${x}px`;
    this.element.style.top = `${bottom - BUTTON_H}px`;
  }

  show(visible: boolean): void {
    this.element.style.display = visible ? '' : 'none';
  }

  update(views: BarSkill[]): void {
    while (this.buttons.length < views.length) {
      const root = el('button', 'panel hit skill-btn', this.element) as HTMLButtonElement;
      root.style.width = `${BUTTON_W}px`;
      root.style.height = `${BUTTON_H}px`;
      const top = el('div', 'skill-top', root);
      const btn: Btn = { root, name: el('div', 'skill-name', top), state: el('div', 'skill-state', root), id: null };
      onTap(root, () => btn.id && this.onUse(btn.id));
      this.buttons.push(btn);
    }
    this.buttons.forEach((b, i) => {
      const v = views[i];
      b.root.style.display = v ? '' : 'none';
      if (!v) return;
      if (b.id !== v.def.Id) {
        b.id = v.def.Id;
        b.root.dataset.skill = v.def.Id;
        b.root.setAttribute('aria-label', v.def.Name);
        const top = b.root.firstElementChild as HTMLElement;
        top.querySelector('svg')?.remove();
        top.prepend(createIcon(v.def.Icon, 40));
        setText(b.name, v.def.Name);
      }
      const state = v.stateText !== undefined && !v.blocked ? v.stateText : v.active > 0 ? `Active ${Math.ceil(v.active)} s` : v.cooldown > 0 ? `Ready in ${Math.ceil(v.cooldown)} s` : v.blocked || `${v.def.Cost} ${v.def.CostResource === 'NatureEnergy' ? 'Energy' : v.def.CostResource}`;
      setText(b.state, state);
      b.root.classList.toggle('disabled', !!v.blocked);
      b.root.classList.toggle('active', v.active > 0 || !!v.on);
    });
  }
}
