// What a ruling boss and its crew do on autopilot (game/bossRule.ts holds who rules where). The creature AI
// (world/creature.ts) asks task() before the monster orders; an order of its own beats the autopilot.
//  - every crew member and the boss attack wild creatures within Guard.Radius of themselves;
//  - hunting: crew members also chase wild creatures inside the area within Hunt.Radius, up to their level
//    + Hunt.LevelMargin; each kill adds a haul to the boss's stock;
//  - defend: crew members also attack wild creatures inside the area within Defend.Radius of their post;
//  - the courier walks the stock to the trunk, then back to its post;
//  - otherwise the boss keeps within Leash of its seat and each member within Leash of its post (they wander
//    round it). Kills pay the tree Evolution and the killer XP as an order's kill does (quietly: no toast).
import type { Area } from '../world/terrain/areas';
import { areaDistance } from '../world/terrain/areas';
import type { BossRule, Rule } from './bossRule';
import type { Interactable } from './interactable';
import type { OrderTask } from './monsterOrders';

export interface CrewAiHost {
  /** Living creatures (prey and foes among them). */
  creatures(): Interactable[];
  /** It may attack c: c is wild and can be reached (monsterOrders.targetBlock). */
  canAttack(it: Interactable, c: Interactable): boolean;
  /** One strike with the order's damage and pay (no toast); true when c died. */
  strike(it: Interactable, c: Interactable, st: { nextStrike: number }): boolean;
  /** m from c's centre a striker stands. */
  reachOf(c: Interactable): number;
  /** m: this much past reach still counts as close (Orders.ArriveReach). */
  arriveReach: number;
  hasOrder(it: Interactable): boolean;
  area(id: string): Area | undefined;
  trunk(): { x: number; z: number };
  /** World seconds. */
  now(): number;
}

interface Mind {
  foe: number;
  look: number; // world time it looks for a target again
  nextStrike: number;
}

export class BossCrewAi {
  private minds = new Map<number, Mind>();

  constructor(
    private rule: BossRule,
    private host: CrewAiHost,
  ) {}

  private mind(it: Interactable): Mind {
    let m = this.minds.get(it.index);
    if (!m) this.minds.set(it.index, (m = { foe: -1, look: 0, nextStrike: 0 }));
    return m;
  }

  /** The autopilot's task for a ruling boss or a crew member at (x, z), or null (not one, or nothing to do). */
  task(it: Interactable, x: number, z: number): OrderTask | null {
    if (!it.isCreatureForm() || this.host.hasOrder(it)) return null;
    const own = this.rule.rule(it);
    if (own) {
      if (!own.area || !own.seat) return null;
      return this.fight(it, it, own, x, z, true) ?? this.leash(own.seat, x, z);
    }
    const boss = this.rule.bossOf(it);
    if (!boss) return null;
    const r = this.rule.rule(boss)!;
    if (r.courier?.index === it.index) return this.courierTask(boss, r, it);
    if (!r.area) return null;
    const post = r.posts.get(it.index);
    return this.fight(it, boss, r, x, z, false) ?? (post ? this.leash(post, x, z) : null);
  }

  private leash(p: { x: number; z: number }, x: number, z: number): OrderTask | null {
    const t = this.rule.t;
    if (Math.hypot(x - p.x, z - p.z) <= t.Leash) return null;
    return { x: p.x, z: p.z, reach: t.Courier.BackReach, act: () => false };
  }

  private courierTask(boss: Interactable, r: Rule, it: Interactable): OrderTask | null {
    const t = this.rule.t.Courier;
    if (r.courier!.phase === 'go') {
      const tr = this.host.trunk();
      return { x: tr.x, z: tr.z, reach: t.Reach, act: () => (this.rule.arrive(boss), false) };
    }
    const post = r.posts.get(it.index);
    if (!post) {
      this.rule.back(boss);
      return null;
    }
    return { x: post.x, z: post.z, reach: t.BackReach, act: () => (this.rule.back(boss), false) };
  }

  /** Would it go for c now? */
  private wants(it: Interactable, r: Rule, c: Interactable, x: number, z: number, isBoss: boolean, area: Area | undefined): number {
    const t = this.rule.t;
    const d = c.horizontalDistanceFrom(x, z);
    if (d <= t.Guard.Radius) return d;
    if (isBoss || !area) return Infinity;
    const [cx, , cz] = c.origin();
    if (areaDistance(area, cx, cz) > 1) return Infinity;
    if (r.focus === 'hunt' && d <= t.Hunt.Radius && c.getLevel() <= it.getLevel() + t.Hunt.LevelMargin) return d;
    const post = r.posts.get(it.index);
    if (r.focus === 'defend' && post && c.horizontalDistanceFrom(post.x, post.z) <= t.Defend.Radius) return d;
    return Infinity;
  }

  private fight(it: Interactable, boss: Interactable, r: Rule, x: number, z: number, isBoss: boolean): OrderTask | null {
    const m = this.mind(it);
    const area = r.area ? this.host.area(r.area) : undefined;
    let foe = m.foe >= 0 ? this.host.creatures().find((c) => c.index === m.foe) : undefined;
    if (foe && (!this.host.canAttack(it, foe) || this.wants(it, r, foe, x, z, isBoss, area) === Infinity)) foe = undefined;
    if (!foe && this.host.now() >= m.look) {
      m.look = this.host.now() + this.rule.t.ThinkSeconds;
      let best = Infinity;
      for (const c of this.host.creatures()) {
        if (c === it || !this.host.canAttack(it, c)) continue;
        const d = this.wants(it, r, c, x, z, isBoss, area);
        if (d < best) {
          best = d;
          foe = c;
        }
      }
    }
    m.foe = foe ? foe.index : -1;
    if (!foe) return null;
    const f = foe;
    const [fx, , fz] = f.origin();
    const reach = this.host.reachOf(f);
    return {
      x: fx,
      z: fz,
      reach,
      act: (_dt, cx, cz) => {
        if (!f.isAvailable() || !this.host.canAttack(it, f)) {
          m.foe = -1;
          return false;
        }
        if (f.horizontalDistanceFrom(cx, cz) > reach + this.host.arriveReach) return false;
        const lv = f.getLevel();
        if (!this.host.strike(it, f, m)) return true;
        m.foe = -1;
        if (!isBoss && r.focus === 'hunt') this.rule.addHaul(boss, lv);
        return false;
      },
    };
  }

  /** It left the game's view of the world (died, moved off a crew): forget its target. */
  forget(it: Interactable): void {
    this.minds.delete(it.index);
  }
}
