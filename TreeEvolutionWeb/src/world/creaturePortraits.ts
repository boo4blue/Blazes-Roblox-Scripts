// Pictures of creatures for the monster management screen (ui/monsterScreen.ts): a copy of the creature's
// own 3D body is rendered from a three-quarter view into a small image (data URL). One small renderer
// lives only while the screen is open (dispose() frees its WebGL context); the images are kept by kind and
// size, so each look is drawn once per session. Numbers: beastTuning.json MonsterScreen.
import * as THREE from 'three';
import type { MonsterScreenTuning } from '../data/beastTypes';

const SKY = new THREE.Color(0.8, 0.88, 1);
const GROUND = new THREE.Color(0.35, 0.3, 0.22);
const SUN = new THREE.Color(1, 0.96, 0.88);
const SUN_DIR = new THREE.Vector3(0.5, 1, 0.8);
const FILL = 1.0; // the body's bounding sphere just fits the picture height (wide bodies such as a moth's wings stay whole)
const SIZE_STEP = 0.1; // bodies whose scale differs by less than this share a picture

const cache = new Map<string, string>();

export class CreaturePortraits {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;

  constructor(private t: MonsterScreenTuning) {
    this.camera = new THREE.PerspectiveCamera(t.PortraitFovDeg, 1, 0.01, 200);
    this.scene.add(new THREE.HemisphereLight(SKY, GROUND, 1.6));
    const sun = new THREE.DirectionalLight(SUN, 2.2);
    sun.position.copy(SUN_DIR);
    this.scene.add(sun);
  }

  /** The picture of `root` (a creature body), drawn once per `kind` and size. '' if it cannot be drawn. */
  portrait(kind: string, root: THREE.Object3D): string {
    const scale = root.scale.x;
    const key = `${kind}|${Math.round(scale / SIZE_STEP)}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const url = this.draw(root);
    cache.set(key, url);
    return url;
  }

  private draw(root: THREE.Object3D): string {
    try {
      if (!this.renderer) {
        const px = this.t.PortraitPx;
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(px, px, false);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      }
      const copy = root.clone(true);
      copy.position.set(0, 0, 0);
      copy.rotation.set(0, 0, 0);
      copy.visible = true;
      copy.traverse((o) => {
        if (o instanceof THREE.Sprite) o.visible = false; // labels, glows, health bars
        else if (o !== copy && o.userData.portraitHide) o.visible = false;
      });
      copy.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(copy);
      if (box.isEmpty()) return '';
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const fov = THREE.MathUtils.degToRad(this.t.PortraitFovDeg);
      const dist = sphere.radius / FILL / Math.tan(fov / 2);
      const yaw = THREE.MathUtils.degToRad(this.t.PortraitYawDeg);
      const pitch = THREE.MathUtils.degToRad(this.t.PortraitPitchDeg);
      // The bodies face +Z: look at the face, turned a little and from a little above.
      this.camera.position.set(
        sphere.center.x + Math.sin(yaw) * Math.cos(pitch) * dist,
        sphere.center.y + Math.sin(pitch) * dist,
        sphere.center.z + Math.cos(yaw) * Math.cos(pitch) * dist,
      );
      this.camera.near = Math.max(0.01, dist - sphere.radius * 2);
      this.camera.far = dist + sphere.radius * 2;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(sphere.center);
      this.scene.add(copy);
      this.renderer.render(this.scene, this.camera);
      this.scene.remove(copy);
      return this.renderer.domElement.toDataURL('image/png');
    } catch (e) {
      console.warn('Creature portrait failed', e);
      return '';
    }
  }

  /** Frees the renderer (the pictures stay cached). */
  dispose(): void {
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }
}
