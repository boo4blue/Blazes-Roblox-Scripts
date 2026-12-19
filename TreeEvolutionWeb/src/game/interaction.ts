// Selection + action flow (port of UTreeInteractionComponent): select slows the world and frames
// the object; actions run through the executor; wisps fly the gains home.
import type { DataStore } from '../data/dataStore';
import type { ResourceAmount } from '../data/types';
import type { TreeContext } from './actionEvaluator';
import { executeAction } from './actionExecutor';
import type { CameraRig } from './cameraRig';
import type { GameClock } from './clock';
import type { Interactable } from './interactable';

const WISP_STAGGER_SECONDS = 0.12; // multiple resources read as separate streams

export interface InteractionListener {
  selectionChanged(target: Interactable | null): void;
  refresh(): void;
  message(text: string): void;
  launchWisp(from: [number, number, number], resource: ResourceAmount, delaySeconds: number): void;
  /** An action succeeded on an object that was at `at` (visual effects). */
  acted?(actionId: string, at: [number, number, number]): void;
}

export class InteractionController {
  selection: Interactable | null = null;
  showDetails = false;
  private slowRequest = -1;

  constructor(
    private data: DataStore,
    private clock: GameClock,
    private rig: CameraRig,
    private tree: () => TreeContext,
    private listener: InteractionListener,
  ) {}

  select(target: Interactable | null): void {
    if (!target || !target.isAvailable()) {
      this.deselect();
      return;
    }
    if (this.selection === target) return;
    if (this.selection) this.selection.selected = false;
    this.selection = target;
    this.showDetails = false;
    target.selected = true;
    if (this.slowRequest < 0) {
      const t = this.data.tuning.Time;
      this.slowRequest = this.clock.timeScale.push(t.SelectionTimeScale, t.SlowEaseSeconds);
    }
    this.rig.focusOn(target.focusPoint());
    this.listener.selectionChanged(target);
  }

  deselect(): void {
    const had = this.selection !== null || this.slowRequest >= 0;
    if (this.selection) this.selection.selected = false;
    this.selection = null;
    this.showDetails = false;
    if (this.slowRequest >= 0) {
      this.clock.timeScale.release(this.slowRequest);
      this.slowRequest = -1;
    }
    this.rig.clearFocus();
    if (had) this.listener.selectionChanged(null);
  }

  execute(actionId: string): void {
    const target = this.selection;
    if (!target) return;
    const at = target.focusPoint(); // before: the action may consume the object
    const outcome = executeAction(this.data, actionId, target, this.tree());
    if (outcome.message) this.listener.message(outcome.message);
    if (!outcome.succeeded) {
      this.listener.refresh();
      return;
    }
    this.listener.acted?.(actionId, at);
    outcome.gained.forEach((g, i) => this.listener.launchWisp(target.focusPoint(), g, WISP_STAGGER_SECONDS * i));
    if (outcome.showInspectDetails) this.showDetails = true;
    if (outcome.targetGone || !target.isAvailable()) this.deselect();
    else this.listener.refresh();
  }

  update(): void {
    const target = this.selection;
    if (!target) return;
    if (!target.isAvailable()) {
      this.deselect();
      return;
    }
    this.rig.updateFocusPoint(target.focusPoint()); // creatures move
  }
}
