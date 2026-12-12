// "Evolution" tab of the Tree Status sheet (Advanced Tree Evolution): the tree's species and its
// effects, the open species pick (with benefits, drawbacks, cost, requirements), the map of the six
// evolution paths (chosen / revealed / hidden with progress / coming later) and the rare materials.
// Every value is shown as a number. Part 5: it lives in the evolution screen (ui/evolutionScreen.ts);
// tapping a species or mutation row (not its button) reports it so the screen can try it on.
import { COUNTER_NAMES, SPECIES, type MaterialId, type PerkId, type SpeciesDef, type SpeciesEffect, type SpeciesSkillDef } from '../data/speciesTypes';
import type { IconName, UpgradeEffect } from '../data/types';
import { formatPoints } from '../game/creatureStats';
import type { EvolutionMaterials } from '../game/evolutionMaterials';
import type { PlayRecord } from '../game/playRecord';
import type { SpeciesOption, TreeSpecies } from '../game/species';
import { el, onTap, setText } from './dom';
import { MutationList } from './mutationList';
import type { TreeMutations } from '../game/mutations';
import { createIcon } from './icons';

const PATH_ICONS: Record<string, IconName> = { spirit: 'Mana', predator: 'Attack', worldroot: 'ConnectRoot', sacred: 'Plant', abyssal: 'Absorb', elemental: 'Crystal' };
const MATERIAL_ICONS: Record<MaterialId, IconName> = { AncientSeed: 'Seed', SpiritCore: 'Mana', BeastCore: 'Animal', ElementalShard: 'Crystal', AbyssalFragment: 'Rock' };
const MATERIAL_SOURCES: Record<MaterialId, string> = { AncientSeed: '', SpiritCore: 'Mana from crystals', BeastCore: '', ElementalShard: 'Mana from surface crystals', AbyssalFragment: 'Nutrients from decay' };

const signed = (v: number, digits = 0) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;
const pct = (v: number) => `${signed(v * 100)}%`;

/** One effect as short text, e.g. "Mana regen +60%". */
export function speciesEffectText(e: SpeciesEffect): string {
  const v = e.Value;
  const map: Record<UpgradeEffect, string> = {
    RootReach: `Root reach ${pct(v)}`,
    AttackDamage: `Attack ${signed(v, 2)}`,
    EnergyRegen: `Nature Energy regen ${pct(v)}`,
    ManaRegen: `Mana regen ${pct(v)}`,
    Capacity: `Storage ${signed(v)} each`,
    BranchTips: `Branch tips ${signed(v)}`,
    RootTips: `Root tips ${signed(v)}`,
    BranchGrowSpeed: `Branch growth ${pct(v)}`,
    ParalyseSeconds: `Paralyse ${signed(v, 1)} s`,
    DrainBonus: `Wrap / Impale drain ${pct(v)}`,
    DrainMana: `Mana from draining ${signed(v, 1)}/s`,
    TaprootDepth: `Taproot absorb ${pct(v)}/m deep`,
    TaprootHealth: `Taproot health ${pct(v)}`,
    LimbRegen: `Limb healing ${pct(v)}`,
    RecoverInPlace: v > 0 ? 'Withered limbs recover in place' : 'Withered limbs no longer recover in place',
    Ironbark: `Ironbark ${pct(v)}`,
    SpiritField: `Verdant Aura ${signed(v)} level`,
    SeedNurture: `Seed Nurture ${signed(v)} level`,
    BranchReach: `Branch length ${pct(v)}`,
    LeafDensity: `Leaves per metre ${pct(v)}`,
    SplitChildren: `Sub-branches per split ${signed(v)}`,
    VineCount: `Vines ${signed(v)}`,
    VineReach: `Vine length ${pct(v)}`,
    RootGrowSpeed: `Root growth ${pct(v)}`,
    VineGrowSpeed: `Vine growth ${pct(v)}`,
    RootDepth: `Root depth +${v.toFixed(0)} m`,
    GripStrength: `Grip strength ${pct(v)}`,
  };
  return map[e.Effect];
}

