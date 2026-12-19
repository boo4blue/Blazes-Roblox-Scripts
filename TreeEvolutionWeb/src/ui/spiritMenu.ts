// The Spirit Servant's own menu (user 2026-12-06: "when i click the stats ui it pops up actions for skill
// points or evolving and quest for the spirit and upgrades"). Opened from "Spirit menu" on her card and by
// tapping her status panel while the player steers her. Tabs: Skills (her skill points, Auto), Evolve (her
// forms), Quests (three, claimed here), Upgrades (bought with Spirit Essence). Rows are built once and
// updated in place (a rebuilt button loses a tap that spans a refresh).
import { SPIRIT_EYES } from '../data/spiritEyesTypes';
import { eyesRange } from '../game/spiritEyes';
import { SPIRIT_QUEST_KINDS, SPIRIT_STAT_IDS, SPIRIT_UPGRADE_IDS, type SpiritQuestKind, type SpiritStatId, type SpiritUpgradeId } from '../data/spiritProgressTypes';
import type { SpiritServant } from '../game/spiritServant';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export type SpiritMenuTab = 'skills' | 'evolve' | 'quests' | 'upgrades';
const TABS: { id: SpiritMenuTab; label: string }[] = [
  { id: 'skills', label: 'Skills' },
  { id: 'evolve', label: 'Evolve' },
  { id: 'quests', label: 'Quests' },
  { id: 'upgrades', label: 'Upgrades' },
];

export interface SpiritMenuHandlers {
  opened(): void;
  closed(): void;
  /** A message from an action (toast). */
  toast(text: string): void;
}

const SPIRIT_COLOR = '#ffe6a8';
const PERCENT = 100;

interface Row {
  root: HTMLElement;
  value: HTMLElement;
  note: HTMLElement;
  fill?: HTMLElement;
  button: HTMLElement;
}

/** 1.25 -> "+25%" */
function pct(scale: number): string {
  const v = Math.round((scale - 1) * PERCENT);
  return `${v >= 0 ? '+' : ''}${v}%`;
}

export class SpiritMenu {
  readonly element: HTMLElement;
  isOpen = false;
  private tab: SpiritMenuTab = 'skills';
  private title: HTMLElement;
  private essence: HTMLElement;
  private tabButtons = new Map<SpiritMenuTab, HTMLElement>();
  private dots = new Map<SpiritMenuTab, HTMLElement>();
  private bodies = new Map<SpiritMenuTab, HTMLElement>();
  private freeLine: HTMLElement;
  private autoBtn: HTMLElement;
  private stats = new Map<SpiritStatId, Row>();
  private formRows: { root: HTMLElement; state: HTMLElement }[] = [];
  private formNow: HTMLElement;
  private evolveBtn: HTMLElement;
  private evolveWhy: HTMLElement;
  private quests = new Map<SpiritQuestKind, Row & { title: HTMLElement }>();
  private upgrades = new Map<SpiritUpgradeId, Row>();

  constructor(
    parent: HTMLElement,
    private s: SpiritServant,
    private h: SpiritMenuHandlers,
  ) {
    const P = s.progress;
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'spirit-menu';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());
    const header = el('div', 's-header', panel);
    const hi = createIcon('Mana', 52);
    hi.style.color = SPIRIT_COLOR;
    header.appendChild(hi);
    this.title = el('div', 's-title', header);
    this.essence = el('div', 'sm-essence', header);
    this.essence.id = 'sm-essence';
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close spirit menu');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const tabs = el('div', 'st-tabs', panel);
    for (const t of TABS) {
      const b = el('button', 'pill st-tab', tabs, t.label);
      b.dataset.tab = t.id;
      onTap(b, () => this.show(t.id));
      this.tabButtons.set(t.id, b);
      this.dots.set(t.id, el('span', 'st-dot', b));
      const body = el('div', 'sm-body', panel);
      body.dataset.body = t.id;
      this.bodies.set(t.id, body);
    }

    // Skills
    const sk = this.bodies.get('skills')!;
    const top = el('div', 'sm-top', sk);
    this.freeLine = el('div', 'sm-free', top);
    this.autoBtn = el('button', 'pill sm-auto', top, 'Auto');
    this.autoBtn.id = 'sm-auto';
    onTap(this.autoBtn, () => P.setAuto(!P.points.auto));
    el('div', 's-note', sk, `${P.t.Points.PerLevel} skill point per level. Auto puts each free point where she has the fewest.`);
    for (const id of SPIRIT_STAT_IDS) {
      const r = this.row(sk, P.points.def(id).Label, '+1');
      r.button.dataset.stat = id;
      onTap(r.button, () => this.say(P.spendPoint(id)));
      this.stats.set(id, r);
    }

