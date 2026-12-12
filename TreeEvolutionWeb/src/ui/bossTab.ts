// The Bosses tab of the monster screen (ui/monsterScreen.ts; user 2026-12-06): every tamed boss as a panel —
// the area it rules (or none), its focus, its crew (count, the next new member), the stock waiting for a
// courier and the courier. Give it an area (only one whose wild boss is dead or tamed and that no other boss
// rules), take it away, set the focus, or show its crew. The logic: game/bossRule.ts. Every number is shown.
import type { BossFocus, BossFocusDef } from '../data/bossRuleTypes';
import type { Interactable } from '../game/interactable';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface BossView {
  it: Interactable;
  name: string;
  level: number;
  health: number;
  maxHealth: number;
  /** Name of the area it rules, or ''. */
  area: string;
  focus: BossFocus;
  crew: number;
  /** Infinity = no cap. */
  maxCrew: number;
  /** Play seconds until a new crew member (Infinity: none coming). */
  crewIn: number;
  /** "Nutrients 3.2 · Water 1.0" ('' = empty) and its total. */
  stock: string;
  stockTotal: number;
  /** What the courier is doing ('' = none out). */
  courier: string;
}

export interface BossTabHost {
  bosses(): BossView[];
  focuses: BossFocusDef[];
  /** Areas it could be given: '' or why not. */
  areas(boss: Interactable): { id: string; name: string; why: string }[];
  assign(boss: Interactable, areaId: string): string;
  unassign(boss: Interactable): void;
  setFocus(boss: Interactable, f: BossFocus): void;
  showCrew(boss: Interactable): void;
  portrait(it: Interactable): string;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const clock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

interface Panel {
  root: HTMLElement;
  img: HTMLImageElement;
  name: HTMLElement;
  hp: HTMLElement;
  rule: HTMLElement;
  crew: HTMLElement;
  stock: HTMLElement;
  courier: HTMLElement;
  controls: HTMLElement;
  sig: string;
}

export class BossTab {
  readonly element: HTMLElement;
  private empty: HTMLElement;
  private list: HTMLElement;
  private panels = new Map<number, Panel>();
  private picking: number | null = null; // boss whose area list is open
  private message = '';
  private messageFor = -1;

  constructor(
    parent: HTMLElement,
    private h: BossTabHost,
  ) {
    this.element = el('div', 'bt', parent);
    this.element.id = 'boss-tab';
    this.empty = el('div', 'ms-empty', this.element, 'No tamed bosses yet: beat a boss and spare it, then win its trust (or let the Spirit Servant keep its body)');
    this.list = el('div', 'bt-list', this.element);
  }

  /** Back to the plain view (the screen opened again). */
  reset(): void {
    this.picking = null;
    this.message = '';
    this.messageFor = -1;
  }

  render(): void {
    const views = this.h.bosses();
    this.empty.style.display = views.length ? 'none' : '';
    const keep = new Set(views.map((v) => v.it.index));
    for (const [i, p] of this.panels) {
      if (!keep.has(i)) {
        p.root.remove();
        this.panels.delete(i);
      }
    }
    for (const v of views) {
      const p = this.panels.get(v.it.index) ?? this.makePanel(v.it);
      this.list.appendChild(p.root);
      this.fill(p, v);
    }
  }

  private makePanel(it: Interactable): Panel {
    const root = el('div', 'bt-panel');
    root.dataset.boss = String(it.index);
    const top = el('div', 'bt-top', root);
    const img = document.createElement('img');
    img.className = 'ms-pic';
    img.alt = '';
    const url = this.h.portrait(it);
    if (url) img.src = url;
    else img.style.visibility = 'hidden';
    top.appendChild(img);
    const info = el('div', 'ms-body', top);
    const name = el('div', 'ms-name', info);
    const hp = el('div', 'ms-line', info);
    const rule = el('div', 'ms-line bt-rule', info);
    const crew = el('div', 'ms-line', info);
    const stock = el('div', 'ms-line', info);
    const courier = el('div', 'ms-line', info);
    const controls = el('div', 'bt-controls', root);
    const p = { root, img, name, hp, rule, crew, stock, courier, controls, sig: '' };
    this.panels.set(it.index, p);
    return p;
  }

