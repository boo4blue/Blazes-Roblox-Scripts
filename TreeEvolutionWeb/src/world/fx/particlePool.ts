// Particle simulation without three.js: a fixed-size pool of particles in flat arrays. Dead particles
// are swapped with the last live one, so the live ones are always 0..count-1 (one draw range).
// Spawning when full drops the new particles (effects never grow memory). Real time.
import { SPRITES, type ParticleRecipe } from '../../data/fxTypes';

export interface EmitOptions {
  /** Direction for 'forward' (x, y, z); defaults to +x. A unit vector keeps Speed as m/s. */
  dirX?: number;
  dirY?: number;
  dirZ?: number;
  /** Multiplies Speed (a projectile timed to reach its target). */
  speedScale?: number;
  /** Multiplies the recipe's Count (quality, size of the effect). */
  countScale?: number;
  /** Multiplies Radius (an effect sized to an ability's reach). */
  radiusScale?: number;
}

export class ParticlePool {
  count = 0;
  // Per particle, in flat arrays (index i, or 3i / 4i for vectors).
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly size0: Float32Array;
  readonly size1: Float32Array;
  readonly col0: Float32Array;
  readonly col1: Float32Array;
  readonly gravity: Float32Array;
  readonly drag: Float32Array;
  readonly rot: Float32Array;
  readonly spin: Float32Array;
  readonly orbit: Float32Array;
  readonly centre: Float32Array; // x, z of the orbit centre
  readonly cell: Float32Array;
  // Outputs for drawing (filled by update).
  readonly outColor: Float32Array; // r, g, b, a
  readonly outSize: Float32Array;

  constructor(
    readonly capacity: number,
    private fadeIn: number,
    private fadeOutFrom: number,
    private rand: () => number = Math.random,
  ) {
    const n = capacity;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.age = new Float32Array(n);
    this.life = new Float32Array(n);
    this.size0 = new Float32Array(n);
    this.size1 = new Float32Array(n);
    this.col0 = new Float32Array(n * 3);
    this.col1 = new Float32Array(n * 3);
    this.gravity = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.rot = new Float32Array(n);
    this.spin = new Float32Array(n);
    this.orbit = new Float32Array(n);
    this.centre = new Float32Array(n * 2);
    this.cell = new Float32Array(n);
    this.outColor = new Float32Array(n * 4);
    this.outSize = new Float32Array(n);
  }

  private between(r: [number, number]): number {
    return r[0] + (r[1] - r[0]) * this.rand();
  }

