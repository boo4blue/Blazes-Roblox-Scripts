// Who the player is right now: the tree or a human (main menu, settings "Switch"). One save holds both.
// The human's gender is picked the first time you become one and kept (GameSave.role).
import type { Gender } from '../data/playerTypes';

export type Role = 'tree' | 'human';

export interface RoleSave {
  role: Role;
  gender: Gender | null;
}

export class RoleState {
  role: Role = 'tree';
  gender: Gender | null = null;
  /** Called after the role changed (app: enter / leave human control). */
  onChange: ((role: Role) => void) | null = null;

  /** Becomes the tree, or a human (gender needed the first time; later calls may leave it out). '' or why not. */
  choose(role: Role, gender?: Gender): string {
    if (role === 'human') {
      const g = gender ?? this.gender;
      if (!g) return 'Pick man or woman first';
      this.gender = g;
    }
    const changed = role !== this.role;
    this.role = role;
    if (changed) this.onChange?.(role);
    return '';
  }

  toSave(): RoleSave {
    return { role: this.role, gender: this.gender };
  }

  restore(s: RoleSave | undefined): void {
    if (!s) return;
    this.gender = s.gender === 'male' || s.gender === 'female' ? s.gender : null;
    this.role = s.role === 'human' && this.gender ? 'human' : 'tree';
  }
}
