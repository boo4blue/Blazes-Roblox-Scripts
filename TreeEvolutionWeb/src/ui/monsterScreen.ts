// The monster management screen (user, 2026-12-06): every tamed monster as a card with its picture, level,
// XP toward the next level, health, order, Auto Fight and unspent skill points. Tap a card for its actions;
// Select picks several and gives them all the same order. Opened from the "Monsters" row on the HUD.
// Orders: game/monsterOrders.ts (through the host); the list: game/monsterRoster.ts; pictures:
// world/creaturePortraits.ts. Every number is shown. The Bosses tab (ui/bossTab.ts) manages the bosses that
// rule areas; a monster's detail can move it between the tree, the Spirit Servant and a boss's crew.
import type { SimpleOrder, SpotOrder, TargetOrder } from '../game/monsterOrders';
import type { Interactable } from '../game/interactable';
import type { MonsterOwner, RosterEntry } from '../game/monsterRoster';
import type { IconName } from '../data/types';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';
import { BossTab, type BossTabHost } from './bossTab';

export interface MonsterScreenHost {
  list(): RosterEntry[];
  /** Picture of its body (data URL, '' when none). */
  portrait(it: Interactable): string;
  /** Why orders cannot be given ('' = they can). */
  commandBlock(): string;
  /** Why an order needs something that is missing ('' = fine), e.g. the spirit is not summoned. */
  orderBlock(kind: SimpleOrder): string;
  give(list: Interactable[], kind: SimpleOrder): void;
  free(list: Interactable[]): void;
  /** Closes the screen and waits for a tap on the world (a spot or a target) for all of them. */
  target(list: Interactable[], kind: SpotOrder | TargetOrder): void;
  setAutoFight(list: Interactable[], on: boolean): void;
  setSkillAuto(it: Interactable, on: boolean): void;
  openSkills(it: Interactable): void;
  /** Where it can be moved: the tree, the Spirit Servant, a ruling boss's crew ('' or why not). */
  moves(it: Interactable): { id: string; label: string; why: string }[];
  /** '' or why not. */
  move(it: Interactable, id: string): string;
  bossTab: BossTabHost;
  opened(): void;
  closed(): void;
}

type Filter = 'all' | MonsterOwner | 'bosses';
type ActionId = SimpleOrder | SpotOrder | TargetOrder | 'free' | 'autoOn' | 'autoOff';

interface ActionView {
  id: ActionId;
  label: string;
  detail: string;
  icon: IconName;
}

const ACTIONS: ActionView[] = [
  { id: 'followSpirit', label: 'Follow spirit', detail: 'Stays by the Spirit Servant', icon: 'Mana' },
  { id: 'guardSpirit', label: 'Guard spirit', detail: 'Fights what comes near her', icon: 'Protect' },
  { id: 'followMe', label: 'Follow me', detail: 'Stays by what you control', icon: 'View' },
  { id: 'assist', label: 'Attack what I attack', detail: 'Follows you, joins your fights', icon: 'Attack' },
  { id: 'guardTree', label: 'Guard tree', detail: 'Fights what comes near the trunk', icon: 'Protect' },
  { id: 'hunt', label: 'Hunt', detail: 'Hunts wild ones up to its level', icon: 'Attack' },
  { id: 'gather', label: 'Gather', detail: 'Tap something that holds resources', icon: 'Harvest' },
  { id: 'adventure', label: 'Adventure', detail: 'Away for a while, brings loot', icon: 'Seed' },
  { id: 'attack', label: 'Attack', detail: 'Tap a wild creature', icon: 'Attack' },
  { id: 'move', label: 'Go here', detail: 'Tap a spot, it waits there', icon: 'View' },
  { id: 'guard', label: 'Guard a spot', detail: 'Tap the spot to guard', icon: 'Protect' },
  { id: 'stay', label: 'Stay', detail: 'Waits where it is', icon: 'Lock' },
  { id: 'free', label: 'Free', detail: 'No order: does as it likes', icon: 'Close' },
  { id: 'autoOn', label: 'Auto Fight on', detail: 'With no order, fights wild ones nearby', icon: 'Attack' },
  { id: 'autoOff', label: 'Auto Fight off', detail: 'Fights only when ordered or attacked', icon: 'Close' },
];
const SIMPLE: readonly string[] = ['stay', 'hunt', 'adventure', 'followSpirit', 'followMe', 'guardSpirit', 'guardTree', 'assist'];
const SPOT_OR_TARGET: readonly string[] = ['move', 'guard', 'follow', 'gather', 'attack'];