/** A species-only perk as short text, e.g. "Beast Cores +1 per Tier 1+ kill". */
export function speciesPerkText(id: PerkId, v: number): string {
  const map: Record<PerkId, string> = {
    BondTrust: `Trust ${signed(v)} per feeding / fruit`,
    FriendHeal: `Aura heals friends ${pct(v)}`,
    FruitGrowth: `Fruit ripens ${pct(v)} faster`,
    BeastCores: `Beast Cores ${signed(v)} per Tier 1+ kill`,
    SenseRange: `Sensory branch range ${pct(v)}`,
  };
  return map[id];
}

const trim = (v: number) => String(Math.round(v * 100) / 100);

/** A species skill with its numbers at `power`, e.g. "Thorn Barrage: 0.75 damage to up to 6 wild creatures within 8 m · 12 Energy · 20 s cooldown". */
export function speciesSkillText(d: SpeciesSkillDef, power: number): string {
  const parts: string[] = [];
  if (d.Damage > 0) parts.push(`${trim(d.Damage * power)} damage to up to ${d.MaxTargets} wild creatures`);
  if (d.ParalyseSeconds > 0) parts.push(`stuns ${trim(d.ParalyseSeconds)} s`);
  if (d.FriendHealFraction > 0) parts.push(`friends heal ${Math.round(d.FriendHealFraction * power * 100)}%`);
  if (d.LimbHealFraction > 0) parts.push(`roots and branches heal ${Math.round(d.LimbHealFraction * power * 100)}%`);
  const res = d.CostResource === 'NatureEnergy' ? 'Energy' : d.CostResource;
  return `${d.Name}${power !== 1 ? ` (power ×${trim(power)})` : ''}: ${parts.join(', ')} within ${d.RadiusMetres} m · ${d.Cost} ${res} · ${d.CooldownSeconds} s cooldown`;
}

/** Benefits / drawbacks lines for effects and perks (species and mutations). */
export function effectLines(parent: HTMLElement, effects: SpeciesEffect[], perks?: Partial<Record<PerkId, number>>): void {
  const p = Object.entries(perks ?? {}) as [PerkId, number][];
  const good = [...effects.filter((e) => e.Value > 0).map(speciesEffectText), ...p.filter(([, v]) => v > 0).map(([k, v]) => speciesPerkText(k, v))];
  const bad = [...effects.filter((e) => e.Value < 0).map(speciesEffectText), ...p.filter(([, v]) => v < 0).map(([k, v]) => speciesPerkText(k, v))];
  if (good.length) el('div', 'st-effect st-wrap', parent, `Benefits: ${good.join(' · ')}`);
  if (bad.length) el('div', 'st-effect st-wrap warn', parent, `Drawbacks: ${bad.join(' · ')}`);
}

export interface EvolutionTabSource {
  species: TreeSpecies;
  materials: EvolutionMaterials;
  record: PlayRecord;
  mutations: TreeMutations;
  tier(): number;
  points(): number;
}

/** What a tapped row asks to try on. */
export type PreviewRequest = { species: string } | { mutation: string };

export class EvolutionTab {
  readonly element: HTMLElement;
  private current: HTMLElement;
  private pickHead: HTMLElement;
  private pickList: HTMLElement;
  private nextNote: HTMLElement;
  private pathList: HTMLElement;
  private materialList: HTMLElement;
  private shown = '';
  private view: 'species' | 'mutations' = 'species';
  private speciesView: HTMLElement;
  private mutationList: MutationList;
  private viewButtons = new Map<'species' | 'mutations', HTMLButtonElement>();

  private previewing = '';

  constructor(
    parent: HTMLElement,
    private src: EvolutionTabSource,
    private choose: (id: string) => void,
    take: (id: string) => void,
    private preview?: (r: PreviewRequest) => void,
  ) {
    this.element = el('div', 'st-body', parent);
    this.element.id = 'evolution-tab';
    const seg = el('div', 'seg evo-seg', this.element);
    for (const [id, label] of [['species', 'Species'], ['mutations', 'Mutations']] as const) {
      const b = el('button', '', seg, label) as HTMLButtonElement;
      b.dataset.view = id;
      onTap(b, () => this.setView(id));
      this.viewButtons.set(id, b);
    }
    const sv = el('div', '', this.element);
    this.speciesView = sv;
    el('div', 'st-section', sv, 'Your species');
    this.current = el('div', '', sv);
    this.pickHead = el('div', 'st-section', sv);
    this.pickList = el('div', '', sv);
    this.nextNote = el('div', 's-note', sv);
    el('div', 'st-section', sv, 'Evolution paths');
    this.pathList = el('div', '', sv);
    el('div', 'st-section', sv, 'Materials');
    this.materialList = el('div', '', sv);
    this.mutationList = new MutationList(this.element, src, take, preview ? (id) => preview({ mutation: id }) : undefined);
    this.setView('species');
  }

