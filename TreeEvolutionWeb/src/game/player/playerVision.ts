// HUD Vision for the player human (phase B): picks the creature or villager under a tap or in the middle of the
// screen, measures how far it is, builds its side menu (vision/visionTargets.ts) and runs the menu's buttons.
// State (target, tab, minimized) lives in vision/hudVision.ts; ui/visionMenu.ts draws it.
import * as THREE from 'three';
import type { HumanTuning } from '../../data/humanTypes';
import { HUMAN_SKILL_IDS, type HumanSkillId } from '../../data/humanTypes';
import type { VisionTuning } from '../../data/itemTypes';
import type { HumanHost } from '../human/humanHost';
import type { HumanCharacter } from '../human/humanState';
import type { Interactable } from '../interactable';
import { pickAtScreen } from '../selection';
import { HudVision, type VisionRef } from '../vision/hudVision';
import { creatureView, talkTab, villagerView, type SkillLine, type VisionButton, type VisionView } from '../vision/visionTargets';

/** The player's skills that can be aimed at a creature from its menu. */
const AIMED: readonly HumanSkillId[] = ['strike', 'throw_stone'];
const SKILL = 'skill:';
const GIFT = 'gift:';
const VILLAGER_CHEST = 1.3; // m above the feet where a villager is looked at / tapped
const PICK_SWEEP = 0.35; // m: a tap this close to a creature's outline still hits it

export interface PlayerVisionHost {
  creatures(): Interactable[];
  villager: HumanHost;
  isFriend(it: Interactable): boolean;
  abilities(it: Interactable): SkillLine[];
  tier(level: number): number;
  gifts(): VisionButton[];
  give(id: string): string;
  ground(x: number, z: number): number;
}

export class PlayerVision {
  readonly state: HudVision;
  /** Which Talk line the villager is on (-1 = not talked yet). */
  talkIndex = -1;
  private v3 = new THREE.Vector3();

  constructor(
    private v: VisionTuning,
    private human: HumanTuning,
    private me: HumanCharacter,
    private h: PlayerVisionHost,
  ) {
    this.state = new HudVision(v);
  }

  private creature(index: number): Interactable | null {
    return this.h.creatures().find((c) => c.index === index) ?? null;
  }

  private villagerHere(): boolean {
    return this.h.villager.character.present;
  }

  /** m from the player to a target; null when it is gone. */
  distanceOf(r: VisionRef): number | null {
    if (!this.me.present) return null;
    if (r.kind === 'villager') {
      const c = this.h.villager.character;
      return c.present ? Math.hypot(c.x - this.me.x, c.z - this.me.z) : null;
    }
    const it = this.creature(r.index);
    if (!it) return null;
    const [x, , z] = it.focusPoint();
    return Math.hypot(x - this.me.x, z - this.me.z);
  }

  /** The world point the menu sits beside (top of the target). */
  anchor(r: VisionRef, out: THREE.Vector3): THREE.Vector3 | null {
    if (r.kind === 'villager') {
      const c = this.h.villager.character;
      return c.present ? out.set(c.x, this.h.ground(c.x, c.z) + VILLAGER_CHEST + 0.4, c.z) : null;
    }
    const it = this.creature(r.index);
    if (!it) return null;
    const [x, y, z] = it.focusPoint();
    return out.set(x, y + it.selectRadius, z);
  }

  /** The target under a screen point (CSS px of the canvas), within MaxDistance of the player. */
  pick(camera: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number): VisionRef | null {
    if (!this.me.present) return null;
    const near = this.h.creatures().filter((c) => {
      const [cx, , cz] = c.focusPoint();
      return Math.hypot(cx - this.me.x, cz - this.me.z) <= this.v.MaxDistance;
    });
    const reach = this.v.MaxDistance + camera.position.distanceTo(this.v3.set(this.me.x, camera.position.y, this.me.z)) + 5;
    const hit = pickAtScreen(camera, x, y, w, h, near, reach, PICK_SWEEP);
    const hitDist = hit ? camera.position.distanceTo(this.v3.set(...hit.focusPoint())) : Infinity;
    if (this.villagerHere()) {
      const c = this.h.villager.character;
      const d = this.distanceOf({ kind: 'villager' });
      if (d !== null && d <= this.v.MaxDistance) {
        const p = this.v3.set(c.x, this.h.ground(c.x, c.z) + VILLAGER_CHEST, c.z);
        const camD = camera.position.distanceTo(p);
        p.project(camera);
        const sx = (p.x * 0.5 + 0.5) * w;
        const sy = (-p.y * 0.5 + 0.5) * h;
        if (p.z < 1 && Math.hypot(sx - x, sy - y) <= this.v.LookRadius * h && camD < hitDist) return { kind: 'villager' };
      }
    }
    return hit ? { kind: 'creature', index: hit.index } : null;
  }

