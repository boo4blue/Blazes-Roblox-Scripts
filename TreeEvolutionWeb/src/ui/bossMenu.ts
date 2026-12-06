// Open world step C part 4c: the area boss choice. When a reigning boss is beaten (held at
// Boss.FloorFraction of its health), or the spirit / tree is way stronger than it, and it is within
// Boss.MenuReach of the spirit, the tree's possessed body or the camera, a card offers: Possess (the Spirit
// Servant goes in; it becomes her servant after the boss's tame days), Tame (the tree, way stronger only),
// Spare (it recovers, keeps its reign and starts to trust the tree: Life Essence / fruit can then tame it)
// and Kill (its followers become tames). Rules: game/bossChoice.ts.
import type { AreaLifeTuning } from '../data/areaLifeTypes';
import { bossOptions, type BossOptions, type ChooserFacts } from '../game/bossChoice';
import { bossTameDays } from '../game/areaBosses';
import type { Interactable } from '../game/interactable';
import { TapActionCard, type TapCardAction } from './tapActionCard';

export interface BossMenuHost {
  /** Reigning bosses (alive, wild). */
  bosses(): Interactable[];
  where(it: Interactable): { x: number; z: number } | null;
  /** Points the player acts from: the spirit, the tree's possessed body, the camera. */
  actors(): { x: number; z: number }[];
  followers(it: Interactable): number;
  /** Play seconds until it gains a level (Infinity: no more growth). */
  levelUpIn(it: Interactable): number;
  /** Play seconds until it gains a follower (Infinity: at the cap or no room). */
  followerIn(it: Interactable): number;
  /** World days until it comes to the base, and how: a raid, a gift, a war raid (Infinity: it will not, for now). */
  raidIn(it: Interactable): { days: number; kind: 'raid' | 'gift' | 'war' };
  name(it: Interactable): string;
  chooser(): ChooserFacts;
  possess(it: Interactable): string; // '' = done, otherwise why not
  tame(it: Interactable): void;
  /** Returns the trust line after sparing ("trust 1/7"). */
  spare(it: Interactable): string;
  kill(it: Interactable): number;
  notify(text: string): void;
}

export class BossMenu {
  readonly card: TapActionCard;
  private boss: Interactable | null = null;
  private dismissed: Interactable | null = null;

  constructor(
    parent: HTMLElement,
    private t: AreaLifeTuning,
    private h: BossMenuHost,
  ) {
    this.card = new TapActionCard(parent, { pick: (id) => this.pick(id), close: () => this.close() }, 'bossmenu');
  }

  get current(): Interactable | null {
    return this.boss;
  }

  /** The nearest reigning boss within reach that something can be done with, and its options. */
  private find(): { it: Interactable; o: BossOptions; d: number } | null {
    let best: { it: Interactable; o: BossOptions; d: number } | null = null;
    const actors = this.h.actors();
    const c = this.h.chooser();
    for (const it of this.h.bosses()) {
      const p = this.h.where(it);
      if (!p) continue;
      const d = Math.min(...actors.map((a) => Math.hypot(a.x - p.x, a.z - p.z)));
      if (!(d <= this.t.Boss.MenuReach) || (best && best.d <= d)) continue;
      const o = bossOptions(this.t, { level: it.getLevel(), health: it.getHealth(), maxHealth: it.maxHealth(), followers: this.h.followers(it), distance: d }, c);
      if (o.beaten || !o.possess || !o.tame) best = { it, o, d };
    }
    return best;
  }

  /** Called every panel refresh: opens, updates or closes the card. */
  refresh(): void {
    const f = this.find();
    if (this.dismissed && f?.it !== this.dismissed) this.dismissed = null; // a new boss (or none): may open again
    if (!f || f.it === this.dismissed) {
      if (this.card.isOpen) this.card.close();
      this.boss = null;
      return;
    }
    this.boss = f.it;
    const it = f.it;
    const n = this.h.followers(it);
    const days = bossTameDays(this.t.Tame, it.getLevel(), n);
    const hp = `${it.getHealth().toFixed(1)} / ${it.maxHealth().toFixed(1)}`;
    const up = this.h.levelUpIn(it);
    const grow = Number.isFinite(up) ? ` · next Lv in ${Math.floor(up / 60)}:${String(Math.floor(up % 60)).padStart(2, '0')}` : '';
    const fin = this.h.followerIn(it);
    const spawn = Number.isFinite(fin) ? ` · +1 in ${Math.floor(fin / 60)}:${String(Math.floor(fin % 60)).padStart(2, '0')}` : '';
    const raid = this.h.raidIn(it);
    const verb = raid.kind === 'gift' ? 'sends you a gift' : raid.kind === 'war' ? 'at war · raids your tree' : 'raids your tree';
    const raidText = Number.isFinite(raid.days) ? ` · ${verb} in ${raid.days.toFixed(1)} days` : raid.kind === 'war' ? ' · at war' : '';
    const line = `Lv ${it.getLevel()}${grow}${raidText} · Health ${hp} (${Math.round((100 * it.getHealth()) / Math.max(1e-9, it.maxHealth()))}%) · ${n} / ${this.t.Boss.MaxFollowers} follower${n === 1 ? '' : 's'}${spawn} · ${f.d.toFixed(1)} m`;
    const actions: TapCardAction[] = [
      { id: 'possess', label: 'Possess', detail: f.o.possess || `Spirit Servant · her servant after ${days.toFixed(1)} days inside`, icon: 'Influence', enabled: !f.o.possess },
      { id: 'tame', label: 'Tame', detail: f.o.tame || `The tree is way stronger · ${n} follower${n === 1 ? '' : 's'} join too`, icon: 'Animal', enabled: !f.o.tame },
      { id: 'spare', label: 'Spare', detail: f.o.spare || `Let it go · it heals and trusts you a little (+${this.t.Tame.SpareTrust}), then tame it with essence`, icon: 'Protect', enabled: !f.o.spare },
      { id: 'kill', label: 'Kill', detail: f.o.kill || `End its reign · its ${n} follower${n === 1 ? '' : 's'} become your tames`, icon: 'Attack', enabled: !f.o.kill },
    ];
    const title = `${this.h.name(it)}${f.o.beaten ? ' · beaten' : ''}`;
    if (this.card.isOpen) this.card.render(line, actions, '');
    else this.card.open(title, line, actions, '');
  }

  private pick(id: string): void {
    const it = this.boss;
    if (!it) return;
    const name = this.h.name(it);
    if (id === 'possess') {
      const why = this.h.possess(it);
      if (why) return this.h.notify(why);
    } else if (id === 'tame') this.h.tame(it);
    else if (id === 'spare') {
      const trust = this.h.spare(it);
      this.h.notify(`You spare the ${name} · ${trust} · feed it Life Essence or fruit to tame it`);
    } else if (id === 'kill') {
      const n = this.h.kill(it);
      this.h.notify(`The ${name} falls · ${n} follower${n === 1 ? '' : 's'} join the tree`);
    } else return;
    this.dismissed = id === 'spare' ? it : null;
    this.card.close();
    this.boss = null;
  }

  private close(): void {
    this.dismissed = this.boss;
    this.card.close();
    this.boss = null;
  }
}