  /** Spawns a recipe's particles at (x, y, z); returns how many were spawned. */
  emit(r: ParticleRecipe, x: number, y: number, z: number, o: EmitOptions = {}): number {
    const want = Math.max(1, Math.round(r.Count * (o.countScale ?? 1)));
    const radius = r.Radius * (o.radiusScale ?? 1);
    const cell = SPRITES.indexOf(r.Sprite);
    let made = 0;
    for (let k = 0; k < want && this.count < this.capacity; k++, made++) {
      const i = this.count++;
      // Random point / direction for the shape.
      const a = this.rand() * Math.PI * 2;
      const u = this.rand() * 2 - 1; // for a sphere
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      let dx = s * Math.cos(a);
      let dy = u;
      let dz = s * Math.sin(a);
      let px = 0;
      let py = 0;
      let pz = 0;
      const speed = this.between(r.Speed) * (o.speedScale ?? 1);
      switch (r.Shape) {
        case 'sphere':
          px = dx * radius * this.rand();
          py = dy * radius * this.rand();
          pz = dz * radius * this.rand();
          break;
        case 'up': // a fountain: mostly upward
          px = Math.cos(a) * radius * this.rand();
          pz = Math.sin(a) * radius * this.rand();
          dx = Math.cos(a) * 0.35;
          dz = Math.sin(a) * 0.35;
          dy = 1;
          break;
        case 'ring': // outward along the ground
          px = Math.cos(a) * radius;
          pz = Math.sin(a) * radius;
          dx = Math.cos(a);
          dy = 0;
          dz = Math.sin(a);
          break;
        case 'disc': // anywhere on a disc, drifting outward a little
          {
            const d = radius * Math.sqrt(this.rand());
            px = Math.cos(a) * d;
            pz = Math.sin(a) * d;
            dx = Math.cos(a) * 0.5;
            dy = 0;
            dz = Math.sin(a) * 0.5;
          }
          break;
        case 'forward': // a cone along the direction
          {
            const fx = o.dirX ?? 1;
            const fy = o.dirY ?? 0;
            const fz = o.dirZ ?? 0;
            dx = fx + dx * r.Spread;
            dy = fy + Math.abs(dy) * r.Spread; // scatter only upward: nothing digs into the ground
            dz = fz + dz * r.Spread;
          }
          break;
        case 'orbit': // on a circle, moved around it by Orbit
          px = Math.cos(a) * radius;
          pz = Math.sin(a) * radius;
          dx = dy = dz = 0;
          break;
      }
      const i3 = i * 3;
      this.pos[i3] = x + px;
      this.pos[i3 + 1] = y + py;
      this.pos[i3 + 2] = z + pz;
      this.vel[i3] = dx * speed;
      this.vel[i3 + 1] = dy * speed + r.Up;
      this.vel[i3 + 2] = dz * speed;
      this.age[i] = 0;
      this.life[i] = Math.max(this.between(r.Life), 1e-3);
      this.size0[i] = r.Size[0];
      this.size1[i] = r.Size[1];
      for (let c = 0; c < 3; c++) {
        this.col0[i3 + c] = r.ColorStart[c] * r.Intensity;
        this.col1[i3 + c] = r.ColorEnd[c] * r.Intensity;
      }
      this.gravity[i] = r.Gravity;
      this.drag[i] = r.Drag;
      this.rot[i] = r.Upright ? 0 : this.rand() * Math.PI * 2;
      this.spin[i] = r.Spin * (this.rand() < 0.5 ? -1 : 1);
      this.orbit[i] = r.Orbit;
      this.centre[i * 2] = x;
      this.centre[i * 2 + 1] = z;
      this.cell[i] = cell;
      this.paint(i);
    }
    return made;
  }

  /** Advances every particle by dt seconds and drops the dead ones. */
  update(dt: number): void {
    for (let i = 0; i < this.count; ) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.kill(i);
        continue; // the last particle moved into i: update it too
      }
      const i3 = i * 3;
      const damp = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= damp;
      this.vel[i3 + 1] = this.vel[i3 + 1] * damp + this.gravity[i] * dt;
      this.vel[i3 + 2] *= damp;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.orbit[i] !== 0) {
        const cx = this.centre[i * 2];
        const cz = this.centre[i * 2 + 1];
        const ox = this.pos[i3] - cx;
        const oz = this.pos[i3 + 2] - cz;
        const t = this.orbit[i] * dt;
        const c = Math.cos(t);
        const s = Math.sin(t);
        this.pos[i3] = cx + ox * c - oz * s;
        this.pos[i3 + 2] = cz + ox * s + oz * c;
      }
      this.rot[i] += this.spin[i] * dt;
      this.paint(i);
      i++;
    }
  }

  /** Colour, alpha and size for drawing, from the particle's age. */
  private paint(i: number): void {
    const k = Math.min(this.age[i] / this.life[i], 1);
    const fadeIn = this.fadeIn > 0 ? Math.min(k / this.fadeIn, 1) : 1;
    const fadeOut = k > this.fadeOutFrom ? 1 - (k - this.fadeOutFrom) / (1 - this.fadeOutFrom) : 1;
    const i3 = i * 3;
    const i4 = i * 4;
    for (let c = 0; c < 3; c++) this.outColor[i4 + c] = this.col0[i3 + c] + (this.col1[i3 + c] - this.col0[i3 + c]) * k;
    this.outColor[i4 + 3] = Math.max(0, fadeIn * fadeOut);
    this.outSize[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * k;
  }

  private kill(i: number): void {
    const last = --this.count;
    if (i === last) return;
    const copy = (a: Float32Array, n: number) => a.copyWithin(i * n, last * n, last * n + n);
    for (const a of [this.age, this.life, this.size0, this.size1, this.gravity, this.drag, this.rot, this.spin, this.orbit, this.cell, this.outSize]) copy(a, 1);
    for (const a of [this.pos, this.vel, this.col0, this.col1]) copy(a, 3);
    copy(this.outColor, 4);
    copy(this.centre, 2);
  }

  clear(): void {
    this.count = 0;
  }
}