  /** What sits nearest the middle of the screen, within LookRadius × screen height (null = nothing). */
  lookedAt(camera: THREE.PerspectiveCamera, w: number, h: number): VisionRef | null {
    if (!this.me.present) return null;
    let best: VisionRef | null = null;
    let bestD = this.v.LookRadius * h;
    const test = (ref: VisionRef, p: THREE.Vector3) => {
      p.project(camera);
      if (p.z > 1) return;
      const d = Math.hypot((p.x * 0.5) * w, (p.y * 0.5) * h); // px from the centre
      if (d <= bestD) {
        bestD = d;
        best = ref;
      }
    };
    for (const c of this.h.creatures()) {
      const [x, y, z] = c.focusPoint();
      if (Math.hypot(x - this.me.x, z - this.me.z) > this.v.MaxDistance) continue;
      test({ kind: 'creature', index: c.index }, this.v3.set(x, y, z));
    }
    const vd = this.distanceOf({ kind: 'villager' });
    if (vd !== null && vd <= this.v.MaxDistance) {
      const c = this.h.villager.character;
      test({ kind: 'villager' }, this.v3.set(c.x, this.h.ground(c.x, c.z) + VILLAGER_CHEST, c.z));
    }
    return best;
  }

  /** Real time, each frame. */
  update(dt: number, worn: boolean, camera: THREE.PerspectiveCamera, w: number, h: number): void {
    const centre = worn ? this.lookedAt(camera, w, h) : null;
    this.state.update(dt, worn, centre, (r) => this.distanceOf(r));
  }

  /** The menu for the current target (null = none). */
  view(): VisionView | null {
    const r = this.state.target;
    if (!r) return null;
    const d = this.distanceOf(r) ?? 0;
    if (r.kind === 'villager') {
      const hu = this.h.villager;
      const c = hu.character;
      const joined = hu.arrival.phase === 'joined';
      const status = joined ? 'Joined the tree' : hu.arrival.phase === 'waiting' ? 'Waiting near the tree' : 'Walking to the tree';
      const st = c.stats();
      const skills = HUMAN_SKILL_IDS.map((id) => ({ name: c.skill(id).Name, detail: c.skillDetail(id) }));
      return villagerView(
        { name: c.name, status, trust: hu.arrival.trust, trustToJoin: this.human.Arrival.TrustToJoin, joined, level: c.level, health: c.health, maxHealth: st.maxHealth, distance: d, skills, quests: [] },
        joined ? [] : this.h.gifts(),
        [talkTab(c.name, this.human.Talk.Lines, this.talkIndex)],
      );
    }
    const it = this.creature(r.index)!;
    const lv = it.getLevel();
    const friend = this.h.isFriend(it);
    const angry = this.me.attackers().includes(it);
    const actions: VisionButton[] = AIMED.map((id) => {
      const s = this.me.skill(id);
      const why = friend ? 'Your friend' : this.me.skillBlock(id, it);
      return { id: SKILL + id, label: s.Name, detail: why || this.me.skillDetail(id), enabled: !why };
    });
    return creatureView(
      {
        name: it.definition?.DisplayName ?? it.id,
        level: lv,
        tier: lv > 0 ? this.h.tier(lv) : 0,
        health: it.getHealth(),
        maxHealth: it.maxHealth(),
        attitude: friend ? 'Your friend' : angry ? 'Angry at you' : 'Wild',
        distance: d,
        skills: this.h.abilities(it),
        quests: [],
      },
      actions,
    );
  }

  /** A menu button; '' on success or why not. */
  button(id: string): string {
    const r = this.state.target;
    if (!r) return '';
    if (id === 'talk:next') {
      this.talkIndex++;
      return '';
    }
    if (id.startsWith(GIFT)) return this.h.give(id.slice(GIFT.length));
    if (id.startsWith(SKILL) && r.kind === 'creature') {
      const sk = id.slice(SKILL.length) as HumanSkillId;
      const it = this.creature(r.index);
      if (!it || !AIMED.includes(sk)) return '';
      if (this.h.isFriend(it)) return 'Your friend';
      return this.me.useSkill(sk, it);
    }
    return '';
  }
}
