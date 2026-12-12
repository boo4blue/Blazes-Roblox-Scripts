// Friend skill tree menu: a friend's own full-screen sheet (opened from the Skill Tree button on its card,
// not one of the tree's tabs). Header: name, level, unspent points, Auto, Reset, close. Six stat cells with
// their value and a + button. One column per ability: the ability (unlock early or rank up) with its two
// branch nodes below it, joined by lines. Every number is shown. Rules live in creatureSkillTree.ts.
import type { AbilityDef, SkillNodeDef, SkillTreeTuning, StatDef } from '../data/beastTypes';
import type { CreatureAbilities } from '../game/creatureAbilities';
import type { CreatureEnergy } from '../game/creatureEnergy';
import type { CreatureSkillTree, SpendKey } from '../game/creatureSkillTree';
import type { Interactable } from '../game/interactable';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';

export interface SkillMenuHandlers {
  tree: CreatureSkillTree;
  abilities: CreatureAbilities;
  energy: CreatureEnergy;
  name(it: Interactable): string;
  /** Life Essence the tree holds. */
  essence(): number;
  /** Reset: refunds every point; returns the message to show. */
  reset(it: Interactable): string;
  /** Still a friend in creature form (the menu closes otherwise). */
  valid(it: Interactable): boolean;
  changed(): void;
  /** Points were spent on `it` (visual effects). */
  spent?(it: Interactable): void;
  opened(): void;
  closed(): void;
}

interface Buy {
  key: SpendKey;
  root: HTMLElement;
  value: HTMLElement;
  info: HTMLElement;
  plus: HTMLButtonElement;
}

/** Fills a tuning text template: {v}, {v2}, {p} (= v as a percent). */
export function fillValueText(text: string, v: number, v2 = 0): string {
  const f = (n: number) => String(Math.round(n * 100) / 100);
  return text.replace('{v2}', f(v2)).replace('{v}', f(v)).replace('{p}', f(v * 100));
}

export class CreatureSkillMenu {
  readonly element: HTMLElement;
  private title: HTMLElement;
  private pointsEl: HTMLElement;
  private autoBtn: HTMLButtonElement;
  private resetBtn: HTMLButtonElement;
  private line: HTMLElement;
  private statsGrid: HTMLElement;
  private skillsRow: HTMLElement;
  private buys: Buy[] = [];
  private it: Interactable | null = null;
  private message = '';
  isOpen = false;

  constructor(
    parent: HTMLElement,
    private t: SkillTreeTuning,
    private h: SkillMenuHandlers,
  ) {
    this.element = el('div', 'hit modal', parent);
    this.element.id = 'skilltree';
    const backdrop = el('div', 'backdrop', this.element);
    onTap(backdrop, () => this.close());
    const panel = el('div', 'panel', this.element);
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerup', (e) => e.stopPropagation());

    const header = el('div', 's-header', panel);
    header.appendChild(createIcon('Analyze', 52));
    this.title = el('div', 's-title', header);
    this.pointsEl = el('div', 'sk-points', header);
    this.autoBtn = el('button', 'pill sk-auto', header);
    onTap(this.autoBtn, () => this.toggleAuto());
    this.resetBtn = el('button', 'pill sk-reset', header);
    onTap(this.resetBtn, () => this.doReset());
    const close = el('button', 'round', header);
    close.style.width = close.style.height = '96px';
    close.setAttribute('aria-label', 'Close skill tree');
    close.appendChild(createIcon('Close', 40));
    onTap(close, () => this.close());

    this.line = el('div', 's-note sk-line', panel);
    el('div', 'st-section', panel, 'Stats');
    this.statsGrid = el('div', 'sk-stats', panel);
    el('div', 'st-section', panel, 'Skills');
    this.skillsRow = el('div', 'sk-skills', panel);
  }

  get creature(): Interactable | null {
    return this.isOpen ? this.it : null;
  }

  open(it: Interactable): void {
    this.it = it;
    this.message = '';
    this.build(it);
    this.update();
    if (this.isOpen) return;
    this.isOpen = true;
    this.element.classList.add('open');
    this.h.opened();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.it = null;
    this.element.classList.remove('open');
    this.h.closed();
  }

  // ---- building (per creature: the columns depend on its species)

