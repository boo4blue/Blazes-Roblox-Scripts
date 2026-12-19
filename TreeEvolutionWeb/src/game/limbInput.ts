// Control input for the limb being steered: the on-screen joystick (up grows toward where you look,
// down pulls back, left / right turns the view) and a keyboard fallback for desktop (W/S or arrows to
// grow / retract, A/D to turn, R/F or E/Q to tilt the view up / down).
import type { SteerInput } from './growth/growthSteering';

const KEY_FORWARD = ['w', 'arrowup'];
const KEY_BACK = ['s', 'arrowdown'];
const KEY_LEFT = ['a', 'arrowleft'];
const KEY_RIGHT = ['d', 'arrowright'];
const KEY_UP = ['r', 'e'];
const KEY_DOWN = ['f', 'q'];

export class LimbInput {
  private joyX = 0;
  private joyY = 0; // screen space: negative = pushed up
  private keys = new Set<string>();
  enabled = false;

  constructor(private deadzone: number) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.reset());
  }

  /** Joystick knob offset, each axis -1..1 (screen space). */
  setJoystick(x: number, y: number): void {
    this.joyX = x;
    this.joyY = y;
  }

  reset(): void {
    this.joyX = this.joyY = 0;
    this.keys.clear();
  }

  private dz(v: number): number {
    const a = Math.abs(v);
    if (a <= this.deadzone) return 0;
    return (Math.sign(v) * (a - this.deadzone)) / (1 - this.deadzone);
  }

  private key(list: string[]): boolean {
    return list.some((k) => this.keys.has(k));
  }

  steer(): SteerInput {
    if (!this.enabled) return { forward: 0, turn: 0, vertical: 0 };
    let forward = this.dz(-this.joyY);
    let turn = this.dz(this.joyX);
    let vertical = 0;
    if (this.key(KEY_FORWARD)) forward = 1;
    if (this.key(KEY_BACK)) forward = -1;
    if (this.key(KEY_LEFT)) turn = -1;
    if (this.key(KEY_RIGHT)) turn = 1;
    if (this.key(KEY_UP)) vertical = 1;
    if (this.key(KEY_DOWN)) vertical = -1;
    return { forward, turn, vertical };
  }
}