    // Evolve
    const ev = this.bodies.get('evolve')!;
    this.formNow = el('div', 'sm-free', ev);
    P.forms.all().forEach((f) => {
      const root = el('div', 'sm-row sm-form', ev);
      const sw = el('div', 'sm-swatch', root);
      sw.style.background = f.Color;
      const mid = el('div', 'sm-mid', root);
      el('div', 'sm-label', mid, f.Name);
      el('div', 'sm-note', mid, f.Cost > 0 ? `Lv ${f.Level} · ${f.Cost} Spirit Essence · all stats ×${f.StatMultiplier} · aura and ×${f.BodyScale} size` : 'Her starting form');
      const state = el('div', 'sm-value', root);
      this.formRows.push({ root, state });
    });
    const evRow = el('div', 'sp-buttons', ev);
    this.evolveWhy = el('div', 'sm-why', evRow);
    this.evolveBtn = el('button', 'pill', evRow, 'Evolve');
    this.evolveBtn.id = 'sm-evolve';
    onTap(this.evolveBtn, () => this.say(P.evolve()));

    // Quests
    const qu = this.bodies.get('quests')!;
    const E = P.t.Essence;
    el('div', 's-note', qu, `Spirit Essence: +${E.PerKill} per kill (+${E.PerKillLevel} per creature level), +${E.PerDeliveredUnit} per resource she brings to the tree, and from her quests.`);
    for (const k of SPIRIT_QUEST_KINDS) {
      const r = this.row(qu, '', 'Claim', true);
      r.button.dataset.quest = k;
      onTap(r.button, () => this.say(P.claimQuest(k)));
      this.quests.set(k, { ...r, title: r.root.querySelector('.sm-label') as HTMLElement });
    }

