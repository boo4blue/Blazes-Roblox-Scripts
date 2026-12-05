// Glue for the fruit system so app.ts stays small: owns the store (stock, ground fruit, blooms), the
// creature feeding, the tree's fruit actions, the ground visuals and the fruit card. app.ts calls
// pick() on a tree-view tap, tick() with world time, update() every frame, and asks for the creature
// card's Give Fruit buttons.
import * as THREE from 'three';
import { ESSENCE } from '../../data/essenceTypes';
import { GROWTH } from '../../data/growthTypes';
import type { IconName, ResourceAmount } from '../../data/types';
import { TapActionCard } from '../../ui/tapActionCard';
import { GroundFruitView } from '../../world/groundFruit';
import type { ActionView } from '../actionEvaluator';
import type { CreatureBonds } from '../creatureBond';
import type { Limb } from '../growth/limb';
import type { Interactable } from '../interactable';
import type { LifeEssence } from '../lifeEssence';
import type { TreeResources } from '../treeResources';
import { FruitActions, type FruitTarget } from './fruitActions';
import { FruitFeeding } from './fruitFeeding';
import { FruitStore, type FruitSave } from './fruitStore';

export const GIVE_FRUIT_ACTION = 'give_fruit';
export const GIVE_SPIRIT_ACTION = 'give_spirit_fruit';

export interface FruitControllerDeps {
  hud: HTMLElement;
  scene: THREE.Scene;
  camera: THREE.Camera;
  essence: LifeEssence;
  resources: TreeResources;
  bonds: CreatureBonds;
  limbs(): Limb[];
  ground(x: number, z: number): number;
  daySeconds(): number;
  trunk(): { x: number; z: number };
  rootReach(): number;
  wisp(from: THREE.Vector3, gained: ResourceAmount): void;
  toast(text: string): void;
  befriended(it: Interactable): void;
  save(): void;
}

export class FruitController {
  readonly store: FruitStore;
  readonly feeding: FruitFeeding;
  readonly actions: FruitActions;
  private view: GroundFruitView;
  private card: TapActionCard;
  private target: FruitTarget | null = null;
  private ray = new THREE.Raycaster();

  constructor(private d: FruitControllerDeps) {
    const t = ESSENCE;
    this.store = new FruitStore(t, { normal: GROWTH.BranchTypes.Fruit.FruitRadius, spirit: t.SpiritFruit.Radius }, { ground: d.ground, daySeconds: d.daySeconds, message: d.toast });
    this.feeding = new FruitFeeding(t, this.store, {
      bonds: d.bonds,
      limbs: d.limbs,
      ground: d.ground,
      message: d.toast,
      befriended: d.befriended,
      branchLure: { normal: GROWTH.BranchTypes.Fruit.LureRadius, spirit: t.SpiritFruit.LureRadius },
    });
    this.actions = new FruitActions(t, GROWTH, {
      store: this.store,
      essence: d.essence,
      resources: d.resources,
      limbs: d.limbs,
      ground: d.ground,
      inRootReach: (x, z) => this.inReach(x, z),
      wisp: d.wisp,
      eatSpirit: () => d.essence.eatSpiritFruit().message,
      changed: d.save,
    });
    this.view = new GroundFruitView(this.store, d.ground, t.Fruit.BloomCapacity);
    d.scene.add(this.view.group);
    this.card = new TapActionCard(d.hud, { pick: (id) => this.pickAction(id), close: () => this.close() }, 'fruitcard');
  }

  get isOpen(): boolean {
    return this.card.isOpen;
  }

  private inReach(x: number, z: number): boolean {
    const tr = this.d.trunk();
    return Math.hypot(x - tr.x, z - tr.z) <= this.d.rootReach();
  }

