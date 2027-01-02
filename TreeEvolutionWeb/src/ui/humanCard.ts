// The lost villager on the HUD: a row under the Monsters / Spirit rows ("Aren · Trust 1 / 3 ›" while they wait,
// "Aren Lv 1 · 50 / 50" once they joined) that opens their card: what they are doing, trust (bar + numbers),
// level, XP, health, stats and the gift buttons (game/human/humanGifts.ts). Hidden while nobody is here.
// Taking control is phase 1c.
import type { ArrivalPhase, HumanGift } from '../game/human/humanArrival';
import type { HumanGiftView } from '../game/human/humanGifts';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface HumanCardView {
  present: boolean;
  name: string;
  phase: ArrivalPhase;
  trust: number;
  trustToJoin: number;
  level: number;
  xp: number;
  xpPerLevel: number;
  health: number;
  maxHealth: number;
  attack: number;
  defense: number; // fraction
  speed: number;
  toTrunk: number; // m
}

export interface HumanCardHandlers {
  view(): HumanCardView;
  gifts(): HumanGiftView[];
  give(id: HumanGift): void;
  opened(): void;
  closed(): void;
}

const HUMAN_COLOR = '#d8c49a';
const PERCENT = 100;
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const pct = (a: number, b: number): string => `${Math.min(1, Math.max(0, a / Math.max(b, 1e-6))) * PERCENT}%`;

const PHASE_TEXT: Record<ArrivalPhase, string> = {
  away: 'Nobody is here',
  walking: 'Walking in from the edge of the forest',
  waiting: 'Waiting near the tree, unsure of it',
  joined: 'Follows the tree',
};

export class HumanCard {
  readonly button: HTMLElement;
  readonly element: HTMLElement;
  private rowName: HTMLElement;
  private rowValue: HTMLElement;
  private rowFill: HTMLElement;
  private title: HTMLElement;
  private status: HTMLElement;
  private trustLine: HTMLElement;
  private trustVal: HTMLElement;
  private trustFill: HTMLElement;
  private levelVal: HTMLElement;
  private xpFill: HTMLElement;
  private healthVal: HTMLElement;
  private healthFill: HTMLElement;
  private stats: HTMLElement;
  private giftSection: HTMLElement;
  private giftRow: HTMLElement;
  private giftBtns = new Map<HumanGift, { b: HTMLElement; label: HTMLElement; detail: HTMLElement }>();
  private visible = true;
  isOpen = false;

  constructor(
    parent: HTMLElement,
    private h: HumanCardHandlers,
  ) {
    this.button = el('button', 'panel hit', parent);
    this.button.id = 'human-open';
    this.button.setAttribute('aria-label', 'Villager');
    const icon = createIcon('Protect', 40);
    icon.style.color = HUMAN_COLOR;
    this.button.appendChild(icon);
    const mid = el('div', 'res-mid', this.button);
    const line = el('div', 'res-line', mid);
    this.rowName = el('div', 'res-name', line, 'Villager');
    this.rowValue = el('div', 'res-value', line);
    const track = el('div', 'res-track', mid);
    this.rowFill = el('div', 'res-fill', track);
    this.rowFill.style.background = HUMAN_COLOR;
    this.button.style.display = 'none';
    onTap(this.button, () => this.open());

    this.element = el('div', 'hit modal', parent);
    this.element.id = 'human';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    const hi = createIcon('Protect', 52);
    hi.style.color = HUMAN_COLOR;
    header.appendChild(hi);
    this.title = el('div', 's-title', header, 'Villager');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close villager');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const info = el('div', 'st-info', panel);
    this.status = el('div', 's-note', info);
    this.status.id = 'human-status';
    const bar = (key: string, color: string): [HTMLElement, HTMLElement, HTMLElement] => {
      const row = el('div', 'st-line', info);
      el('div', 'st-key', row, key);
      const val = el('div', 'st-val st-life-val', row);
      const b = el('div', 'st-bar', row);
      const f = el('div', 'st-bar-fill', b);
      f.style.background = color;
      return [row, val, f];
    };
    [this.trustLine, this.trustVal, this.trustFill] = bar('Trust', HUMAN_COLOR);
    this.trustVal.id = 'human-trust';
    [, this.levelVal, this.xpFill] = bar('Level', HUMAN_COLOR);
    [, this.healthVal, this.healthFill] = bar('Health', 'var(--accent)');
    this.stats = el('div', 's-note', info);

    this.giftSection = el('div', 'st-section', panel, 'Win them over');
    this.giftRow = el('div', 'sp-care hu-gifts', panel);
    for (const a of h.gifts()) {
      const b = el('button', 'sp-care-btn', this.giftRow);
      b.dataset.gift = a.id;
      const label = el('div', 'sp-care-label', b);
      const detail = el('div', 'sp-care-detail', b);
      onTap(b, () => {
        this.h.give(a.id);
        this.refresh();
      });
      this.giftBtns.set(a.id, { b, label, detail });
    }
  }