  setView(v: 'species' | 'mutations'): void {
    this.view = v;
    this.speciesView.style.display = v === 'species' ? '' : 'none';
    this.mutationList.element.style.display = v === 'mutations' ? '' : 'none';
    for (const [id, b] of this.viewButtons) b.classList.toggle('on', id === v);
    this.element.scrollTop = 0;
    this.refresh();
  }

  private effects(parent: HTMLElement, def: SpeciesDef): void {
    for (const g of def.Skills ?? []) el('div', 'st-effect st-wrap', parent, `Skill — ${speciesSkillText(SPECIES.Skills.find((k) => k.Id === g.Id)!, g.Power)}`);
    effectLines(parent, def.Effects, def.Perks);
  }

  private costText(o: SpeciesOption): string {
    const m = this.src.materials;
    const parts: string[] = [];
    if (o.evolution > 0) parts.push(`${formatPoints(o.evolution)} Evolution (have ${formatPoints(this.src.points())})`);
    for (const [id, n] of Object.entries(o.materials)) {
      const name = SPECIES.Materials.find((x) => x.Id === id)!.Name;
      parts.push(`${n} ${name} (have ${m.get(id as MaterialId)})`);
    }
    return `Cost: ${parts.join(' · ') || 'free'}${o.revealed ? '' : ` — path not revealed: ×${SPECIES.UnrevealedCostScale} price`}`;
  }

  private optionRow(o: SpeciesOption): void {
    const row = el('div', 'st-row st-skill', this.pickList);
    row.dataset.species = o.def.Id;
    if (this.preview) {
      row.classList.add('evo-try');
      onTap(row, () => this.preview!({ species: o.def.Id }));
    }
    const icon = createIcon(PATH_ICONS[o.def.Path] ?? 'Plant', 52);
    icon.style.color = o.locked ? 'var(--text-disabled)' : 'var(--accent)';
    row.appendChild(icon);
    const mid = el('div', 'st-mid', row);
    const title = el('div', 'st-title', mid, o.def.Name);
    const paths = o.def.HybridWith ? `${o.path.Name} + ${this.src.species.path(o.def.HybridWith).Name} hybrid` : `${o.path.Name} path`;
    el('span', 'st-level', title, paths);
    el('div', 'st-effect st-wrap', mid, o.def.Description);
    this.effects(mid, o.def);
    if (o.locked) {
      el('div', 'st-effect st-wrap warn', mid, o.locked);
      return;
    }
    el('div', `st-effect st-wrap${o.affordable ? '' : ' warn'}`, mid, this.costText(o));
    const b = el('button', 'pill st-buy', row, 'Evolve');
    if (!o.affordable) {
      b.classList.add('disabled');
      b.setAttribute('aria-disabled', 'true');
    }
    onTap(b, () => this.choose(o.def.Id));
  }

  /** Marks the row being tried on ('species:id' / 'mutation:id', or '' for none). */
  setPreviewing(key: string): void {
    this.previewing = key;
    this.markPreviewing();
  }

  private markPreviewing(): void {
    for (const r of this.element.querySelectorAll<HTMLElement>('.evo-try')) {
      const k = r.dataset.species ? `species:${r.dataset.species}` : `mutation:${r.dataset.mutation}`;
      r.classList.toggle('previewing', k === this.previewing);
    }
  }

  refresh(): void {
    this.refreshView();
    this.markPreviewing();
  }