  private fill(p: Panel, v: BossView): void {
    setText(p.name, `${v.name} · Lv ${v.level}`);
    setText(p.hp, `Health ${fmt(v.health)} / ${fmt(v.maxHealth)}`);
    setText(p.rule, v.area ? `Rules ${v.area}` : 'Rules no area');
    setText(p.crew, `Crew ${v.crew}${Number.isFinite(v.maxCrew) ? ` / ${v.maxCrew}` : ''}${v.area ? (Number.isFinite(v.crewIn) ? ` · next in ${clock(v.crewIn)}` : v.crew >= v.maxCrew ? ' · full' : ' · no room for more') : ''}`);
    setText(p.stock, `Stock ${fmt(v.stockTotal)}${v.stock ? ` · ${v.stock}` : ''}`);
    setText(p.courier, v.courier || 'No courier out');
    const areas = this.picking === v.it.index ? this.h.areas(v.it) : [];
    const msg = this.messageFor === v.it.index ? this.message : '';
    const sig = `${v.area}#${v.focus}#${this.picking === v.it.index}#${areas.map((a) => a.id + a.why).join('|')}#${msg}`;
    if (sig === p.sig) return;
    p.sig = sig;
    this.controls(p, v, areas, msg);
  }

  // Rebuilt only when what it shows changes: a rebuild between pointerdown and pointerup would drop a tap.
  private controls(p: Panel, v: BossView, areas: { id: string; name: string; why: string }[], msg: string): void {
    const c = p.controls;
    c.replaceChildren();
    if (msg) el('div', 'ms-msg warn-text', c, msg);
    const focus = el('div', 'bt-focus', c);
    el('div', 'bt-label', focus, 'Focus');
    for (const f of this.h.focuses) {
      const b = el('button', `pill bt-f${f.Id === v.focus ? ' on' : ''}`, focus, f.Label);
      b.dataset.focus = f.Id;
      onTap(b, () => {
        this.h.setFocus(v.it, f.Id);
        this.say(v.it, '');
      });
    }
    el('div', 'bt-detail', c, this.h.focuses.find((f) => f.Id === v.focus)?.Detail ?? '');
    const row = el('div', 'bt-row', c);
    const pick = el('button', `pill${this.picking === v.it.index ? ' on' : ''}`, row, v.area ? 'Move to another area' : 'Give it an area');
    pick.dataset.act = 'pick';
    onTap(pick, () => {
      this.picking = this.picking === v.it.index ? null : v.it.index;
      this.say(v.it, '');
    });
    if (v.area) {
      const leave = el('button', 'pill', row, 'Leave the area');
      leave.dataset.act = 'leave';
      onTap(leave, () => {
        this.h.unassign(v.it);
        this.say(v.it, '');
      });
    }
    const crew = el('button', 'pill', row, `See crew (${v.crew})`);
    crew.dataset.act = 'crew';
    onTap(crew, () => this.h.showCrew(v.it));
    if (!areas.length) return;
    const grid = el('div', 'ms-actions bt-areas', c);
    for (const a of areas) {
      const b = el('button', `ms-act${a.why ? ' unavailable' : ''}`, grid);
      b.dataset.area = a.id;
      b.appendChild(createIcon('View', 36));
      const txt = el('div', 'ms-act-text', b);
      el('div', 'ms-act-label', txt, a.name);
      el('div', 'ms-act-detail', txt, a.why || 'Free: no wild boss, no ruler');
      onTap(b, () => {
        if (a.why) return this.say(v.it, a.why);
        const why = this.h.assign(v.it, a.id);
        if (!why) this.picking = null;
        this.say(v.it, why);
      });
    }
  }

  private say(it: Interactable, text: string): void {
    this.message = text;
    this.messageFor = it.index;
    this.render();
  }
}
