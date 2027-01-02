// Drip Essence: a branch whose tip hangs over a pond can drip Life Essence into the water (Step 5b).
// Each drip costs DripCost Life Essence and adds DripAmount to the pond; a pond has no limit.
// Shown on the branch card and in the control HUD.
import type { EssenceTuning } from '../../data/essenceTypes';
import { pondEssenceText, type EssencePond, type EssencePonds } from '../essencePond';
import type { LifeEssence } from '../lifeEssence';
import type { Limb } from './limb';
import type { LimbActionId, LimbActionResult, LimbActionView } from './limbActions';

export interface PondDripHost {
  essence: LifeEssence;
  ponds: EssencePonds;
  pondName(p: EssencePond): string;
  /** After a drip (save, quest, effects). */
  dripped?(p: EssencePond): void;
}

export class PondDripSystem {
  constructor(
    private t: EssenceTuning,
    private host: PondDripHost,
  ) {}

  /** The pond under a branch's tip, or null. */
  pondUnder(limb: Limb): EssencePond | null {
    if (limb.kind !== 'branch' || limb.sealed) return null;
    const tip = limb.tip();
    return this.host.ponds.under(tip.x, tip.z);
  }

  actions(limb: Limb): LimbActionView[] {
    const pond = this.pondUnder(limb);
    if (!pond) return [];
    const p = this.t.Pond;
    const why = limb.withered ? 'Withered - pull it back to heal' : !this.host.essence.has(p.DripCost) ? `Needs ${p.DripCost} Life Essence` : '';
    const detail = why || `${this.host.pondName(pond)} essence ${pondEssenceText(pond.essence)} · ${p.DripCost} Life Essence`;
    return [{ id: 'drip_essence', label: 'Drip Essence', detail, icon: 'Water', enabled: !why }];
  }

  run(limb: Limb, id: LimbActionId): LimbActionResult {
    const view = this.actions(limb).find((v) => v.id === id);
    if (!view) return { ok: false, message: 'The tip is not over a pond' };
    if (!view.enabled) return { ok: false, message: view.detail };
    const pond = this.pondUnder(limb)!;
    const p = this.t.Pond;
    this.host.essence.spend(p.DripCost);
    this.host.ponds.add(pond, p.DripAmount);
    this.host.dripped?.(pond);
    return { ok: true, message: `A drop of essence falls into the ${this.host.pondName(pond)} · essence ${pondEssenceText(pond.essence)}` };
  }
}