  private refreshView(): void {
    if (this.view === 'mutations') {
      this.mutationList.refresh();
      return;
    }
    const s = this.src.species;
    const tier = this.src.tier();
    const pending = s.pending(tier);
    const options = pending ? s.options() : [];
    const m = this.src.materials;
    const key = [
      tier,
      s.toSave().picks.join(','),
      pending,
      options.map((o) => `${o.def.Id}:${o.locked}:${o.revealed}:${o.affordable}`).join(','),
      formatPoints(this.src.points()),
      JSON.stringify(m.toSave()),
      JSON.stringify(this.src.record.toSave()),
    ].join('|');
    if (key === this.shown) return;
    this.shown = key;

    // Current species
    this.current.replaceChildren();
    if (!s.chosen.length) {
      const line = el('div', 'st-line st-line-tall', this.current);
      el('div', 'st-wrap', line, tier >= 1 ? 'No species yet — choose one below.' : 'A young sapling with no species yet. The Tier 1 breakthrough lets you choose an evolution path.');
    }
    for (const def of s.chosen) {
      const row = el('div', 'st-row st-skill', this.current);
      const icon = createIcon(PATH_ICONS[def.Path] ?? 'Plant', 52);
      icon.style.color = 'var(--accent)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid, def.Name);
      el('span', 'st-level', title, `Stage ${def.Stage} · ${s.path(def.Path).Name}${def.HybridWith ? ` + ${s.path(def.HybridWith).Name}` : ''}`);
      this.effects(mid, def);
    }

    // Open pick
    this.pickHead.style.display = pending ? '' : 'none';
    setText(this.pickHead, `Tier ${tier} breakthrough — choose your ${s.chosen.length ? 'advanced form' : 'species'}`);
    this.pickList.replaceChildren();
    for (const o of options) this.optionRow(o);
    const stage = s.chosen.length;
    let note = '';
    if (pending) note = 'Your next breakthrough waits until you choose. Paths you have not revealed yet cost more.';
    else if (stage < 2) note = `Your next species pick comes with the Tier ${stage + 1} breakthrough.`;
    else note = 'Your species is complete for this life. Rebirth lets the next life choose again.';
    setText(this.nextNote, note);

    // Path map
    this.pathList.replaceChildren();
    const main = s.mainPath?.Id;
    for (const p of SPECIES.Paths) {
      const row = el('div', 'st-row st-skill', this.pathList);
      row.dataset.path = p.Id;
      const icon = createIcon(PATH_ICONS[p.Id] ?? 'Plant', 52);
      icon.style.color = p.Enabled ? 'var(--accent)' : 'var(--text-disabled)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid, p.Name);
      const revealed = s.pathRevealed(p);
      const status = !p.Enabled ? 'Coming later' : main === p.Id ? 'Your path' : revealed ? 'Revealed' : 'Hidden';
      el('span', 'st-level', title, status);
      el('div', 'st-effect st-wrap', mid, p.Theme);
      const chain = SPECIES.Species.filter((x) => x.Path === p.Id && !x.HybridWith).sort((a, b) => a.Stage - b.Stage).map((x) => x.Name);
      const hybrids = SPECIES.Species.filter((x) => x.HybridWith && (x.Path === p.Id || x.HybridWith === p.Id)).map((x) => x.Name);
      el('div', 'st-effect st-wrap', mid, `${chain.join(' → ')}${hybrids.length ? ` · hybrid: ${hybrids.join(', ')}` : ''}`);
      if (p.Enabled) {
        const progress = p.Reveal.map((r) => `${COUNTER_NAMES[r.Counter]} ${Math.floor(Math.min(this.src.record.get(r.Counter), r.At))} / ${r.At}`);
        el('div', `st-effect st-wrap${revealed ? '' : ' warn'}`, mid, `Reveal: ${progress.join(' · ')}`);
      }
    }

    // Materials
    this.materialList.replaceChildren();
    for (const d of SPECIES.Materials) {
      const row = el('div', 'st-row st-skill', this.materialList);
      row.dataset.material = d.Id;
      const icon = createIcon(MATERIAL_ICONS[d.Id], 52);
      icon.style.color = 'var(--accent)';
      row.appendChild(icon);
      const mid = el('div', 'st-mid', row);
      const title = el('div', 'st-title', mid, d.Name);
      el('span', 'st-level', title, String(m.get(d.Id)));
      el('div', 'st-effect st-wrap', mid, d.Description);
      const per = m.per(d.Id);
      if (per !== null) el('div', 'st-effect st-wrap', mid, `Next: ${Math.floor(m.progress(d.Id))} / ${per} ${MATERIAL_SOURCES[d.Id]}`);
    }
  }
}