const fmt = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const ownerShort = (e: RosterEntry) => (e.owner === 'tree' ? "Tree's" : e.owner === 'spirit' ? "Spirit's" : `${e.bossName}'s`);

interface Card {
  root: HTMLElement;
  img: HTMLImageElement;
  name: HTMLElement;
  sub: HTMLElement;
  xpVal: HTMLElement;
  xpFill: HTMLElement;
  hpVal: HTMLElement;
  hpFill: HTMLElement;
  order: HTMLElement;
  badges: HTMLElement;
  check: HTMLElement;
}

export class MonsterScreen {
  readonly button: HTMLElement;
  readonly element: HTMLElement;
  private rowValue: HTMLElement;
  private title: HTMLElement;
  private selectBtn: HTMLButtonElement;
  private filters = new Map<Filter, HTMLButtonElement>();
  private grid: HTMLElement;
  private empty: HTMLElement;
  private detail: HTMLElement;
  private bulk: HTMLElement;
  private bulkCount: HTMLElement;
  private bulkActions: HTMLElement;
  private cards = new Map<number, Card>();
  private filter: Filter = 'all';
  private selecting = false;
  private selected = new Set<number>();
  private shown: Interactable | null = null; // detail view
  private message = '';
  private entries: RosterEntry[] = [];
  private crewOf = -1; // 'boss' filter: only this boss's crew (-1 = every crew)
  private bossTab: BossTab;
  isOpen = false;

  constructor(
    parent: HTMLElement,
    private h: MonsterScreenHost,
  ) {
    this.button = el('button', 'panel hit', parent);
    this.button.id = 'monsters-open';
    this.button.setAttribute('aria-label', 'Tamed monsters');
    this.button.appendChild(createIcon('Animal', 40));
    const mid = el('div', 'res-mid', this.button);
    const line = el('div', 'res-line', mid);
    el('div', 'res-name', line, 'Monsters');
    this.rowValue = el('div', 'res-value', line);
    onTap(this.button, () => this.open());

    this.element = el('div', 'hit modal', parent);
    this.element.id = 'monsters';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Animal', 52));
    this.title = el('div', 's-title', header);
    this.selectBtn = el('button', 'pill ms-select', header);
    onTap(this.selectBtn, () => this.toggleSelect());
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '104px';
    close.setAttribute('aria-label', 'Close monsters');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    const filters = el('div', 'ms-filters', panel);
    for (const f of ['all', 'tree', 'spirit', 'boss', 'bosses'] as Filter[]) {
      const b = el('button', 'pill ms-filter', filters);
      b.dataset.filter = f;
      onTap(b, () => {
        this.filter = f;
        this.crewOf = -1;
        this.shown = null;
        if (f === 'bosses' && this.selecting) this.toggleSelect();
        this.render();
      });
      this.filters.set(f, b);
    }
    this.empty = el('div', 'ms-empty', panel, '');
    this.grid = el('div', 'ms-grid', panel);
    this.detail = el('div', 'ms-detail', panel);
    this.bulk = el('div', 'ms-bulk', panel);
    const bulkHead = el('div', 'ms-bulk-head', this.bulk);
    this.bulkCount = el('div', 'ms-bulk-count', bulkHead);
    const all = el('button', 'pill', bulkHead, 'Select all');
    onTap(all, () => {
      for (const e of this.visible()) this.selected.add(e.it.index);
      this.render();
    });
    const none = el('button', 'pill', bulkHead, 'Clear');
    onTap(none, () => {
      this.selected.clear();
      this.render();
    });
    this.bulkActions = el('div', 'ms-actions', this.bulk);
    this.bossTab = new BossTab(panel, {
      ...h.bossTab,
      showCrew: (boss) => {
        this.filter = 'boss';
        this.crewOf = boss.index;
        this.render();
      },
    });
  }