  private build(it: Interactable): void {
    this.buys = [];
    this.statsGrid.replaceChildren();
    this.skillsRow.replaceChildren();
    for (const s of this.t.Stats) this.statCell(s);
    for (const def of this.h.abilities.list(it)) {
      const col = el('div', 'sk-col', this.skillsRow);
      col.dataset.ability = def.Id;
      this.buyCell(col, 'sk-main', def.DisplayName, def.Icon, `rank:${def.Id}`);
      const nodes = this.h.tree.nodesOf(def.Id);
      el('div', 'sk-wires', col);
      const row = el('div', 'sk-nodes', col);
      for (const n of nodes) this.buyCell(row, 'sk-node', n.DisplayName, def.Icon, `node:${n.Id}`);
    }
  }

  private statCell(s: StatDef): void {
    this.buyCell(this.statsGrid, 'sk-stat', s.DisplayName, s.Icon, `stat:${s.Id}`);
  }

  private buyCell(parent: HTMLElement, cls: string, label: string, icon: StatDef['Icon'], key: SpendKey): void {
    const root = el('div', `sk-cell ${cls}`, parent);
    root.dataset.key = key;
    const top = el('div', 'sk-top', root);
    top.appendChild(createIcon(icon, 36));
    el('div', 'sk-name', top, label);
    const value = el('div', 'sk-value', top);
    const info = el('div', 'sk-info', root);
    const plus = el('button', 'round sk-plus', root, '+');
    plus.setAttribute('aria-label', `Spend a point on ${label}`);
    const b: Buy = { key, root, value, info, plus };
    onTap(plus, () => this.buy(b));
    this.buys.push(b);
  }

  // ---- actions

  private buy(b: Buy): void {
    const it = this.it;
    if (!it) return;
    // A locked ability's + buys the early unlock.
    const key = this.effectiveKey(it, b.key);
    const why = this.h.tree.block(it, key);
    if (why) this.message = why;
    else {
      const cost = this.h.tree.cost(it, key);
      this.h.tree.spend(it, key);
      this.h.spent?.(it);
      this.message = `${this.label(it, key)} · −${cost} point${cost === 1 ? '' : 's'}`;
      this.h.changed();
    }
    this.update();
  }

  private toggleAuto(): void {
    const it = this.it;
    if (!it) return;
    const on = !this.h.tree.isAuto(it);
    this.h.tree.setAuto(it, on);
    this.message = on ? 'Auto: it spends its points by itself' : 'Auto off: you spend its points';
    this.h.changed();
    this.update();
  }

  private doReset(): void {
    const it = this.it;
    if (!it) return;
    this.message = this.h.reset(it);
    this.h.changed();
    this.update();
  }

  private effectiveKey(it: Interactable, key: SpendKey): SpendKey {
    const [kind, id] = key.split(':');
    if (kind !== 'rank') return key;
    const def = this.h.abilities.def(id as AbilityDef['Id']);
    return this.h.abilities.isUnlocked(it, def) ? key : `unlock:${id}`;
  }

  private label(it: Interactable, key: SpendKey): string {
    const [kind, id] = key.split(':');
    if (kind === 'stat') return `${this.h.tree.stat(id as StatDef['Id']).DisplayName} ${this.h.tree.statText(it, id as StatDef['Id'])}`;
    if (kind === 'node') return `Learned ${this.h.tree.node(id)?.DisplayName ?? id}`;
    const def = this.h.abilities.def(id as AbilityDef['Id']);
    if (kind === 'unlock') return `Unlocked ${def.DisplayName} early`;
    return `${def.DisplayName} rank ${this.h.abilities.rank(it, def.Id)}`;
  }

  // ---- texts (cheap: call every frame while open)

  update(): void {
    const it = this.it;
    if (!this.isOpen || !it) return;
    if (!this.h.valid(it)) {
      this.close();
      return;
    }
    const tree = this.h.tree;
    const pts = tree.points(it);
    setText(this.title, this.h.name(it));
    setText(this.pointsEl, `Points ${pts} · spent ${tree.spent(it)} / ${tree.earned(it)}`);
    this.pointsEl.classList.toggle('has', pts > 0);
    const auto = tree.isAuto(it);
    setText(this.autoBtn, `Auto: ${auto ? 'On' : 'Off'}`);
    this.autoBtn.classList.toggle('on', auto);
    const canReset = tree.spent(it) > 0 && this.h.essence() + 1e-9 >= this.t.ResetEssence;
    setText(this.resetBtn, `Reset · ${this.t.ResetEssence} Essence`);
    this.resetBtn.classList.toggle('disabled', !canReset);
    setText(this.line, this.message || `Lv ${it.getLevel()} · ${this.t.PointsPerLevel} point per level above 1${auto ? ' · Auto spends by its species' : ''}`);
    for (const b of this.buys) this.updateBuy(it, b);
  }