  /** Same width as the rows above it. */
  place(x: number, y: number, w: number): void {
    this.button.style.left = `${x}px`;
    this.button.style.top = `${y}px`;
    this.button.style.width = `${w}px`;
  }

  /** Whether the row may show (it also needs a villager here). */
  show(visible: boolean): void {
    this.visible = visible;
  }

  /** The row is on screen. */
  get rowShown(): boolean {
    return this.button.style.display !== 'none';
  }

  open(): void {
    if (this.isOpen || !this.h.view().present) return;
    this.isOpen = true;
    this.element.classList.add('open');
    this.h.opened();
    this.refresh();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.element.classList.remove('open');
    this.h.closed();
  }

  /** Cheap; call every frame. */
  update(): void {
    const v = this.h.view();
    const shown = this.visible && v.present;
    this.button.style.display = shown ? '' : 'none';
    if (!v.present) {
      this.close();
      return;
    }
    setText(this.rowName, v.name);
    if (v.phase === 'joined') {
      setText(this.rowValue, `Lv ${v.level} · ${f1(v.health)} / ${f1(v.maxHealth)}`);
      this.rowFill.style.width = pct(v.health, v.maxHealth);
    } else {
      setText(this.rowValue, `Trust ${f1(v.trust)} / ${f1(v.trustToJoin)}`);
      this.rowFill.style.width = pct(v.trust, v.trustToJoin);
    }
    if (this.isOpen) this.refresh();
  }

  private refresh(): void {
    const v = this.h.view();
    setText(this.title, v.name || 'Villager');
    const where = Number.isFinite(v.toTrunk) ? ` · ${f1(v.toTrunk)} m from the trunk` : '';
    setText(this.status, PHASE_TEXT[v.phase] + where);
    const joined = v.phase === 'joined';
    this.trustLine.style.display = joined ? 'none' : '';
    setText(this.trustVal, `${f1(v.trust)} / ${f1(v.trustToJoin)}`);
    this.trustFill.style.width = pct(v.trust, v.trustToJoin);
    setText(this.levelVal, `Lv ${v.level} · ${f1(v.xp)} / ${f1(v.xpPerLevel)} XP`);
    this.xpFill.style.width = pct(v.xp, v.xpPerLevel);
    setText(this.healthVal, `${f1(v.health)} / ${f1(v.maxHealth)}`);
    this.healthFill.style.width = pct(v.health, v.maxHealth);
    setText(this.stats, `Attack ${f1(v.attack)} · Defense ${Math.round(v.defense * PERCENT)}% · Speed ${f1(v.speed)} m/s`);
    this.giftSection.style.display = joined ? 'none' : '';
    this.giftRow.style.display = joined ? 'none' : '';
    for (const a of this.h.gifts()) {
      const c = this.giftBtns.get(a.id);
      if (!c) continue;
      setText(c.label, a.label);
      setText(c.detail, a.detail);
      c.b.classList.toggle('unavailable', !a.enabled);
    }
  }
}
