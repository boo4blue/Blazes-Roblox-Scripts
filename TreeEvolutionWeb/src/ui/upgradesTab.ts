// "Upgrades" tab of the Tree Status sheet (user 2026-12-06): a drawn tree (ui/treePicture.ts) and a list of its
// parts. Tapping a part — on the drawing or in the list — lights it on the drawing and opens that part's upgrades
// (level, "now → next" numbers, cost, Upgrade button) with a Back button to the whole tree. Which upgrades a part
// opens: data/treePartsTuning.json (an upgrade on no part is listed under the Trunk).
import type { DataStore } from '../data/dataStore';
import { TREE_PARTS, partOf, type TreePartDef, type TreePartId } from '../data/treePartsTypes';
import type { UpgradeDef } from '../data/types';
import type { TreeContext } from '../game/actionEvaluator';
import { formatPoints } from '../game/creatureStats';
import { el, onTap, setText } from './dom';
import { createIcon } from './icons';
import { TreePicture } from './treePicture';
import { upgradeEffectText } from './upgradeText';

interface UpgradeRow {
  def: UpgradeDef;
  part: TreePartId;
  root: HTMLElement;
  level: HTMLElement;
  effect: HTMLElement;
  buy: HTMLButtonElement;
}

interface PartButton {
  def: TreePartDef;
  root: HTMLElement;
  sub: HTMLElement;
}

export class UpgradesTab {
  readonly element: HTMLElement;
  private points: HTMLElement;
  private picture: TreePicture;
  private pictureBox: HTMLElement;
  private partList: HTMLElement;
  private partView: HTMLElement;
  private partTitle: HTMLElement;
  private partDesc: HTMLElement;
  private parts: PartButton[] = [];
  private rows: UpgradeRow[] = [];
  /** The open part (null = the whole tree). */
  part: TreePartId | null = null;

  constructor(
    parent: HTMLElement,
    private data: DataStore,
    private tree: () => TreeContext,
    private buy: (id: string) => void,
  ) {
    this.element = el('div', 'st-body up-body', parent);
    const info = el('div', 'st-info', this.element);
    const line = el('div', 'st-line', info);
    el('div', 'st-key', line, 'Evolution');
    this.points = el('div', 'st-val', line);
    const wrap = el('div', 'tp-wrap', this.element);
    this.pictureBox = el('div', 'tp-picture', wrap);
    const defs = TREE_PARTS.Parts;
    this.picture = new TreePicture(this.pictureBox, { vines: defs.some((p) => p.Id === 'vines'), onTap: (id) => this.open(id) });
    const side = el('div', 'tp-side', wrap);

    // Whole tree: one button per part.
    this.partList = el('div', 'tp-parts', side);
    el('div', 'st-section', this.partList, 'Tap a part of your tree');
    for (const def of defs) {
      const b = el('button', 'pill tp-part-btn', this.partList);
      b.dataset.part = def.Id;
      el('div', 'tp-part-name', b, def.Name);
      const sub = el('div', 'tp-part-sub', b);
      onTap(b, () => this.open(def.Id));
      this.parts.push({ def, root: b, sub });
    }

    // One part: its upgrades and Back.
    this.partView = el('div', 'tp-partview', side);
    const head = el('div', 'tp-head', this.partView);
    const back = el('button', 'pill tp-back', head, '‹ Back');
    back.dataset.back = '1';
    onTap(back, () => this.open(null));
    this.partTitle = el('div', 'tp-title', head);
    this.partDesc = el('div', 'st-effect st-wrap', this.partView);
    const all = tree().upgrades.defs;
    for (const def of all) {
      const row = el('div', 'st-row', this.partView);
      row.dataset.row = def.Id;
      const icon = createIcon(def.Icon, 52);
      icon.style.color = 'var(--accent)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid);
      el('span', '', title, def.DisplayName);
      const level = el('span', 'st-level', title);
      const effect = el('div', 'st-effect st-wrap', mid);
      const btn = el('button', 'pill st-buy', row) as HTMLButtonElement;
      btn.dataset.upgrade = def.Id;
      onTap(btn, () => this.buy(def.Id));
      this.rows.push({ def, part: partOf(def.Id) ?? 'trunk', root: row, level, effect, buy: btn });
    }
    this.open(null);
  }

  /** Opens a part's upgrades (null: back to the whole tree). */
  open(id: TreePartId | null): void {
    this.part = id;
    this.picture.select(id);
    this.element.classList.toggle('part-open', id !== null);
    this.partList.style.display = id ? 'none' : '';
    this.partView.style.display = id ? '' : 'none';
    if (id) {
      const def = TREE_PARTS.Parts.find((p) => p.Id === id)!;
      setText(this.partTitle, def.Name);
      setText(this.partDesc, def.Description);
      // Listed in the part's order.
      const order = def.Upgrades;
      for (const r of this.rows) r.root.style.display = r.part === id ? '' : 'none';
      const rows = this.rows.filter((r) => r.part === id).sort((a, b) => order.indexOf(a.def.Id) - order.indexOf(b.def.Id));
      for (const r of rows) this.partView.appendChild(r.root);
    }
    this.element.scrollTop = 0;
    this.refresh();
  }

  refresh(): void {
    const tree = this.tree();
    const up = tree.upgrades;
    setText(this.points, formatPoints(tree.evolution.points));
    for (const p of this.parts) {
      const mine = this.rows.filter((r) => r.part === p.def.Id);
      const levels = mine.reduce((s, r) => s + up.level(r.def.Id), 0);
      const ready = mine.some((r) => up.canBuy(r.def.Id, tree.evolution));
      setText(p.sub, mine.length ? `${mine.length} upgrade${mine.length === 1 ? '' : 's'} · ${levels} level${levels === 1 ? '' : 's'}` : 'No upgrades yet');
      p.root.classList.toggle('ready', ready);
    }
    if (!this.part) return;
    for (const r of this.rows) {
      if (r.part !== this.part) continue;
      const lv = up.level(r.def.Id);
      const maxed = up.isMaxed(r.def.Id);
      const max = up.maxLevel(r.def.Id);
      setText(r.level, Number.isFinite(max) ? `Lv ${lv}/${max}` : `Lv ${lv}`);
      setText(r.effect, upgradeEffectText(this.data, tree, r.def, maxed));
      setText(r.buy, maxed ? 'Max' : `Upgrade ${formatPoints(up.nextCost(r.def.Id))}`);
      const can = up.canBuy(r.def.Id, tree.evolution);
      r.buy.classList.toggle('disabled', !can);
      r.buy.setAttribute('aria-disabled', String(!can));
    }
  }
}