  /** Everything tappable: ripe branch fruit, ground fruit, blooms. */
  private targets(): FruitTarget[] {
    const out: FruitTarget[] = [];
    for (const l of this.d.limbs()) {
      const t: FruitTarget = { kind: 'branch', limb: l };
      if (this.actions.alive(t)) out.push(t);
    }
    for (const f of this.store.ground) out.push({ kind: 'ground', fruit: f });
    for (const b of this.store.blooms) out.push({ kind: 'bloom', bloom: b });
    return out;
  }

  /** The fruit / bloom under a screen point (tree view) and its distance from the camera, or null. */
  pick(x: number, y: number, w: number, h: number): { target: FruitTarget; distance: number } | null {
    const f = ESSENCE.Fruit;
    this.d.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.d.camera);
    let best: { target: FruitTarget; distance: number } | null = null;
    for (const t of this.targets()) {
      const p = this.actions.position(t);
      const along = this.ray.ray.direction.dot(p.clone().sub(this.ray.ray.origin));
      if (along <= 0 || along > f.PickMaxDistance) continue;
      if (this.ray.ray.distanceSqToPoint(p) > f.PickRadius * f.PickRadius) continue;
      if (!best || along < best.distance) best = { target: t, distance: along };
    }
    return best;
  }

  open(t: FruitTarget): void {
    this.target = t;
    const v = this.actions.card(t);
    this.card.open(v.title, v.line, v.actions, v.empty);
  }

  close(): void {
    this.target = null;
    this.card.close();
  }

  private pickAction(id: string): void {
    if (!this.target) return;
    const r = this.actions.run(this.target, id);
    if (r.message) this.d.toast(r.message);
    if (r.ok) this.close();
  }

  tick(worldDt: number): void {
    this.store.tick(worldDt);
    this.actions.tick(worldDt);
  }

  update(realTime: number): void {
    this.view.update(realTime);
    if (!this.target) return;
    if (!this.actions.alive(this.target)) {
      this.close();
      return;
    }
    const v = this.actions.card(this.target);
    this.card.render(v.line, v.actions, v.empty);
  }

  // ---------------------------------------------------------------- creature card
  creatureActions(it: Interactable, inReach: boolean): ActionView[] {
    if (!it.isCreatureForm() || !it.isAvailable()) return [];
    const s = this.store.stock;
    const out: ActionView[] = [];
    const row = (id: string, label: string, n: number, what: string, icon: IconName): ActionView => {
      const why = !inReach ? 'Out of root reach' : '';
      return { actionId: id, label, description: `${what} · ${n} in the stock`, icon, state: why ? 'unavailable' : 'available', statusText: why };
    };
    const f = ESSENCE.Fruit;
    const trust = this.d.bonds.isFriendly(it) ? 'Heals it' : `Heals it, +${f.NormalTrust} trust`;
    if (s.normal > 0) out.push(row(GIVE_FRUIT_ACTION, 'Give Fruit', s.normal, trust, 'Harvest'));
    const spiritTrust = this.d.bonds.isFriendly(it) ? '' : `, +${f.SpiritTrust} trust`;
    if (s.spirit > 0) out.push(row(GIVE_SPIRIT_ACTION, 'Give Spirit Fruit', s.spirit, `+${ESSENCE.SpiritFruit.StealLevels} levels${spiritTrust}`, 'Seed'));
    return out;
  }

  /** Runs a Give button; false = not one of these ids. */
  give(id: string, it: Interactable, inReach: boolean): boolean {
    if (id !== GIVE_FRUIT_ACTION && id !== GIVE_SPIRIT_ACTION) return false;
    if (!inReach) this.d.toast('Out of root reach');
    else {
      const why = this.feeding.give(it, id === GIVE_SPIRIT_ACTION);
      if (why) this.d.toast(why);
      else this.d.save();
    }
    return true;
  }

  stockText(): string {
    return this.actions.stockText();
  }

  toSave(): FruitSave {
    return this.store.toSave();
  }

  restore(s: FruitSave | undefined): void {
    this.store.restore(s);
  }
}
