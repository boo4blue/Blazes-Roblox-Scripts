// Rebirth dialog: what resets, then a pick of the one thing to carry into the new life, then a
// confirm step (a rebirth cannot be undone). When the tree has died there is no Cancel.
import type { RebirthChoice, RebirthOption } from '../game/rebirth';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface RebirthHandlers {
  confirm(choice: RebirthChoice): void;
  cancel(): void;
}

export class RebirthDialog {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private intro: HTMLElement;
  private list: HTMLElement;
  private confirmBox: HTMLElement;
  private confirmText: HTMLElement;
  private cancel: HTMLButtonElement;
  private picked: RebirthChoice | null = null;
  private forced = false;
  isOpen = false;

  constructor(parent: HTMLElement, private h: RebirthHandlers) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'rebirth';
    el('div', 'backdrop', this.element);
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Seed', 52));
    this.title = el('div', 's-title', header);
    this.cancel = el('button', 'round', header) as HTMLButtonElement;
    this.cancel.style.width = this.cancel.style.height = '104px';
    this.cancel.setAttribute('aria-label', 'Cancel rebirth');
    this.cancel.appendChild(createIcon('Close', 40));
    onTap(this.cancel, () => this.close(true));
    this.intro = el('div', 's-note rb-intro', panel);
    el('div', 'st-section', panel, 'Carry one thing into your next life');
    this.list = el('div', '', panel);
    this.confirmBox = el('div', 'rb-confirm', panel);
    this.confirmText = el('div', 'st-title st-wrap', this.confirmBox);
    const row = el('div', 'rb-buttons', this.confirmBox);
    const back = el('button', 'pill', row, 'Back');
    onTap(back, () => this.showPick());
    const go = el('button', 'pill danger', row, 'Be reborn');
    go.id = 'rebirth-confirm';
    onTap(go, () => {
      if (!this.picked) return;
      const c = this.picked;
      this.close(false);
      this.h.confirm(c);
    });
  }

  open(forced: boolean, options: RebirthOption[], resetText: string): void {
    this.forced = forced;
    this.isOpen = true;
    setText(this.title, forced ? 'Your life has ended' : 'Rebirth');
    setText(this.intro, `${forced ? 'Your lifespan ran out and the tree has died. ' : ''}${resetText}`);
    this.cancel.style.visibility = forced ? 'hidden' : '';
    this.list.replaceChildren();
    options.forEach((o, i) => {
      const row = el('div', 'st-row rb-option', this.list);
      row.dataset.option = String(i);
      const mid = el('div', 'st-mid', row);
      el('div', 'st-title', mid, o.title);
      el('div', 'st-effect st-wrap', mid, o.detail);
      const b = el('button', 'pill st-buy', row, 'Choose');
      onTap(b, () => {
        this.picked = o.choice;
        setText(this.confirmText, `Be reborn keeping "${o.title}"? This cannot be undone.`);
        this.list.style.display = 'none';
        this.confirmBox.style.display = '';
      });
    });
    this.showPick();
    this.element.classList.add('open');
  }

  private showPick(): void {
    this.picked = null;
    this.list.style.display = '';
    this.confirmBox.style.display = 'none';
  }

  close(cancelled: boolean): void {
    if (!this.isOpen || (cancelled && this.forced)) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    if (cancelled) this.h.cancel();
  }
}
