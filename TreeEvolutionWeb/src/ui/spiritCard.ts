// Spirit Servant on the HUD: a row under Life Essence ("Spirit Lv 3 · 56 / 64 ›") that opens her card:
// level, XP, health (bars + numbers), her stats, where she is (her own body or the body she possesses,
// with the servant countdown), her servants, the auto mode, the XP split slider (spirit % / monster %),
// Take control and Release. Hidden until she is summoned.
import type { SpiritMode } from '../data/spiritTypes';
import { SPIRIT_MODES } from '../data/spiritTypes';
import { formatWorld, PASSIVE_TEXT } from '../game/spiritControl';
import { nameOf, type SpiritServant } from '../game/spiritServant';
import { shareText } from '../game/spiritXp';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';
import type { CareId, SpiritCareView } from '../game/spiritCare';

export interface SpiritCardHandlers {
  control(): void;
  release(): void;
  opened(): void;
  closed(): void;
  /** Her body still loading (only her glow shows): e.g. "arriving 45%" and how much is in (0..1); null when she is here. */
  arriving?(): { text: string; fraction: number } | null;
  /** The tree's care buttons (game/spiritCare.ts): Heal, Give Fruit, Give Spirit Fruit, Call back. */
  care?(): SpiritCareView[];
  careAct?(id: CareId): void;
  /** Opens her own menu (ui/spiritMenu.ts). */
  menu?(): void;
  /** Something waits in her menu (a dot on the HUD row). */
  news?(): boolean;
}

const SPIRIT_COLOR = '#ffe6a8';
const PERCENT = 100;

const MODE_TEXT: Record<SpiritMode, { label: string; detail: string }> = {
  smart: { label: 'Smart', detail: 'Defends the tree first, then hunts, takes bodies and keeps her servants busy' },
  guard: { label: 'Guard', detail: 'Stays by the tree and fights anything that comes close' },
  hunt: { label: 'Hunt & Possess', detail: 'Weakens creatures with Spirit Bolt and takes them over' },
  gather: { label: 'Gather', detail: 'Takes a body and carries resources to the tree with it' },
  manage: { label: 'Manage', detail: 'Stays by the tree and gives her servants guard / hunt / gather orders' },
};

export class SpiritCard {
  readonly button: HTMLElement;
  readonly element: HTMLElement;
  private rowValue: HTMLElement;
  private rowFill: HTMLElement;
  private rowDot: HTMLElement;
  private progress: HTMLElement;
  private level: HTMLElement;
  private xpFill: HTMLElement;
  private health: HTMLElement;
  private healthFill: HTMLElement;
  private stats: HTMLElement;
  private where: HTMLElement;
  private servantRow: HTMLElement;
  private servantVal: HTMLElement;
  private servantFill: HTMLElement;
  private servants: HTMLElement;
  private modes = new Map<SpiritMode, HTMLElement>();
  private modeNote: HTMLElement;
  private passiveBtn: HTMLElement;
  private passiveNote: HTMLElement;
  private slider: HTMLInputElement;
  private share: HTMLElement;
  private releaseBtn: HTMLElement;
  private controlBtn: HTMLElement;
  private careBtns = new Map<CareId, { b: HTMLElement; label: HTMLElement; detail: HTMLElement }>();
  isOpen = false;

