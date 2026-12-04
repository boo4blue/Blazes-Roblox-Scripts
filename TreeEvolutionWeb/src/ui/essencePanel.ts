// Life Essence on the HUD: a row under Roots & Branches ("Life Essence 2.4 / 10 ›") that opens the
// Essence card: the amount (bar + numbers), Brew (Nature Energy + Mana + Water -> essence), Heal the
// tree, what spirit fruit has given this life, and where else essence is used.
import type { DataStore } from '../data/dataStore';
import { giftText, SPIRIT_GIFTS, type LifeEssence } from '../game/lifeEssence';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface EssenceHandlers {
  brew(): void;
  heal(): void;
  opened(): void;
  closed(): void;
}

export interface EssenceState {
  essence: LifeEssence;
  brewBlock(): string;
  healBlock(): string;
  /** Fruit stock line, e.g. "2 fruit · 1 spirit". */
  fruitStock(): string;
  /** Seed Nurture line ('' = not bought, row hidden). */
  seedStock(): string;
}

const ESSENCE_COLOR = '#ffd36b';

export class EssencePanel {
  readonly button: HTMLElement;
  readonly element: HTMLElement;
  private rowValue: HTMLElement;
  private rowFill: HTMLElement;
  private amount: HTMLElement;
  private fill: HTMLElement;
  private brewNote: HTMLElement;
  private brewCost: string;
  private brewBtn: HTMLButtonElement;
  private healNote: HTMLElement;
  private healBtn: HTMLButtonElement;
  private gifts: HTMLElement;
  private stock: HTMLElement;
  private seedHead: HTMLElement;
  private seedRow: HTMLElement;
  isOpen = false;

  constructor(parent: HTMLElement, data: DataStore, private s: EssenceState, private h: EssenceHandlers) {
    // HUD row
    this.button = el('button', 'panel hit', parent);
    this.button.id = 'essence-open';
    this.button.setAttribute('aria-label', 'Life Essence');
    const icon = createIcon('Influence', 40);
    icon.style.color = ESSENCE_COLOR;
    this.button.appendChild(icon);
    const mid = el('div', 'res-mid', this.button);
    const line = el('div', 'res-line', mid);
    el('div', 'res-name', line, 'Life Essence');
    this.rowValue = el('div', 'res-value', line);
    const track = el('div', 'res-track', mid);
    this.rowFill = el('div', 'res-fill', track);
    this.rowFill.style.background = ESSENCE_COLOR;
    onTap(this.button, () => this.open());

    // Card
    const t = s.essence.t;
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'essence';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    const hi = createIcon('Influence', 52);
    hi.style.color = ESSENCE_COLOR;
    header.appendChild(hi);
    el('div', 's-title', header, 'Life Essence');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close essence');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const info = el('div', 'st-info', panel);
    const amountRow = el('div', 'st-line', info);
    el('div', 'st-key', amountRow, 'Stored');
    this.amount = el('div', 'st-val st-life-val', amountRow);
    const bar = el('div', 'st-bar', amountRow);
    this.fill = el('div', 'st-bar-fill', bar);
    this.fill.style.background = ESSENCE_COLOR;
    el('div', 's-note', info, `Fills by itself: +${t.Essence.RegenPerDay} per day`);

    const cost = t.Essence.BrewCost.map((c) => `${c.Amount} ${data.resource(c.Resource).DisplayName}`).join(' + ');
    this.brewCost = cost;
    const brew = el('div', 'st-row', panel);
    const bm = el('div', 'st-mid', brew);
    el('div', 'st-title', bm, `Brew +${t.Essence.BrewAmount}`);
    this.brewNote = el('div', 'st-effect', bm, cost);
    this.brewBtn = el('button', 'pill st-buy', brew, 'Brew') as HTMLButtonElement;
    this.brewBtn.id = 'essence-brew';
    onTap(this.brewBtn, () => this.h.brew());

    const heal = el('div', 'st-row', panel);
    const hm = el('div', 'st-mid', heal);
    el('div', 'st-title', hm, 'Heal the tree');
    this.healNote = el('div', 'st-effect', hm);
    this.healBtn = el('button', 'pill st-buy', heal, `Heal · ${t.HealTree.Cost}`) as HTMLButtonElement;
    this.healBtn.id = 'essence-heal';
    onTap(this.healBtn, () => this.h.heal());

    el('div', 'st-section', panel, 'Fruit stock');
    this.stock = el('div', 's-note', panel);
    this.stock.id = 'fruit-stock';
    this.seedHead = el('div', 'st-section', panel, 'Seeds (Seed Nurture)');
    this.seedRow = el('div', 's-note', panel);
    this.seedRow.id = 'seed-stock';
    el('div', 'st-section', panel, 'Spirit fruit gifts this life');
    this.gifts = el('div', 's-note es-gifts', panel);
    el(
      'div',
      's-note',
      panel,
      `Feed creatures from their card (${t.Bond.TrustToBefriend} feedings = friendly, then they evolve). Pour essence into a Fruit branch while controlling it to grow a spirit fruit.`,
    );
  }

  /** Under the Roots & Branches button, same width. */
  place(x: number, y: number, w: number): void {
    this.button.style.left = `${x}px`;
    this.button.style.top = `${y}px`;
    this.button.style.width = `${w}px`;
  }

  show(visible: boolean): void {
    this.button.style.display = visible ? '' : 'none';
  }

  open(): void {
    if (this.isOpen) return;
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
    const e = this.s.essence;
    setText(this.rowValue, `${e.amount.toFixed(1)} / ${e.capacity}`);
    this.rowFill.style.width = `${Math.min(e.amount / e.capacity, 1) * 100}%`;
    if (this.isOpen) this.refresh();
  }

  private refresh(): void {
    const e = this.s.essence;
    const t = e.t;
    setText(this.amount, `${e.amount.toFixed(1)} / ${e.capacity}`);
    this.fill.style.width = `${Math.min(e.amount / e.capacity, 1) * 100}%`;
    const brewWhy = this.s.brewBlock();
    this.brewNote.classList.toggle('warn-text', !!brewWhy);
    setText(this.brewNote, brewWhy ? `${brewWhy} · costs ${this.brewCost}` : this.brewCost);
    const healWhy = this.s.healBlock();
    const yearsLeft = Math.max(0, t.HealTree.MaxYearsPerLife - e.healedYears);
    setText(this.healNote, healWhy || `Repairs roots & branches · life +${Math.min(t.HealTree.YearsPerUse, yearsLeft)} yr (${e.healedYears}/${t.HealTree.MaxYearsPerLife} this life)`);
    this.healNote.classList.toggle('warn-text', !!healWhy);
    for (const [b, why] of [
      [this.brewBtn, brewWhy],
      [this.healBtn, healWhy],
    ] as const) {
      b.classList.toggle('disabled', !!why);
      b.setAttribute('aria-disabled', String(!!why));
    }
    const parts = SPIRIT_GIFTS.filter((g) => e.gifts[g] > 0).map((g) => giftText(g, e.gifts[g]));
    if (e.spiritYears > 0) parts.push(`life +${e.spiritYears} yr`);
    setText(this.stock, `${this.s.fruitStock()} - tap a ripe fruit to take it; drop it from a branch or give it from a creature's card`);
    const seeds = this.s.seedStock();
    this.seedHead.style.display = this.seedRow.style.display = seeds ? '' : 'none';
    if (seeds) setText(this.seedRow, `${seeds} - plant a seed from a branch tip (control the branch)`);
    setText(this.gifts, parts.length ? parts.join(' · ') : 'None yet - eat a ripe spirit fruit');
  }
}
