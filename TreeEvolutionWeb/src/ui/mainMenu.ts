// The main menu on the start screen: play as the Tree, or as a Human (man or woman). One save holds both; the
// current choice is highlighted and "Tap to start" anywhere else keeps it. A button starts at once.
// The gender is chosen once (the first time you become a human) and then kept; it shows on the Human button.
import type { Gender } from '../data/playerTypes';
import type { Role, RoleSave } from '../game/role';
import { el } from './dom';

export interface MenuChoice {
  role: Role;
  gender: Gender | null;
}

export class MainMenu {
  readonly element: HTMLElement;
  private buttons = new Map<string, HTMLElement>();
  private note: HTMLElement;
  choice: MenuChoice;

  constructor(parent: HTMLElement, saved: RoleSave, start: () => void) {
    this.choice = { role: saved.role, gender: saved.gender };
    this.element = el('div', 'main-menu', parent);
    this.element.id = 'main-menu';
    el('div', 'mm-label', this.element, 'Play as');
    const row = el('div', 'mm-row', this.element);
    const add = (key: string, text: string, pick: MenuChoice) => {
      const b = el('button', 'mm-btn', row, text);
      b.dataset.choice = key;
      // its own tap: the start screen's "tap anywhere" must not fire as well
      b.addEventListener('pointerup', (e) => {
        e.stopPropagation();
        this.choice = pick;
        this.refresh();
        start();
      });
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.buttons.set(key, b);
    };
    add('tree', 'The Tree', { role: 'tree', gender: this.choice.gender });
    add('male', 'Human · Man', { role: 'human', gender: 'male' });
    add('female', 'Human · Woman', { role: 'human', gender: 'female' });
    this.note = el('div', 'mm-note', this.element);
    this.refresh();
  }

  private refresh(): void {
    const c = this.choice;
    const key = c.role === 'tree' ? 'tree' : (c.gender ?? 'male');
    for (const [k, b] of this.buttons) b.classList.toggle('on', k === key);
    this.note.textContent =
      c.role === 'tree' ? 'Grow the tree. You can switch to a human any time in Settings.' : 'A human of New Hope. You can switch back to the tree any time.';
  }
}