  constructor(
    parent: HTMLElement,
    private s: SpiritServant,
    private h: SpiritCardHandlers,
  ) {
    this.button = el('button', 'panel hit', parent);
    this.button.id = 'spirit-open';
    this.button.setAttribute('aria-label', 'Spirit Servant');
    const icon = createIcon('Mana', 40);
    icon.style.color = SPIRIT_COLOR;
    this.button.appendChild(icon);
    const mid = el('div', 'res-mid', this.button);
    const line = el('div', 'res-line', mid);
    el('div', 'res-name', line, 'Spirit');
    this.rowValue = el('div', 'res-value', line);
    const track = el('div', 'res-track', mid);
    this.rowFill = el('div', 'res-fill', track);
    this.rowFill.style.background = SPIRIT_COLOR;
    this.rowDot = el('span', 'st-dot', this.button);
    this.rowDot.style.display = 'none';
    onTap(this.button, () => this.open());

    this.element = el('div', 'hit modal', parent);
    this.element.id = 'spirit';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    const hi = createIcon('Mana', 52);
    hi.style.color = SPIRIT_COLOR;
    header.appendChild(hi);
    el('div', 's-title', header, 'Spirit Servant');
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close spirit');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const info = el('div', 'st-info', panel);
    const bar = (key: string, color: string): [HTMLElement, HTMLElement] => {
      const row = el('div', 'st-line', info);
      el('div', 'st-key', row, key);
      const val = el('div', 'st-val st-life-val', row);
      const b = el('div', 'st-bar', row);
      const f = el('div', 'st-bar-fill', b);
      f.style.background = color;
      return [val, f];
    };
    [this.level, this.xpFill] = bar('Level', SPIRIT_COLOR);
    [this.health, this.healthFill] = bar('Health', 'var(--accent)');
    this.progress = el('div', 's-note sp-progress', info);
    this.progress.id = 'spirit-progress';
    this.stats = el('div', 's-note', info);
    this.where = el('div', 's-note', info);
    this.where.id = 'spirit-where';
    const sr = el('div', 'st-line', info);
    this.servantRow = sr;
    el('div', 'st-key', sr, 'Servant');
    this.servantVal = el('div', 'st-val st-life-val', sr);
    const sb = el('div', 'st-bar', sr);
    this.servantFill = el('div', 'st-bar-fill', sb);
    this.servantFill.style.background = SPIRIT_COLOR;
    this.servants = el('div', 's-note', info);

    if (h.care) {
      el('div', 'st-section', panel, 'From the tree');
      const row = el('div', 'sp-care', panel);
      for (const a of h.care()) {
        const b = el('button', 'sp-care-btn', row);
        b.dataset.care = a.id;
        const label = el('div', 'sp-care-label', b);
        const detail = el('div', 'sp-care-detail', b);
        onTap(b, () => h.careAct?.(a.id));
        this.careBtns.set(a.id, { b, label, detail });
      }
    }

    el('div', 'st-section', panel, 'What she does on her own');
    const grid = el('div', 'sp-modes', panel);
    for (const m of SPIRIT_MODES) {
      const b = el('button', 'pill sp-mode', grid, MODE_TEXT[m].label);
      b.dataset.mode = m;
      onTap(b, () => this.s.setMode(m));
      this.modes.set(m, b);
    }
    this.modeNote = el('div', 's-note', panel);
    this.passiveBtn = el('button', 'pill sp-passive', panel, PASSIVE_TEXT.off);
    this.passiveBtn.id = 'spirit-passive';
    onTap(this.passiveBtn, () => this.s.setPassive(!this.s.passive));
    this.passiveNote = el('div', 's-note', panel);

    el('div', 'st-section', panel, 'XP split while she is in a body');
    const sl = el('div', 'sp-share', panel);
    const X = s.t.Xp;
    this.slider = el('input', 'sp-slider', sl) as HTMLInputElement;
    this.slider.id = 'spirit-share';
    this.slider.type = 'range';
    this.slider.min = String(Math.round(X.MinShare * PERCENT));
    this.slider.max = String(Math.round(X.MaxShare * PERCENT));
    this.slider.step = '1';
    this.slider.addEventListener('input', () => this.s.setShare(Number(this.slider.value) / PERCENT));
    this.slider.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.share = el('div', 'sp-share-val', sl);
    el(
      'div',
      's-note',
      panel,
      `A body she is in earns ×${X.HostMultiplier} XP from everything plus a slow trickle; she keeps her share. In her own body she earns ×${X.SpiritBodyMultiplier}.`,
    );

    const buttons = el('div', 'sp-buttons', panel);
    if (h.menu) {
      const m = el('button', 'pill sp-menu-btn', buttons, 'Spirit menu');
      m.id = 'spirit-menu-open';
      onTap(m, () => h.menu?.());
    }
    this.releaseBtn = el('button', 'pill', buttons, 'Release body');
    this.releaseBtn.id = 'spirit-release';
    onTap(this.releaseBtn, () => this.h.release());
    this.controlBtn = el('button', 'pill', buttons, 'Take control');
    this.controlBtn.id = 'spirit-control';
    onTap(this.controlBtn, () => this.h.control());
  }

  /** Under the Life Essence row, same width. */
  place(x: number, y: number, w: number): void {
    this.button.style.left = `${x}px`;
    this.button.style.top = `${y}px`;
    this.button.style.width = `${w}px`;
  }

  show(visible: boolean): void {
    this.button.style.display = visible && this.s.summoned ? '' : 'none';
    if (!this.s.summoned) this.close();
  }

