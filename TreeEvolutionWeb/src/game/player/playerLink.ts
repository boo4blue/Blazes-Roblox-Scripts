// Playing as a human: the control link between the shared control mode (possessionMode.ts: joystick, camera,
// action buttons) and the player's own human (a HumanCharacter, the same rules as the villager).
// Strike and Throw Stone come from humanState; Pick Up (phase B) from playerItems.ts when a dropped item is near.
// The Return button means "switch back to the tree" (app: role.choose('tree')).
import type { HumanSkillId, HumanTuning } from '../../data/humanTypes';
import type { PlayerTuning } from '../../data/playerTypes';
import type { HumanCharacter } from '../human/humanState';
import type { PossessAction } from '../possession';
import { PICK_UP, type PlayerItems } from './playerItems';

const SKILL = 'skill:';
/** The skills the player's human has in phase A (gather is wired in phase B). */
const PHASE_A_SKILLS: readonly HumanSkillId[] = ['strike', 'throw_stone'];

export class PlayerLink {
  constructor(
    private t: HumanTuning,
    private p: PlayerTuning,
    readonly me: HumanCharacter,
    private items: PlayerItems | null = null,
  ) {}

  get active(): boolean {
    return this.me.controlled;
  }

  begin(): string {
    if (!this.me.present) return 'You have no body yet';
    this.me.controlled = true;
    this.me.goal = null;
    this.me.setMove(0, 0);
    return '';
  }

  end(): void {
    this.me.controlled = false;
    this.me.setMove(0, 0);
  }

  /** World time, each frame: the joystick direction in world space (length 0..1). */
  steer(x: number, z: number): void {
    this.me.setMove(x, z);
  }

  actions(): PossessAction[] {
    const skills = PHASE_A_SKILLS.map((id): PossessAction => {
      const s = this.me.skill(id);
      const why = this.me.skillBlock(id);
      return { id: SKILL + id, label: s.Name, detail: why || this.me.skillDetail(id), icon: s.Icon, enabled: !why };
    });
    return [...(this.items?.actions() ?? []), ...skills];
  }

  act(id: string): string {
    if (id === PICK_UP && this.items) return this.items.pickUp();
    if (!id.startsWith(SKILL)) return '';
    const sk = id.slice(SKILL.length) as HumanSkillId;
    if (!PHASE_A_SKILLS.includes(sk)) return '';
    return this.me.useSkill(sk);
  }

  status(): { title: string; line: string; warn: string } {
    const m = this.me;
    const max = m.maxHealth();
    const line = `Lv ${m.level} · ${m.xp.toFixed(0)} / ${this.t.Level.XpPerLevel} XP · Health ${m.health.toFixed(0)} / ${max.toFixed(0)}`;
    return { title: m.name, line, warn: m.health < max * this.p.LowHealthWarnFraction ? 'Badly hurt' : '' };
  }
}
