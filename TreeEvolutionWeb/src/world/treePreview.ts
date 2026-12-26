// The evolution screen's rotatable 3D preview (Advanced Tree Evolution part 5): its own small canvas,
// renderer, scene and lights, and a second Sapling built by the C++ core from a TreeForm, so the
// player sees their tree (or the tree they WOULD have) without touching the world. Drag turns / tilts
// it, pinch or wheel zooms, and it spins slowly on its own (game/previewOrbit.ts). Created when the
// screen opens and disposed when it closes, so no second WebGL context lingers.
// Numbers: formTuning.json Preview.
import * as THREE from 'three';
import { Render } from '../config/webTuning';
import type { PreviewTuning, TransitionTuning } from '../data/formTypes';
import type { WorldTuning } from '../data/types';
import { PreviewOrbit } from '../game/previewOrbit';
import type { TreeForm } from '../game/treeForm';
import type { TreeCoreWasm } from '../wasm/coreBridge';
import { Sapling } from './sapling';

const SUN_DIRECTION = new THREE.Vector3(0.6, 1, 0.45);
const RIM_DIRECTION = new THREE.Vector3(-0.7, 0.4, -0.8);
const SKY_COLOR = new THREE.Color(0.75, 0.85, 1);
const GROUND_BOUNCE = new THREE.Color(0.3, 0.25, 0.18);
const SUN_COLOR = new THREE.Color(1, 0.95, 0.85);
const RIM_COLOR = new THREE.Color(0.7, 0.8, 1);
const GROUND_SEGMENTS = 48;
const NEAR_PER_DISTANCE = 0.02;
const FAR_PER_DISTANCE = 20;

export class TreePreview {
  readonly canvas: HTMLCanvasElement;
  readonly orbit: PreviewOrbit;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private sapling: Sapling;
  private ground: THREE.Mesh;
  private frameHeight = -1;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchGap = 0;
  private width = 0;
  private height = 0;
  private disposed = false;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    parent: HTMLElement,
    core: TreeCoreWasm,
    world: WorldTuning,
    private t: PreviewTuning,
    private tr: TransitionTuning,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'evo-canvas';
    this.canvas.setAttribute('aria-label', 'Tree preview: drag to turn, pinch to zoom');
    parent.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = Render.toneMappingExposure;
    this.camera = new THREE.PerspectiveCamera(t.FieldOfViewDeg, 1, 0.01, 100);

    this.scene.add(new THREE.HemisphereLight(SKY_COLOR, GROUND_BOUNCE, t.AmbientIntensity));
    const sun = new THREE.DirectionalLight(SUN_COLOR, t.SunIntensity);
    sun.position.copy(SUN_DIRECTION);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(RIM_COLOR, t.RimIntensity);
    rim.position.copy(RIM_DIRECTION);
    this.scene.add(rim);

    this.ground = new THREE.Mesh(
      new THREE.CircleGeometry(1, GROUND_SEGMENTS).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: new THREE.Color(...t.GroundColor) }),
    );
    this.scene.add(this.ground);

    this.sapling = new Sapling(core, world, 0, 0);
    this.scene.add(this.sapling.group);
    this.orbit = new PreviewOrbit(t);
    this.listen();
  }

  private on<K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): void {
    this.canvas.addEventListener(type, fn as EventListener, opts);
    this.cleanup.push(() => this.canvas.removeEventListener(type, fn as EventListener));
  }

  private listen(): void {
    const gap = () => {
      const [a, b] = [...this.pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    this.on('pointerdown', (e) => {
      e.preventDefault();
      this.canvas.setPointerCapture?.(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) this.pinchGap = gap();
      this.orbit.hold(true);
    });
    this.on('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      e.preventDefault();
      if (this.pointers.size === 1) {
        this.orbit.drag(e.clientX - p.x, e.clientY - p.y);
      }
      p.x = e.clientX;
      p.y = e.clientY;
      if (this.pointers.size === 2) {
        const g = gap();
        if (this.pinchGap > 0 && g > 0) this.orbit.zoomBy(this.pinchGap / g); // spread = closer
        this.pinchGap = g;
      }
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.delete(e.pointerId)) return;
      this.pinchGap = this.pointers.size === 2 ? gap() : 0;
      this.orbit.hold(this.pointers.size > 0);
    };
    this.on('pointerup', up);
    this.on('pointercancel', up);
    this.on('wheel', (e) => {
      e.preventDefault();
      this.orbit.wheel(e.deltaY);
    }, { passive: false });
  }

  /** Builds the tree for `form` (no-op if it is already showing it). */
  show(form: TreeForm): void {
    if (this.disposed) return;
    this.sapling.rebuild(form, this.tr);
    if (this.frameHeight < 0) this.frameHeight = this.sapling.heightM; // first show: no easing
  }

  /** Real seconds. Turns, eases the framing, renders. */
  update(realDt: number, realTime: number): void {
    if (this.disposed) return;
    this.resize();
    if (!this.width || !this.height) return;
    this.orbit.update(realDt);
    this.sapling.update(realDt, realTime);
    const target = this.sapling.heightM;
    const k = this.t.FrameSmoothingSeconds > 0 ? 1 - Math.exp(-realDt / this.t.FrameSmoothingSeconds) : 1;
    this.frameHeight += (target - this.frameHeight) * k;
    const h = Math.max(this.frameHeight, 1e-3);
    const dist = Math.max(this.t.FrameMinDistance, h * this.t.FrameDistancePerHeight) * this.orbit.zoom;
    const look = new THREE.Vector3(0, h * this.t.LookAtHeightFraction, 0);
    const { yaw, pitch } = this.orbit;
    this.camera.position.set(look.x + Math.sin(yaw) * Math.cos(pitch) * dist, look.y + Math.sin(pitch) * dist, look.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    this.camera.near = dist * NEAR_PER_DISTANCE;
    this.camera.far = dist * FAR_PER_DISTANCE;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(look);
    this.ground.scale.setScalar(Math.max(this.t.FrameMinDistance, h) * this.t.GroundRadiusPerHeight);
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, this.t.MaxPixelRatio);
    const w = Math.round(r.width * ratio);
    const h = Math.round(r.height * ratio);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }

  /** Test hooks. */
  get heightM(): number {
    return this.sapling.heightM;
  }
  get addonCounts(): Record<string, number> {
    return this.sapling.addonCounts;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const c of this.cleanup) c();
    this.sapling.dispose();
    this.ground.geometry.dispose();
    (this.ground.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
