// "Mutations" view of the Evolution tab (Advanced Tree Evolution part 3): every mutation by category.
// Owned ones show their effects; discovered ones their effects, requirements / clash, cost (with what
// you have) and a Take button; undiscovered ones only their rarity and reveal progress. All values
// are numbers. Part 5: tapping a row reports it (onPreview) so the evolution screen can try it on.
import { MUTATION_CATEGORIES, type MutationCategory } from '../data/mutationTypes';
import { COUNTER_NAMES, SPECIES, type MaterialId } from '../data/speciesTypes';
import type { IconName } from '../data/types';
import { formatPoints } from '../game/creatureStats';
import type { EvolutionMaterials } from '../game/evolutionMaterials';
import type { MutationOption, TreeMutations } from '../game/mutations';
import type { PlayRecord } from '../game/playRecord';
import { effectLines } from './evolutionTab';
import { el, onTap } from './dom';
import { createIcon } from './icons';

const CATEGORY_ICONS: Record<MutationCategory, IconName> = { Root: 'ConnectRoot', Trunk: 'FallenTree', Branch: 'Plant', Leaf: 'NatureEnergy', Heart: 'Seed', Sensory: 'Inspect' };

export interface MutationListSource {
  mutations: TreeMutations;
  materials: EvolutionMaterials;
  record: PlayRecord;
  points(): number;
}

export class MutationList {
  readonly element: HTMLElement;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private src: MutationListSource,
    private take: (id: string) => void,
    /** Tapping a discovered mutation's row (not its Take button) tries it on (part 5). */
    private preview?: (id: string) => void,
  ) {
    this.element = el('div', '', parent);
    this.element.id = 'mutation-list';
  }

  private costText(o: MutationOption): string {
    const parts = [`${formatPoints(o.evolution)} Evolution (have ${formatPoints(this.src.points())})`];
    for (const [id, n] of Object.entries(o.materials)) {
      const name = SPECIES.Materials.find((x) => x.Id === id)!.Name;
      parts.push(`${n} ${name} (have ${this.src.materials.get(id as MaterialId)})`);
    }
    return `Cost: ${parts.join(' · ')}`;
  }

  private row(parent: HTMLElement, o: MutationOption): void {
    const d = o.def;
    const row = el('div', 'st-row st-skill', parent);
    row.dataset.mutation = d.Id;
    const icon = createIcon(CATEGORY_ICONS[d.Category], 52);
    icon.style.color = o.owned ? 'var(--accent)' : o.discovered && !o.locked ? 'var(--text)' : 'var(--text-disabled)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    if (!o.discovered) {
      const title = el('div', 'st-title', mid, `Undiscovered ${d.Rarity.toLowerCase()} mutation`);
      el('span', 'st-level', title, 'Hidden');
      const progress = d.Reveal.map((r) => `${COUNTER_NAMES[r.Counter]} ${Math.floor(Math.min(this.src.record.get(r.Counter), r.At))} / ${r.At}`);
      el('div', 'st-effect st-wrap warn', mid, `Discover: ${progress.join(' · ')}`);
      return;
    }
    if (this.preview && !o.owned) {
      row.classList.add('evo-try');
      onTap(row, () => this.preview!(d.Id));
    }
    const title = el('div', 'st-title', mid, d.Name);
    el('span', 'st-level', title, `${d.Rarity}${o.owned ? ' · Owned' : ''}`);
    el('div', 'st-effect st-wrap', mid, d.Description);
    effectLines(mid, d.Effects, d.Perks);
    if (o.owned) return;
    const needs: string[] = [];
    if (d.MinTier > 0) needs.push(`Tier ${d.MinTier}`);
    if (d.Paths.length) needs.push(`${d.Paths.map((p) => SPECIES.Paths.find((x) => x.Id === p)!.Name).join(' / ')} path`);
    if (d.Excludes.length) needs.push(`not with ${d.Excludes.map((x) => this.src.mutations.def(x)!.Name).join(', ')}`);
    if (needs.length) el('div', 'st-effect st-wrap', mid, `Requires: ${needs.join(' · ')}`);
    if (o.locked) {
      el('div', 'st-effect st-wrap warn', mid, o.locked);
      return;
    }
    el('div', `st-effect st-wrap${o.affordable ? '' : ' warn'}`, mid, this.costText(o));
    const b = el('button', 'pill st-buy', row, 'Take');
    if (!o.affordable) {
      b.classList.add('disabled');
      b.setAttribute('aria-disabled', 'true');
    }
    onTap(b, () => this.take(d.Id));
  }

  refresh(): void {
    const m = this.src.mutations;
    const options = m.options();
    const key = [
      options.map((o) => `${o.def.Id}:${o.owned}:${o.discovered}:${o.locked}:${o.affordable}:${o.evolution}`).join(','),
      formatPoints(this.src.points()),
      JSON.stringify(this.src.materials.toSave().amounts),
      JSON.stringify(this.src.record.toSave()),
    ].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.element.replaceChildren();
    const owned = options.filter((o) => o.owned).length;
    const found = options.filter((o) => o.discovered).length;
    const growth = Math.round(m.t.CostGrowthPerOwned * 100);
    el('div', 's-note', this.element, `${owned} owned · ${found} / ${options.length} discovered. No limit on how many; each mutation you own makes the next cost ${growth}% more Evolution. They last for this life.`);
    for (const c of MUTATION_CATEGORIES) {
      const list = options.filter((o) => o.def.Category === c);
      const n = list.filter((o) => o.owned).length;
      el('div', 'st-section', this.element, `${c} mutations${n ? ` — ${n} owned` : ''}`);
      // Owned first, then discovered, then hidden.
      const rank = (o: MutationOption) => (o.owned ? 0 : o.discovered ? 1 : 2);
      for (const o of [...list].sort((a, b) => rank(a) - rank(b))) this.row(this.element, o);
    }
  }
}