  open(): void {
    if (this.isOpen || !this.s.summoned) return;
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
    if (!this.s.summoned) return;
    const s = this.s;
    const host = s.hostIt();
    if (s.faded) {
      setText(this.rowValue, `Lv ${s.level} · re-forms ${s.reformIn().toFixed(0)} s`);
      this.rowFill.style.width = '0%';
    } else if (host) {
      setText(this.rowValue, `Lv ${s.level} · in ${host.definition?.DisplayName ?? 'a body'}`);
      this.rowFill.style.width = `${Math.min(1, host.getHealth() / Math.max(host.maxHealth(), 1e-6)) * 100}%`;
    } else {
      const max = s.maxHealth();
      const arriving = this.h.arriving?.() ?? null;
      if (arriving) {
        // Short, so the row's "Spirit" label is not cut; the bar shows the download.
        setText(this.rowValue, arriving.text);
        this.rowFill.style.width = `${arriving.fraction * 100}%`;
      } else {
        setText(this.rowValue, `Lv ${s.level} · ${s.health.toFixed(0)} / ${max.toFixed(0)}`);
        this.rowFill.style.width = `${Math.min(1, s.health / max) * 100}%`;
      }
    }
    this.rowDot.style.display = this.h.news?.() ? '' : 'none';
    if (this.isOpen) this.refresh();
  }

  private refresh(): void {
    const s = this.s;
    const st = s.stats();
    const per = s.t.Level.XpPerLevel;
    setText(this.level, `Lv ${s.level} · XP ${Math.floor(s.xp)} / ${per}`);
    this.xpFill.style.width = `${Math.min(1, s.xp / per) * 100}%`;
    const shield = s.shieldLeft();
    setText(this.health, s.faded ? `Faded · re-forms in ${s.reformIn().toFixed(0)} s` : `${s.health.toFixed(1)} / ${st.maxHealth.toFixed(1)}${shield > 0 ? ` +${shield.toFixed(1)} shield` : ''}`);
    this.healthFill.style.width = `${s.faded ? 0 : Math.min(1, s.health / st.maxHealth) * 100}%`;
    const P = s.progress;
    const free = P.points.free(s.level);
    setText(this.progress, `${P.forms.current.Name} · ${P.essence.amount.toFixed(1)} Spirit Essence${free > 0 ? ` · ${free} free skill point${free === 1 ? '' : 's'}` : ''}`);
    setText(this.stats, `Spirit Bolt ${s.boltDamage().toFixed(1)} dmg · defense ${(st.defense * PERCENT).toFixed(0)}% · speed ${st.speed.toFixed(1)} m/s · bodies she can take: ≤ ${(s.t.Possess.WeakFraction * PERCENT).toFixed(0)}% health, below Lv ${s.level}, or tamed`);
    const host = s.hostIt();
    setText(this.where, host ? `In the ${nameOf(host)} · health ${host.getHealth().toFixed(1)} / ${host.maxHealth().toFixed(1)} · +${(s.t.Possess.HostShare * PERCENT).toFixed(0)}% of her stats` : s.faded ? 'Re-forming at the tree' : s.flight.height > 0 || s.flight.airborne ? `In her own spirit body · flying ${s.flight.height.toFixed(1)} m up` : 'In her own spirit body · on the ground');
    this.servantRow.style.display = host ? '' : 'none';
    if (host) {
      const done = s.servants.has(host.index);
      setText(this.servantVal, done ? 'Her servant' : `in ${formatWorld(s.servantIn(), s.daySeconds())}`);
      this.servantFill.style.width = `${s.servantProgress() * 100}%`;
    }
    setText(this.servants, `Servants: ${s.servants.size}`);
    for (const [m, b] of this.modes) b.classList.toggle('on', m === s.mode);
    setText(this.modeNote, MODE_TEXT[s.mode].detail);
    setText(this.passiveBtn, s.passive ? PASSIVE_TEXT.on : PASSIVE_TEXT.off);
    this.passiveBtn.classList.toggle('on', s.passive);
    setText(this.passiveNote, s.passive ? PASSIVE_TEXT.onDetail : PASSIVE_TEXT.offDetail);
    const pct = Math.round(s.share * PERCENT);
    if (document.activeElement !== this.slider) this.slider.value = String(pct);
    setText(this.share, shareText(s.share));
    for (const a of this.h.care?.() ?? []) {
      const c = this.careBtns.get(a.id);
      if (!c) continue;
      setText(c.label, a.label);
      setText(c.detail, a.detail);
      c.b.classList.toggle('unavailable', !a.enabled);
    }
    this.releaseBtn.classList.toggle('disabled', !host);
    this.controlBtn.classList.toggle('disabled', s.faded);
  }
}
