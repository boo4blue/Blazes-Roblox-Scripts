// Spirit Servant tap card: what she can do to the creature / object the player tapped while steering
// her, from her own body or the body she holds. Each option has a reach; picking one starts a trip
// (spiritAutoMove.ts) that ends with the action. Options:
//  - a wild creature: the body's Attack and abilities (in a body), Spirit Bolt and Haunt aimed at it,
//    Possess (her own body);
//  - a friendly creature: Feed Essence, the fruit gifts and Command (as the tree's card, her reach);
//  - an object that holds resources: the tree's Collect actions, carried back (spiritCarry.ts);
//  - a pond: Drink (in a body);
//  - always: Info (the tree's normal card for it).
// Eating a tapped fruit is built by app.ts (fruit is not an Interactable). The game glue is SpiritTapHost.
import type { SpiritTapTuning } from '../data/spiritTypes';
import type { IconName } from '../data/types';
import type { AutoJob } from './spiritAutoMove';
import type { CollectOption } from './spiritCarry';
import type { Interactable } from './interactable';
import { nameOf, type SpiritServant } from './spiritServant';

export interface TapOption {
  id: string;
  label: string;
  icon: IconName;
  /** Numbers for the card (damage, cost, what she carries). */
  detail: string;
  /** '' when she can do it (distance aside), otherwise why not. */
  block: string;
  /** m from the target's edge; 0 = no trip (Info). */
  reach: number;
  job(): AutoJob | null;
}

/** A button the game offers (an ability, a fruit gift). */
export interface HostButton {
  id: string;
  label: string;
  icon: IconName;
  detail: string;
  block: string;
}

export interface SpiritTapHost {
  /** Where the target is; r = its edge radius (ponds); null when it has no place. */
  where(it: Interactable): { x: number; z: number; r: number } | null;
  isFriendly(it: Interactable): boolean;
  /** Feed Essence / fruit gifts apply to it (as on the tree's card). */
  feedable(it: Interactable): boolean;
  /** The body's strike: damage, seconds until ready, and the strike itself. */
  strikeDamage(body: Interactable, prey: Interactable): number;
  strikeWait(): number;
  strike(body: Interactable, prey: Interactable): void;
  abilities(body: Interactable): HostButton[];
  useAbility(body: Interactable, id: string): string;
  feedBlock(it: Interactable): string;
  feedDetail(it: Interactable): string;
  feed(it: Interactable): string;
  gifts(it: Interactable): HostButton[];
  give(id: string, it: Interactable): string;
  /** '' when Command can open (has the power). */
  commandBlock(): string;
  openCommand(it: Interactable): void;
  collect(it: Interactable): CollectOption[];
  /** Collects into her hands and returns the toast; the trip back is chained by the caller. */
  runCollect(o: CollectOption, it: Interactable): string;
  /** The trip back to the trunk with what she carries (null when her hands are empty). */
  carryBack(): AutoJob | null;
  /** A pond object: its essence and one sip for the body; null for anything else. */
  pond(it: Interactable): { essence: number; sip(body: Interactable, dt: number): boolean } | null;
  info(it: Interactable): void;
}

export const TAP_INFO = 'info';

export function targetName(it: Interactable): string {
  return it.isCreatureForm() ? nameOf(it) : (it.definition?.DisplayName ?? 'it');
}

export function spiritTapOptions(s: SpiritServant, T: SpiritTapTuning, h: SpiritTapHost, it: Interactable): TapOption[] {
  const out: TapOption[] = [];
  const body = s.hostIt();
  const label = `the ${targetName(it)}`;
  const where = () => (it.isAvailable() && !it.away ? h.where(it) : null);
  const job = (verb: string, reach: number, run: () => string, extra: Partial<AutoJob> = {}): AutoJob => ({ verb, label, where, reach, run, ...extra });
  const living = it.isCreatureForm() && it.isAvailable() && !it.away;
  const self = s.holds(it);

  if (living && !self && !h.isFriendly(it)) {
    if (body) {
      out.push({
        id: 'attack',
        label: 'Attack',
        icon: 'Attack',
        detail: `${h.strikeDamage(body, it).toFixed(1)} dmg`,
        block: it.untouchable?.() ? 'It cannot be hurt right now' : '',
        reach: T.AttackReach,
        job: () => job('Attack', T.AttackReach, () => (s.hostIt() === body ? (h.strike(body, it), '') : 'She left that body'), { wait: () => h.strikeWait() }),
      });
      for (const a of h.abilities(body))
        out.push({ ...a, id: `ability:${a.id}`, reach: T.AttackReach, job: () => job(a.label, T.AttackReach, () => (s.hostIt() === body ? h.useAbility(body, a.id) : 'She left that body')) });
    }
    for (const k of s.skillList()) {
      if (k.Id === 'wisp_ward') continue;
      const why = s.skillBlock(k.Id, { target: it, ignoreRange: true, ignoreCooldown: true });
      out.push({
        id: `skill:${k.Id}`,
        label: k.Name,
        icon: k.Icon,
        detail: s.skillDetail(k.Id),
        block: why,
        reach: k.Range,
        job: () => job(k.Name, k.Range, () => s.useSkill(k.Id, it), { wait: () => s.cooldown(k.Id) }),
      });
    }
  }
  if (living && !self && !body) {
    const why = s.possessBlock(it, true);
    out.push({ id: 'possess', label: 'Possess', icon: 'Animal', detail: `Take the ${nameOf(it)}`, block: why, reach: s.t.Possess.Reach, job: () => job('Possess', s.t.Possess.Reach, () => s.possess(it)) });
  }
  if (living && !self && h.feedable(it)) {
    out.push({ id: 'feed', label: 'Feed Essence', icon: 'Influence', detail: h.feedDetail(it), block: h.feedBlock(it), reach: T.SocialReach, job: () => job('Feed Essence', T.SocialReach, () => h.feed(it)) });
    for (const g of h.gifts(it)) out.push({ ...g, id: `gift:${g.id}`, reach: T.SocialReach, job: () => job(g.label, T.SocialReach, () => h.give(g.id, it)) });
  }
  if (living && !self && h.isFriendly(it))
    out.push({ id: 'command', label: 'Command', icon: 'Influence', detail: 'Stay, go, gather, attack, guard, hunt, adventure', block: h.commandBlock(), reach: T.SocialReach, job: () => job('Command', T.SocialReach, () => (h.openCommand(it), '')) });
  for (const o of h.collect(it))
    out.push({
      id: `collect:${o.action.Id}`,
      label: o.label,
      icon: o.icon,
      detail: o.detail,
      block: o.block,
      reach: T.CollectReach,
      job: () => job(o.label, T.CollectReach, () => h.runCollect(o, it), { then: () => h.carryBack() }),
    });
  const pond = h.pond(it);
  if (pond) {
    const block = !body ? 'Only in a body: her spirit body does not drink' : pond.essence > 0 ? '' : 'It holds no essence';
    out.push({
      id: 'drink',
      label: 'Drink',
      icon: 'Water',
      detail: `Essence ${pond.essence.toFixed(1)} · heals and gives XP`,
      block,
      reach: T.DrinkReach,
      job: () =>
        job('Drink', T.DrinkReach, () => '', {
          hold: (dt) => {
            const b = s.hostIt();
            return !!b && b === body && pond.sip(b, dt);
          },
        }),
    });
  }
  out.push({ id: TAP_INFO, label: 'Info', icon: 'Inspect', detail: 'Open its card', block: '', reach: 0, job: () => (h.info(it), null) });
  return out;
}
