// Puts the tree's form (game/treeForm.ts) on screen (Advanced Tree Evolution part 4): rebuilds the
// sapling, re-fits the roots and branches to the new trunk, and scales the camera with the tree.
// applyNow (load) does it at once; change() queues the cinematic (game/formTransition.ts): when it
// starts, the new tree is built and squashed to the old size, then grows into place while the
// camera orbits it. skip() snaps everything to the end.
import * as THREE from 'three';
import type { FormTuning } from '../data/formTypes';
import { directionFromYawPitch, type CameraRig } from '../game/cameraRig';
import { FormTransition } from '../game/formTransition';
import type { LimbNetwork } from '../game/growth/limbNetwork';
import type { TreeForm } from '../game/treeForm';
import { UE_TO_M } from '../wasm/coreBridge';
import type { Sapling } from './sapling';

const BEHIND_DEG = 180; // the eye sits behind where it looks

export interface FormChangeInfo {
  from: TreeForm;
  to: TreeForm;
}

export class TreeFormView {
  readonly transition: FormTransition;
  private current: TreeForm | null = null;
  private pending: TreeForm | null = null;
  private from: TreeForm | null = null;
  private startYaw = 0;
  private wasPlaying = false;
  /** Called when a cinematic starts (UI caption). */
  onStart: (info: FormChangeInfo) => void = () => {};
  onEnd: () => void = () => {};

  constructor(
    private t: FormTuning,
    private sapling: Sapling,
    private network: LimbNetwork,
    private rig: CameraRig,
  ) {
    this.transition = new FormTransition(t.Transition);
  }

  get form(): TreeForm | null {
    return this.current;
  }

  /** The form the tree is heading to (pending or current). */
  get target(): TreeForm | null {
    return this.pending ?? this.current;
  }

  private cameraScale(f: TreeForm): number {
    return 1 + (f.heightScale - 1) * this.t.Transition.CameraFollowsSize;
  }

  private fit(f: TreeForm, radiusCm = f.trunkRadiusCm, heightScale = f.heightScale): void {
    this.network.fitTrunk(radiusCm * UE_TO_M, heightScale);
  }

  /** At once, no cinematic (load, or a skipped wait). */
  applyNow(f: TreeForm, cameraSmoothing = 0): void {
    this.sapling.rebuild(f, this.t.Transition);
    this.sapling.setGrowScale(1, 1);
    this.fit(f);
    this.rig.setTreeSize(this.sapling.crownTop, this.cameraScale(f), cameraSmoothing);
    this.current = f;
    this.pending = null;
  }

  /** Queues the cinematic towards `f`. False if the tree already is / is becoming that form. */
  change(f: TreeForm): boolean {
    if (f.key === this.target?.key) return false;
    if (!this.current) {
      this.applyNow(f);
      return false;
    }
    if (this.transition.phase === 'playing') this.finish(); // a second change mid-cinematic: land the first
    this.pending = f;
    this.transition.request();
    return true;
  }

  private begin(): void {
    const to = this.pending!;
    this.from = this.current!;
    this.pending = null;
    this.sapling.rebuild(to, this.t.Transition);
    this.current = to;
    this.startYaw = this.rig.currentYaw + BEHIND_DEG;
    this.rig.setTreeSize(this.sapling.crownTop, this.cameraScale(to), this.t.Transition.CameraSizeSmoothing);
    this.onStart({ from: this.from, to });
  }

  private finish(): void {
    if (this.current) {
      this.sapling.setGrowScale(1, 1);
      this.fit(this.current);
    }
    this.from = null;
    this.rig.setCinematic(null, this.t.Transition.CameraBlendSmoothing);
    this.wasPlaying = false;
    this.onEnd();
  }

  /** Ends the cinematic now (or applies a waiting change at once). */
  skip(): void {
    if (this.transition.phase === 'waiting' && this.pending) {
      this.transition.skip();
      this.applyNow(this.pending, this.t.Transition.CameraSizeSmoothing);
      return;
    }
    if (this.transition.phase === 'playing') {
      this.transition.skip();
      this.finish();
    }
  }

  /** Real time; call before the camera rig updates. */
  update(realDt: number, canStart: boolean, trunkBase: THREE.Vector3): void {
    if (this.transition.tick(realDt, canStart)) this.begin();
    const playing = this.transition.phase === 'playing';
    if (!playing) {
      if (this.wasPlaying) this.finish();
      return;
    }
    this.wasPlaying = true;
    const to = this.current!;
    const from = this.from ?? to;
    const p = this.transition.grow;
    const lerp = (a: number, b: number) => a + (b - a) * p;
    this.sapling.setGrowScale(lerp(from.girthScale / to.girthScale, 1), lerp(from.heightScale / to.heightScale, 1));
    this.fit(to, lerp(from.trunkRadiusCm, to.trunkRadiusCm), lerp(from.heightScale, to.heightScale));
    const o = this.transition.orbit;
    if (o < 0) {
      this.rig.setCinematic(null, this.t.Transition.CameraBlendSmoothing);
      return;
    }
    const tr = this.t.Transition;
    const h = this.sapling.heightM * lerp(from.heightScale / to.heightScale, 1);
    const centre = trunkBase.clone();
    centre.y += h * tr.LookAtHeightFraction;
    const dist = Math.max(tr.OrbitMinDistance, h * tr.OrbitDistancePerHeight);
    const flat = directionFromYawPitch(this.startYaw + 360 * tr.OrbitTurns * o, 0);
    const position = centre.clone().addScaledVector(flat, dist);
    position.y += h * tr.OrbitRiseFraction;
    this.rig.setCinematic({ position, lookAt: centre }, tr.CameraBlendSmoothing);
  }
}