    // Upgrades
    const up = this.bodies.get('upgrades')!;
    for (const id of SPIRIT_UPGRADE_IDS) {
      const r = this.row(up, P.upgrades.def(id).Label, 'Buy');
      r.button.dataset.upgrade = id;
      onTap(r.button, () => this.say(P.buyUpgrade(id)));
      this.upgrades.set(id, r);
    }
    this.show('skills');
  }

  /** One row: label + value, a note (and a progress bar), a button on the right. */
  private row(parent: HTMLElement, label: string, button: string, bar = false): Row {
    const root = el('div', 'sm-row', parent);
    const mid = el('div', 'sm-mid', root);
    const line = el('div', 'sm-line', mid);
    el('div', 'sm-label', line, label);
    const value = el('div', 'sm-value', line);
    let fill: HTMLElement | undefined;
    if (bar) {
      const b = el('div', 'st-bar sm-bar', mid);
      fill = el('div', 'st-bar-fill', b);
      fill.style.background = SPIRIT_COLOR;
    }
    const note = el('div', 'sm-note', mid);
    const btn = el('button', 'pill sm-btn', root, button);
    return { root, value, note, fill, button: btn };
  }

  private say(msg: string): void {
    if (msg) this.h.toast(msg);
    this.refresh();
  }

  show(tab: SpiritMenuTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) b.classList.toggle('on', id === tab);
    for (const [id, b] of this.bodies) b.style.display = id === tab ? '' : 'none';
    if (this.isOpen) this.refresh();
  }

  get currentTab(): SpiritMenuTab {
    return this.tab;
  }

  open(tab?: SpiritMenuTab): void {
    if (!this.s.summoned) return;
    if (tab) this.show(tab);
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

  /** Something to do in her menu (a free point, she can evolve, a quest to claim). */
  hasNews(): boolean {
    const P = this.s.progress;
    return P.points.free(this.s.level) > 0 || !P.evolveBlock() || P.quests.list().some((q) => q.done);
  }

  /** Cheap; call every frame. */
  update(): void {
    if (!this.s.summoned) this.close();
    if (this.isOpen) this.refresh();
  }

  private refresh(): void {
    const s = this.s;
    const P = s.progress;
    setText(this.title, `${P.forms.current.Name} · Lv ${s.level}`);
    setText(this.essence, `${P.essence.amount.toFixed(1)} Spirit Essence`);
    const free = P.points.free(s.level);
    this.dots.get('skills')!.style.display = free > 0 ? '' : 'none';
    this.dots.get('evolve')!.style.display = P.evolveBlock() ? 'none' : '';
    this.dots.get('quests')!.style.display = P.quests.list().some((q) => q.done) ? '' : 'none';
    this.dots.get('upgrades')!.style.display = 'none';
    if (this.tab === 'skills') this.refreshSkills(free);
    else if (this.tab === 'evolve') this.refreshEvolve();
    else if (this.tab === 'quests') this.refreshQuests();
    else this.refreshUpgrades();
  }

  private refreshSkills(free: number): void {
    const s = this.s;
    const P = s.progress;
    setText(this.freeLine, `Free points: ${free} · spent ${P.points.earned(s.level) - free} of ${P.points.earned(s.level)}`);
    this.autoBtn.classList.toggle('on', P.points.auto);
    setText(this.autoBtn, P.points.auto ? 'Auto: on' : 'Auto: off');
    const st = s.stats();
    const F = s.t.Fly;
    for (const id of SPIRIT_STAT_IDS) {
      const r = this.stats.get(id)!;
      const d = P.points.def(id);
      const n = P.points.points(id);
      setText(r.value, d.MaxPoints === undefined ? `${n}` : `${n} / ${d.MaxPoints}`);
      const bonus = id === 'defense' ? `+${Math.round(d.PerPoint * n * PERCENT)}%` : pct(P.points.scale(id));
      let now = '';
      if (id === 'health') now = `max health ${st.maxHealth.toFixed(1)}`;
      else if (id === 'power') now = `Spirit Bolt ${s.boltDamage().toFixed(1)} dmg`;
      else if (id === 'defense') now = `defense ${(st.defense * PERCENT).toFixed(0)}%`;
      else if (id === 'speed') now = `${st.speed.toFixed(1)} m/s on foot`;
      else if (id === 'fly') now = `${(st.speed * F.SpeedMultiplier * P.flyScale()).toFixed(1)} m/s flying`;
      else now = `dash ×${s.dashNumbers().speed.toFixed(2)} speed`;
      const why = P.pointBlock(id);
      const each = id === 'defense' ? `+${Math.round(d.PerPoint * PERCENT)}% defense` : `+${Math.round(d.PerPoint * PERCENT)}%`;
      setText(r.note, `${bonus} · ${now} · next point ${each}`);
      r.button.classList.toggle('disabled', !!why);
    }
  }

  private refreshEvolve(): void {
    const P = this.s.progress;
    const cur = P.forms.index;
    setText(this.formNow, `Now: ${P.forms.current.Name} · all stats ×${P.forms.current.StatMultiplier}`);
    this.formRows.forEach((r, i) => {
      setText(r.state, i < cur ? 'Done' : i === cur ? 'Now' : i === cur + 1 ? 'Next' : 'Later');
      r.root.classList.toggle('on', i === cur);
    });
    const why = P.evolveBlock();
    const next = P.forms.next;
    setText(this.evolveWhy, why || (next ? `Evolve into ${next.Name} for ${next.Cost} Spirit Essence` : ''));
    this.evolveBtn.classList.toggle('disabled', !!why);
  }

  private refreshQuests(): void {
    const P = this.s.progress;
    for (const q of P.quests.list()) {
      const r = this.quests.get(q.kind)!;
      setText(r.title, q.title);
      setText(r.value, `${Math.floor(q.progress)} / ${q.target}`);
      if (r.fill) r.fill.style.width = `${Math.min(1, q.progress / q.target) * PERCENT}%`;
      setText(r.note, `Reward: +${q.essence} Spirit Essence · +${q.xp} XP · done ${P.quests.completed(q.kind)}`);
      r.button.classList.toggle('disabled', !q.done);
    }
  }

  private refreshUpgrades(): void {
    const s = this.s;
    const P = s.progress;
    for (const id of SPIRIT_UPGRADE_IDS) {
      const r = this.upgrades.get(id)!;
      const U = P.upgrades;
      const lv = U.level(id);
      const max = U.max(id);
      setText(r.value, Number.isFinite(max) ? `Lv ${lv} / ${max}` : `Lv ${lv}`);
      const fmt = (level: number): string => {
        const k = U.scale(id, level);
        if (id === 'storage') return `storage ${pct(k)}`;
        if (id === 'regen') return `health regen ${pct(k)}`;
        if (id === 'dashCooldown') return `dash cooldown ${(s.t.Dash.CooldownSeconds * k).toFixed(2)} s`;
        if (id === 'eyes') return level >= 1 ? `sees ${eyesRange(level, SPIRIT_EYES).toFixed(0)} m` : 'locked';
        return `re-forms in ${(s.t.Body.ReformSeconds * k).toFixed(0)} s`;
      };
      const cost = U.cost(id);
      setText(r.note, cost === null ? `${fmt(lv)} · fully upgraded` : `${fmt(lv)} → ${fmt(lv + 1)}`);
      setText(r.button, cost === null ? 'Max' : `Buy · ${cost}`);
      r.button.classList.toggle('disabled', !!P.upgradeBlock(id));
    }
  }
}
