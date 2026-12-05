// "Evolution" tab of the Tree Status sheet since Advanced Tree Evolution part 5: a short summary
// (species, mutations owned, picks open, the tree's size) and an "Open Evolution" button. The full
// species / mutation lists and the 3D preview live in the evolution screen (evolutionScreen.ts).
import type { TreeForm } from '../game/treeForm';
import type { TreeMutations } from '../game/mutations';
import type { TreeSpecies } from '../game/species';
import { UE_TO_M } from '../wasm/coreBridge';
import { el, onTap, setText } from './dom';

export interface EvolutionSummarySource {
  species: TreeSpecies;
  mutations: TreeMutations;
  tier(): number;
  form(): TreeForm;
}

export class EvolutionSummary {
  readonly element: HTMLElement;
  private species: HTMLElement;
  private mutations: HTMLElement;
  private picks: HTMLElement;
  private size: HTMLElement;

  constructor(parent: HTMLElement, private src: EvolutionSummarySource, open: () => void) {
    this.element = el('div', 'st-body', parent);
    this.element.id = 'evolution-summary';
    const info = el('div', 'st-info', this.element);
    const line = (key: string) => {
      const l = el('div', 'st-line st-line-tall', info);
      el('div', 'st-key', l, key);
      return el('div', 'st-val st-wrap', l);
    };
    this.species = line('Species');
    this.mutations = line('Mutations');
    this.picks = line('Picks open');
    this.size = line('Tree');
    const b = el('button', 'pill evo-open', this.element, 'Open Evolution');
    b.id = 'open-evolution';
    onTap(b, open);
    el('div', 's-note', this.element, 'Species, mutations and a 3D preview of your tree: tap any species or mutation there to see how your tree would look.');
  }

  refresh(): void {
    const s = this.src.species;
    const tier = this.src.tier();
    setText(this.species, s.chosen.length ? s.chosen.map((d) => `${d.Name} (Stage ${d.Stage})`).join(' → ') : 'None yet');
    const owned = this.src.mutations.options().filter((o) => o.owned).length;
    const affordable = this.src.mutations.affordableCount;
    setText(this.mutations, `${owned} owned · ${affordable} you can take now`);
    setText(this.picks, s.pending(tier) ? `Species pick — Tier ${tier} breakthrough` : 'None');
    const f = this.src.form();
    setText(this.size, `Height ${(f.heightCm * UE_TO_M).toFixed(2)} m · Trunk Ø ${(f.trunkRadiusCm * 2).toFixed(1)} cm · ${f.branches} branches · ${f.roots} roots`);
  }
}
