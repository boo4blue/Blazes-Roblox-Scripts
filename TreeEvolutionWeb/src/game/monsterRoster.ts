// The tamed monsters the monster management screen lists (ui/monsterScreen.ts): every living friend of the
// tree, with whom it serves (the tree, or the Spirit Servant: a body she kept became her servant), its level,
// XP toward the next level, health, order, Auto Fight and unspent skill points. Pure: the host reads the game.
import type { Interactable } from './interactable';

export type MonsterOwner = 'tree' | 'spirit';

export interface RosterEntry {
  it: Interactable;
  name: string;
  owner: MonsterOwner;
  level: number;
  xp: number; // toward the next level
  xpNext: number; // XP one level takes
  health: number;
  maxHealth: number;
  order: string; // what it is doing ('' = no order)
  autoFight: boolean;
  skillPoints: number; // unspent
  skillAuto: boolean; // spends its own points
  away: boolean; // on an adventure
  distance: number; // m from the trunk
}

export interface RosterHost {
  /** Every object (creatures among them). */
  all(): readonly Interactable[];
  isFriendly(it: Interactable): boolean;
  /** One of the Spirit Servant's servants. */
  isServant(it: Interactable): boolean;
  /** The body the Spirit Servant is in now (listed as hers). */
  spiritBody(): Interactable | null;
  xp(it: Interactable): number;
  xpPerLevel: number;
  order(it: Interactable): string;
  autoFight(it: Interactable): boolean;
  skillPoints(it: Interactable): number;
  skillAuto(it: Interactable): boolean;
  trunk(): { x: number; z: number };
}

export function rosterEntry(h: RosterHost, it: Interactable): RosterEntry {
  const [x, , z] = it.origin();
  const tr = h.trunk();
  return {
    it,
    name: it.definition?.DisplayName ?? it.id,
    owner: h.isServant(it) || h.spiritBody() === it ? 'spirit' : 'tree',
    level: it.getLevel(),
    xp: h.xp(it),
    xpNext: h.xpPerLevel,
    health: it.getHealth(),
    maxHealth: it.maxHealth(),
    order: h.order(it),
    autoFight: h.autoFight(it),
    skillPoints: h.skillPoints(it),
    skillAuto: h.skillAuto(it),
    away: !!it.away,
    distance: Math.hypot(x - tr.x, z - tr.z),
  };
}

/** Living tamed monsters: the tree's first, then the spirit's; higher levels first, then by name. */
export function roster(h: RosterHost): RosterEntry[] {
  const list = h.all().filter((it) => it.isCreatureForm() && (it.isAvailable() || it.away) && it.getHealth() > 0 && h.isFriendly(it));
  return list
    .map((it) => rosterEntry(h, it))
    .sort((a, b) => (a.owner === b.owner ? 0 : a.owner === 'tree' ? -1 : 1) || b.level - a.level || a.name.localeCompare(b.name) || a.it.index - b.it.index);
}