  /** Under the other HUD rows (same width). */
  place(x: number, y: number, w: number): void {
    this.button.style.left = `${x}px`;
    this.button.style.top = `${y}px`;
    this.button.style.width = `${w}px`;
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.shown = null;
    this.selecting = false;
    this.selected.clear();
    this.message = '';
    this.detailFor = null;
    this.bulkSig = '';
    this.crewOf = -1;
    if (this.filter === 'bosses') this.filter = 'all';
    this.bossTab.reset();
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

  /** The HUD row: shown when there is at least one tamed monster. Call every panel refresh. */
  refreshRow(count: number): void {
    this.button.style.display = count > 0 ? '' : 'none';
    setText(this.rowValue, `${count} tamed`);
  }

  /** Re-reads the list and redraws (call every Monster Screen RefreshSeconds while open). */
  refresh(): void {
    if (!this.isOpen) return;
    this.entries = this.h.list();
    for (const i of [...this.selected]) if (!this.entries.some((e) => e.it.index === i)) this.selected.delete(i);
    if (this.shown && !this.entries.some((e) => e.it === this.shown)) this.shown = null;
    this.render();
  }

  private visible(): RosterEntry[] {
    if (this.filter === 'all') return this.entries;
    if (this.filter === 'boss' && this.crewOf >= 0) return this.entries.filter((e) => e.bossIndex === this.crewOf);
    return this.entries.filter((e) => e.owner === this.filter);
  }

  private render(): void {
    const n = this.entries.length;
    const count = (o: MonsterOwner) => this.entries.filter((e) => e.owner === o).length;
    const bossesTab = this.filter === 'bosses';
    const bossViews = this.h.bossTab.bosses();
    const crewName = this.crewOf >= 0 ? bossViews.find((b) => b.it.index === this.crewOf)?.name : undefined;
    setText(this.title, bossesTab ? `Bosses · ${bossViews.length}` : crewName ? `${crewName}'s crew · ${this.visible().length}` : `Tamed Monsters · ${n}`);
    setText(this.selectBtn, this.selecting ? 'Done' : 'Select');
    this.selectBtn.classList.toggle('on', this.selecting);
    this.selectBtn.style.display = bossesTab ? 'none' : '';
    const counts: Record<Filter, number> = { all: n, tree: count('tree'), spirit: count('spirit'), boss: count('boss'), bosses: bossViews.length };
    const names: Record<Filter, string> = { all: 'All', tree: "Tree's", spirit: "Spirit's", boss: 'Crews', bosses: 'Bosses' };
    for (const [f, b] of this.filters) {
      setText(b, `${names[f]} ${counts[f]}`);
      b.classList.toggle('on', f === this.filter);
    }
    this.bossTab.element.style.display = bossesTab ? '' : 'none';
    if (bossesTab) {
      for (const x of [this.empty, this.grid, this.detail, this.bulk]) x.style.display = 'none';
      this.bossTab.render();
      return;
    }
    const list = this.visible();
    setText(this.empty, n === 0 ? 'No tamed monsters yet: feed a creature Life Essence or fruit to befriend it' : list.length === 0 ? 'None here' : '');
    this.empty.style.display = this.empty.textContent ? '' : 'none';

    const detail = this.shown && !this.selecting ? this.entries.find((e) => e.it === this.shown) : undefined;
    this.grid.style.display = detail ? 'none' : '';
    this.detail.style.display = detail ? '' : 'none';
    this.bulk.style.display = this.selecting ? '' : 'none';
    if (detail) this.renderDetail(detail);
    else this.renderGrid(list);
    if (this.selecting) this.renderBulk();
  }

  private renderGrid(list: RosterEntry[]): void {
    const keep = new Set(list.map((e) => e.it.index));
    for (const [i, c] of this.cards) {
      if (!keep.has(i)) {
        c.root.remove();
        this.cards.delete(i);
      }
    }
    for (const e of list) {
      const c = this.cards.get(e.it.index) ?? this.makeCard(e.it);
      this.grid.appendChild(c.root); // keeps the order
      this.fillCard(c, e);
    }
  }

  private makeCard(it: Interactable): Card {
    const root = el('button', 'ms-card');
    root.dataset.index = String(it.index);
    const img = document.createElement('img');
    img.className = 'ms-pic';
    img.alt = '';
    root.appendChild(img);
    const body = el('div', 'ms-body', root);
    const name = el('div', 'ms-name', body);
    const sub = el('div', 'ms-sub', body);
    const bar = (cls: string): [HTMLElement, HTMLElement] => {
      const row = el('div', `ms-bar-row ${cls}`, body);
      const val = el('div', 'ms-bar-val', row);
      const track = el('div', 'ms-bar', row);
      return [val, el('div', 'ms-bar-fill', track)];
    };
    const [xpVal, xpFill] = bar('ms-xp');
    const [hpVal, hpFill] = bar('ms-hp');
    const order = el('div', 'ms-order', body);
    const badges = el('div', 'ms-badges', body);
    const check = el('div', 'ms-check', root, '✓');
    onTap(root, () => this.tapCard(it));
    const c = { root, img, name, sub, xpVal, xpFill, hpVal, hpFill, order, badges, check };
    this.cards.set(it.index, c);
    return c;
  }

  private fillCard(c: Card, e: RosterEntry): void {
    if (!c.img.src || c.img.dataset.kind !== e.it.id) {
      const url = this.h.portrait(e.it);
      if (url) {
        c.img.src = url;
        c.img.dataset.kind = e.it.id;
      }
    }
    setText(c.name, e.name);
    setText(c.sub, `Lv ${e.level} · ${ownerShort(e)} · ${fmt(e.distance)} m`);
    setText(c.xpVal, `XP ${fmt(e.xp)} / ${fmt(e.xpNext)} · ${fmt(Math.max(0, e.xpNext - e.xp))} to Lv ${e.level + 1}`);
    c.xpFill.style.width = `${Math.min(100, (100 * e.xp) / Math.max(1e-9, e.xpNext))}%`;
    setText(c.hpVal, `HP ${fmt(e.health)} / ${fmt(e.maxHealth)}`);
    c.hpFill.style.width = `${Math.min(100, (100 * e.health) / Math.max(1e-9, e.maxHealth))}%`;
    setText(c.order, e.away ? e.order || 'Away' : e.order ? e.order.replace(/^Order: /, '') : 'No order · does as it likes');
    const badges = [e.autoFight ? 'Auto Fight' : '', e.skillPoints > 0 ? `${e.skillPoints} skill point${e.skillPoints === 1 ? '' : 's'}` : '', e.skillAuto ? 'Skills: Auto' : ''].filter(Boolean);
    setText(c.badges, badges.join(' · '));
    c.root.classList.toggle('selecting', this.selecting);
    c.root.classList.toggle('picked', this.selected.has(e.it.index));
  }

  private tapCard(it: Interactable): void {
    if (this.selecting) {
      if (this.selected.has(it.index)) this.selected.delete(it.index);
      else this.selected.add(it.index);
    } else {
      this.shown = it;
      this.message = '';
    }
    this.render();
  }

  private toggleSelect(): void {
    this.selecting = !this.selecting;
    this.selected.clear();
    this.shown = null;
    this.message = '';
    this.render();
  }

  // The detail view and the bulk bar are updated in place: rebuilding them on every refresh would drop a tap
  // that lands between its pointerdown and pointerup (ui/dom.ts onTap).
  private detailFor: Interactable | null = null;
  private dv: { name: HTMLElement; sub: HTMLElement; xp: HTMLElement; hp: HTMLElement; order: HTMLElement; state: HTMLElement; img: HTMLImageElement; skills: HTMLElement; auto: HTMLElement; msg: HTMLElement; actions: HTMLElement; moves: HTMLElement } | null = null;
  private moveSig = '';
  private detailSig = '';
  private bulkSig = '';

  private renderDetail(e: RosterEntry): void {
    if (this.detailFor !== e.it || !this.dv) {
      this.detailFor = e.it;
      this.detailSig = '';
      this.moveSig = '';
      const d = this.detail;
      d.replaceChildren();
      const top = el('div', 'ms-d-top', d);
      const back = el('button', 'pill', top, 'Back');
      onTap(back, () => {
        this.shown = null;
        this.message = '';
        this.render();
      });
      const img = document.createElement('img');
      img.className = 'ms-d-pic';
      img.alt = '';
      top.appendChild(img);
      const info = el('div', 'ms-d-info', top);
      const name = el('div', 'ms-name ms-d-name', info);
      const sub = el('div', 'ms-sub', info);
      const xp = el('div', 'ms-line', info);
      const hp = el('div', 'ms-line', info);
      const order = el('div', 'ms-line', info);
      const state = el('div', 'ms-line', info);
      const extra = el('div', 'ms-d-extra', d);
      const skills = el('button', 'pill', extra);
      onTap(skills, () => this.shown && this.h.openSkills(this.shown));
      const auto = el('button', 'pill', extra);
      onTap(auto, () => {
        const cur = this.entries.find((x) => x.it === this.shown);
        if (!cur) return;
        this.h.setSkillAuto(cur.it, !cur.skillAuto);
        this.refresh();
      });
      const msg = el('div', 'ms-msg warn-text', d);
      const actions = el('div', 'ms-actions', d);
      el('div', 'ms-move-title', d, 'Move to');
      const moves = el('div', 'ms-actions ms-moves', d);
      this.dv = { name, sub, xp, hp, order, state, img, skills, auto, msg, actions, moves };
      img.src = this.h.portrait(e.it);
    }
    const v = this.dv;
    setText(v.name, `${e.name} · Lv ${e.level}`);
    setText(v.sub, `${e.owner === 'tree' ? "The tree's monster" : e.owner === 'spirit' ? "The Spirit Servant's monster" : `In ${e.bossName}'s crew`} · ${fmt(e.distance)} m from the trunk`);
    setText(v.xp, `XP ${fmt(e.xp)} / ${fmt(e.xpNext)} · ${fmt(Math.max(0, e.xpNext - e.xp))} to Lv ${e.level + 1}`);
    setText(v.hp, `Health ${fmt(e.health)} / ${fmt(e.maxHealth)}`);
    setText(v.order, e.order || (e.away ? 'Away' : 'No order · does as it likes'));
    setText(v.state, `Auto Fight ${e.autoFight ? 'on' : 'off'} · ${e.skillPoints} unspent skill point${e.skillPoints === 1 ? '' : 's'} · skills ${e.skillAuto ? 'auto' : 'by hand'}`);
    setText(v.skills, `Skill points (${e.skillPoints})`);
    setText(v.auto, `Skills: ${e.skillAuto ? 'Auto' : 'by hand'}`);
    v.auto.classList.toggle('on', e.skillAuto);
    setText(v.msg, this.message);
    v.msg.style.display = this.message ? '' : 'none';
    const sig = this.sigFor([e.it], e);
    if (sig !== this.detailSig) {
      this.detailSig = sig;
      v.actions.replaceChildren();
      this.actionGrid(v.actions, [e.it], e);
    }
    const moves = this.h.moves(e.it);
    const msig = `${e.it.index}#${moves.map((m) => m.id + m.why).join('|')}`;
    if (msig !== this.moveSig) {
      this.moveSig = msig;
      v.moves.replaceChildren();
      for (const m of moves) {
        const b = el('button', `ms-act${m.why ? ' unavailable' : ''}`, v.moves);
        b.dataset.move = m.id;
        b.appendChild(createIcon(m.id === 'tree' ? 'Plant' : m.id === 'spirit' ? 'Mana' : 'Animal', 36));
        const txt = el('div', 'ms-act-text', b);
        el('div', 'ms-act-label', txt, m.label);
        el('div', 'ms-act-detail', txt, m.why || 'Tap to move it');
        onTap(b, () => {
          this.message = m.why || this.h.move(e.it, m.id);
          this.refresh();
        });
      }
    }
  }

  private renderBulk(): void {
    this.detailFor = null; // the detail view is rebuilt next time it opens
    const picked = this.entries.filter((e) => this.selected.has(e.it.index));
    setText(this.bulkCount, `${picked.length} selected`);
    const sig = `${this.message}#${this.sigFor(picked.map((e) => e.it), null)}`;
    if (sig === this.bulkSig) return;
    this.bulkSig = sig;
    this.bulkActions.replaceChildren();
    if (this.message) el('div', 'ms-msg warn-text', this.bulkActions, this.message);
    this.actionGrid(this.bulkActions, picked.map((e) => e.it), null);
  }

  /** What the action buttons depend on: rebuilt only when it changes. */
  private sigFor(list: Interactable[], one: RosterEntry | null): string {
    const blocks = ACTIONS.map((a) => (SIMPLE.includes(a.id) ? this.h.orderBlock(a.id as SimpleOrder) : '')).join('|');
    return `${list.map((x) => x.index).join(',')}#${this.h.commandBlock()}#${blocks}#${one ? one.autoFight : ''}`;
  }

  /** The order buttons for `list` (one monster: `one` marks its current state). */
  private actionGrid(parent: HTMLElement, list: Interactable[], one: RosterEntry | null): void {
    const block = this.h.commandBlock();
    for (const a of ACTIONS) {
      if (one && ((a.id === 'autoOn' && one.autoFight) || (a.id === 'autoOff' && !one.autoFight))) continue;
      const needsCommand = a.id !== 'autoOn' && a.id !== 'autoOff';
      const why = list.length === 0 ? 'Select monsters first' : needsCommand && block ? block : SIMPLE.includes(a.id) ? this.h.orderBlock(a.id as SimpleOrder) : '';
      const b = el('button', `ms-act${why ? ' unavailable' : ''}`, parent);
      b.dataset.act = a.id;
      b.appendChild(createIcon(a.icon, 36));
      const txt = el('div', 'ms-act-text', b);
      el('div', 'ms-act-label', txt, a.label);
      el('div', 'ms-act-detail', txt, why || a.detail);
      onTap(b, () => this.act(a, list, why));
    }
  }

  private act(a: ActionView, list: Interactable[], why: string): void {
    if (why) {
      this.message = why;
      this.render();
      return;
    }
    this.message = '';
    if (a.id === 'autoOn' || a.id === 'autoOff') this.h.setAutoFight(list, a.id === 'autoOn');
    else if (a.id === 'free') this.h.free(list);
    else if (SPOT_OR_TARGET.includes(a.id)) {
      this.close();
      this.h.target(list, a.id as SpotOrder | TargetOrder);
      return;
    } else this.h.give(list, a.id as SimpleOrder);
    if (this.selecting) {
      this.selecting = false;
      this.selected.clear();
    }
    this.refresh();
  }
}