  private updateBuy(it: Interactable, b: Buy): void {
    const tree = this.h.tree;
    const [kind, id] = b.key.split(':');
    const key = this.effectiveKey(it, b.key);
    const why = tree.block(it, key);
    let value = '';
    let info = '';
    let done = false;
    let locked = false;
    if (kind === 'stat') {
      const s = tree.stat(id as StatDef['Id']);
      value = `${tree.statText(it, s.Id)} (${tree.statPoints(it, s.Id)})`;
      info = `${this.statNow(it, s)} · ${s.Percent ? `+${Math.round(s.PerPoint * 100)}%` : `+${s.PerPoint}`} per point`;
    } else if (kind === 'rank') {
      const def = this.h.abilities.def(id as AbilityDef['Id']);
      if (!this.h.abilities.isUnlocked(it, def)) {
        locked = true;
        const c = tree.earlyCost(def);
        value = `Lv ${def.UnlockLevel}`;
        info = c > 0 ? `Locked · unlock now for ${c} points` : `Unlocks at Lv ${def.UnlockLevel}`;
      } else {
        const r = this.h.abilities.rank(it, def.Id);
        const maxRank = this.t.MaxRank ?? Infinity;
        value = Number.isFinite(maxRank) ? `Rank ${r} / ${maxRank}` : `Rank ${r}`;
        done = r >= maxRank;
        info = this.abilityNumbers(it, def);
      }
    } else {
      const n = tree.node(id) as SkillNodeDef;
      const has = tree.hasNode(it, n.Id);
      done = has;
      const def = this.h.abilities.def(n.Ability);
      locked = !has && (!this.h.abilities.isUnlocked(it, def) || this.h.abilities.rank(it, n.Ability) < n.NeedRank);
      value = has ? 'Learned' : `${n.Cost} pts`;
      info = `${fillValueText(n.ValueText, n.Value, n.Value2)} · ${n.Description}${has ? '' : ` · needs rank ${n.NeedRank}`}`;
    }
    setText(b.value, value);
    setText(b.info, info);
    b.root.classList.toggle('done', done);
    b.root.classList.toggle('locked', locked && !done);
    b.plus.classList.toggle('disabled', !!why);
    b.plus.style.visibility = done ? 'hidden' : '';
  }

  /** A stat's value now (after its points). */
  private statNow(it: Interactable, s: StatDef): string {
    const st = it.stats();
    if (s.Id === 'health') return `${(st?.maxHealth ?? 0).toFixed(1)} max`;
    if (s.Id === 'defense') return `blocks ${Math.round((st?.defense ?? 0) * 100)}%`;
    if (s.Id === 'speed') return `speed ×${(st?.speed ?? 1).toFixed(2)}`;
    if (s.Id === 'attack') return `damage ×${this.h.tree.scale(it, 'attack').toFixed(2)}`;
    if (s.Id === 'stamina') return `${this.h.energy.maxStamina(it).toFixed(1)} max`;
    return `${this.h.energy.maxMana(it).toFixed(1)} max`;
  }

  private abilityNumbers(it: Interactable, def: AbilityDef): string {
    const a = this.h.abilities;
    const tpl = this.t.PowerText[def.Id];
    const c = a.cost(it, def);
    const cost = [c.stamina > 0 ? `${c.stamina.toFixed(1)} Sta` : '', c.mana > 0 ? `${c.mana.toFixed(1)} Mana` : ''].filter(Boolean).join(' + ');
    const parts = [tpl ? fillValueText(tpl, a.power(it, def)) : '', def.Seconds > 0 ? `${a.seconds(it, def).toFixed(1)} s` : '', cost];
    return parts.filter(Boolean).join(' · ');
  }
}
