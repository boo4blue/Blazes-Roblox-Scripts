// Boss raids (web only, open world step C part 4c; user: "every 10 days an untamed or untrusted boss will send
// its monsters to attack your base area where your tree is"). Each area keeps a world-time clock that runs while
// its reigning boss neither is tamed nor trusts the tree (AreaBosses.peaceful). At 0 the boss's living followers
// show up Raid.ArriveDistance from the trunk and head for camp spots near it; while raiding they go for any friend
// within Raid.AggroRadius whatever its level (CombatHost.raider). After Raid.DurationSeconds the survivors go
// back to their area homes. A boss tamed or killed meanwhile takes its raiders with it (AreaBosses.endReign).
import type { AreaLifeTuning } from '../data/areaLifeTypes';
import type { AreaBosses } from './areaBosses';
import type { AreaPopulation } from '../world/areaLife/areaPopulation';
import type { Interactable } from './interactable';

export interface RaidHost {
  rand(): number;
  trunk(): { x: number; z: number };
  /** Dry, walkable ground a raider may stand on. */
  ok(x: number, z: number): boolean;
  daySeconds(): number;
  isFriendly(it: Interactable): boolean;
  notify(text: string): void;
}

interface Raid {
  area: string;
  left: number; // world s
  members: { index: number; home: [number, number] }[];
}

export interface RaidSave {
  raidIn: Record<string, number>;
  raids: Raid[];
}

const SPOT_TRIES = 24;

/** A spot on a ring of `radius` around (cx, cz) where `ok` holds (falls back to the ring itself). */
export function ringSpot(cx: number, cz: number, radius: number, rand: () => number, ok: (x: number, z: number) => boolean): { x: number; z: number } {
  let a = rand() * Math.PI * 2;
  for (let i = 0; i < SPOT_TRIES; i++) {
    const r = radius * (0.85 + 0.3 * rand());
    const p = { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
    if (ok(p.x, p.z)) return p;
    a = rand() * Math.PI * 2;
  }
  return { x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius };
}

export class BossRaids {
  private raidIn = new Map<string, number>();
  private raids: Raid[] = [];

  constructor(
    private t: AreaLifeTuning,
    private pop: AreaPopulation,
    private bosses: AreaBosses,
    private host: RaidHost,
  ) {}

  private every(): number {
    return this.t.Raid.EveryDays * this.host.daySeconds();
  }

  /** World seconds until the area's boss raids (Infinity: no boss, a raid on, or it trusts / is tamed). */
  nextIn(areaId: string): number {
    if (!this.angryBoss(areaId) || this.raids.some((r) => r.area === areaId)) return Infinity;
    return this.raidIn.get(areaId) ?? this.every();
  }

  /** On a raid right now. */
  raider(it: Interactable): boolean {
    return this.raids.some((r) => r.members.some((m) => m.index === it.index)) && !this.host.isFriendly(it);
  }

  get active(): readonly Raid[] {
    return this.raids;
  }

  private angryBoss(areaId: string): Interactable | null {
    const b = this.bosses.reigning(areaId)?.it;
    return b && !this.bosses.peaceful(b) ? b : null;
  }

  update(worldDt: number): void {
    for (const g of this.pop.groups) {
      const id = g.area.t.Id;
      if (this.raids.some((r) => r.area === id)) continue;
      const boss = this.angryBoss(id);
      if (!boss) continue; // the clock waits while no angry boss reigns
      const left = (this.raidIn.get(id) ?? this.every()) - worldDt;
      if (left > 0) {
        this.raidIn.set(id, left);
        continue;
      }
      this.raidIn.set(id, this.every());
      this.start(id, boss);
    }
    for (const r of [...this.raids]) {
      r.left -= worldDt;
      const living = r.members.filter((m) => this.alive(m.index));
      if (r.left <= 0 || !living.length) this.end(r);
    }
  }

  private alive(index: number): boolean {
    const it = this.pop.slot(index)?.it;
    return !!it && it.isAvailable() && it.isCreatureForm() && !this.host.isFriendly(it);
  }

  /** The raid sets out now (dev tools / tests call it too). */
  start(areaId: string, boss: Interactable): number {
    const fol = this.bosses.following(boss);
    if (!fol.length) return 0;
    const tr = this.host.trunk();
    const R = this.t.Raid;
    const members: Raid['members'] = [];
    const arrive = ringSpot(tr.x, tr.z, R.ArriveDistance, this.host.rand, this.host.ok);
    for (const f of fol) {
      const s = this.pop.slot(f.index);
      if (!s) continue;
      const h = this.pop.home(s);
      members.push({ index: f.index, home: [h.x, h.z] });
      // They arrive together on one side of the base, then each heads for its own camp spot by the tree.
      const a = ringSpot(arrive.x, arrive.z, 3, this.host.rand, this.host.ok);
      s.creature.moveHome(a.x, this.pop.homeY(s.kind, a.x, a.z), a.z); // moved, not refreshed (keeps its health)
      const camp = ringSpot(tr.x, tr.z, R.CampRadius, this.host.rand, this.host.ok);
      this.pop.setHome(s, camp.x, camp.z);
    }
    this.raids.push({ area: areaId, left: R.DurationSeconds, members });
    const slot = this.pop.slot(boss.index);
    const name = slot?.kind.BossName ?? 'A boss';
    const kind = slot?.kind.Name ?? 'creature';
    this.host.notify(`Raid! The ${name} sends ${members.length} ${kind}${members.length === 1 ? '' : 's'} against your tree`);
    return members.length;
  }

  /** The raid is over: survivors still wild go back home. */
  private end(r: Raid): void {
    this.raids = this.raids.filter((x) => x !== r);
    let back = 0;
    for (const m of r.members) {
      const s = this.pop.slot(m.index);
      if (!s || !this.alive(m.index)) continue;
      this.pop.setHome(s, m.home[0], m.home[1]);
      s.creature.moveHome(m.home[0], this.pop.homeY(s.kind, m.home[0], m.home[1]), m.home[1]);
      back++;
    }
    if (back) this.host.notify(`The raid is over · ${back} raider${back === 1 ? '' : 's'} go${back === 1 ? 'es' : ''} home`);
  }

  toSave(): RaidSave {
    const raidIn: Record<string, number> = {};
    for (const [k, v] of this.raidIn) raidIn[k] = v;
    return { raidIn, raids: this.raids.map((r) => ({ ...r, members: r.members.map((m) => ({ ...m, home: [...m.home] as [number, number] })) })) };
  }

  restore(s: RaidSave | undefined): void {
    this.raidIn.clear();
    this.raids = [];
    if (!s) return;
    for (const [k, v] of Object.entries(s.raidIn ?? {})) if (Number.isFinite(v)) this.raidIn.set(k, Math.max(0, v));
    for (const r of s.raids ?? []) {
      if (!r || typeof r.area !== 'string' || !Number.isFinite(r.left) || !Array.isArray(r.members)) continue;
      const members = r.members.filter((m) => this.pop.slot(m?.index)?.role === 'follower' && Array.isArray(m.home) && m.home.every(Number.isFinite));
      if (members.length) this.raids.push({ area: r.area, left: r.left, members });
    }
  }
}
