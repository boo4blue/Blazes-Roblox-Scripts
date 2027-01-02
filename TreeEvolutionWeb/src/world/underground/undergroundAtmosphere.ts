// The feel of being under the soil: as the camera goes below the surface the fog turns brown and
// close, the sky and the surface world are hidden, the light becomes a dim earthy ambient plus a
// warm glow from the controlled root tip, and soil motes drift around the camera. Blends over the first
// BlendDepth metres so the dive through the surface is continuous. Runs after DayNightLighting.
// The fog colour shows the soil layer the camera is in (user 2026-12-06): dark brown topsoil, reddish clay subsoil,
// grey deep stone, blending over LayerBlend metres at each boundary (Underground.Layers depths).
// "Dirty water" overhaul (user 2026-12-06): the fog is a dark umber / charcoal that starts further out, the far
// earth shows soil bands (strataShell.ts) and the dust became specks, pebbles and glints (soilMotes.ts).
import * as THREE from 'three';
import type { UndergroundAtmosphereTuning } from '../../data/growthTypes';
import type { Atmosphere } from '../../render/atmosphere';
import { CaveLook } from '../../config/webTuning';
import { smoothingAlpha } from '../../core/lookMath';
import { SoilMotes } from './soilMotes';
import { StrataShell } from './strataShell';

export class UndergroundAtmosphere {
  /** 0 above ground .. 1 fully underground. */
  blend = 0;
  /** Set each frame: the camera is in a cave's open air (phase 4), so the fog opens up (CaveLook.fogScale). */
  inCave = false;
  private open = 0;
  private lastTime = -1;
  readonly tipLight: THREE.PointLight;
  private readonly motes: SoilMotes;
  private readonly strata: StrataShell;
  private readonly fogColor: THREE.Color;
  private readonly fogTop: THREE.Color;
  private readonly fogSub: THREE.Color;
  private readonly fogDeep: THREE.Color;
  private readonly skyColor: THREE.Color;
  private readonly groundColor: THREE.Color;
  private readonly baseNear: number;
  private baseFar: number;

  /** Set by the app: hides the surface piece by piece instead of the whole group (keeps the creatures that are
   *  down in the dug spaces drawn; connected underground phase 3). */
  hideSurface: ((hidden: boolean) => void) | null = null;

  constructor(
    private scene: THREE.Scene,
    private atmosphere: Atmosphere,
    private t: UndergroundAtmosphereTuning,
    private undergroundGroup: THREE.Object3D,
    private surfaceGroup: THREE.Object3D,
    dustCount: number,
    /** Depths under the surface where the subsoil and the deep layer start. */
    private layers: { subsoil: number; deep: number },
  ) {
    this.fogColor = new THREE.Color(...t.FogColor);
    this.fogTop = this.fogColor.clone();
    this.fogSub = new THREE.Color(...t.FogColorSubsoil);
    this.fogDeep = new THREE.Color(...t.FogColorDeep);
    this.skyColor = new THREE.Color(...t.AmbientSky);
    this.groundColor = new THREE.Color(...t.AmbientGround);
    const fog = scene.fog as THREE.Fog;
    this.baseNear = fog.near;
    this.baseFar = fog.far;
    // Always in the scene (intensity 0 above ground): adding / removing lights recompiles shaders.
    this.tipLight = new THREE.PointLight(new THREE.Color(...t.TipLightColor), 0, t.TipLightDistance, 1.6);
    scene.add(this.tipLight);

    this.motes = new SoilMotes(dustCount);
    scene.add(this.motes.points);
    this.strata = new StrataShell(this.fogTop, this.fogSub, this.fogDeep);
    scene.add(this.strata.mesh);
  }

  /** The surface fog's far end, metres (Graphics tab "View distance"); used from the next frame. */
  setSurfaceFogFar(metres: number): void {
    this.baseFar = metres;
  }

  /** Point size scale depends on the projection (call on resize / FOV change). */
  setViewport(heightPx: number, fovDeg: number): void {
    this.motes.setViewport(heightPx, fovDeg);
  }

  /**
   * depthBelowSurface: metres the camera is under the terrain (negative above). tip: light source
   * (controlled root tip) or null. Real time for the dust drift.
   */
  apply(camera: THREE.Camera, depthBelowSurface: number, tip: THREE.Vector3 | null, realTime: number): void {
    const t = this.t;
    const x = Math.min(Math.max(depthBelowSurface / t.BlendDepth, 0), 1);
    const b = x * x * (3 - 2 * x);
    this.blend = b;
    const under = b > 0;
    this.undergroundGroup.visible = under;
    if (this.hideSurface) {
      this.surfaceGroup.visible = true;
      this.hideSurface(b >= 1);
    } else this.surfaceGroup.visible = b < 1;
    this.atmosphere.skyDome.visible = b < 0.5;
    this.tipLight.intensity = under && tip ? t.TipLightIntensity * b : 0;
    if (tip) this.tipLight.position.copy(tip);
    if (!under) {
      const fog = this.scene.fog as THREE.Fog;
      fog.near = this.baseNear;
      fog.far = this.baseFar;
      this.motes.update(camera, 0, this.fogColor, realTime);
      this.strata.update(camera, 0, 0, 0, 0, 0);
      return;
    }
    const fog = this.scene.fog as THREE.Fog;
    const step = (edge: number) => Math.min(Math.max((depthBelowSurface - edge) / t.LayerBlend + 0.5, 0), 1);
    this.fogColor.copy(this.fogTop).lerp(this.fogSub, step(this.layers.subsoil)).lerp(this.fogDeep, step(this.layers.deep));
    fog.color.lerp(this.fogColor, b);
    this.atmosphere.sky.fogColor.value.copy(fog.color); // background
    const dt = this.lastTime < 0 ? 0 : Math.max(0, realTime - this.lastTime);
    this.lastTime = realTime;
    this.open += ((this.inCave ? 1 : 0) - this.open) * smoothingAlpha(dt, CaveLook.fogEaseSeconds);
    const wide = 1 + (CaveLook.fogScale - 1) * this.open;
    fog.near = this.baseNear + (t.FogNear * wide - this.baseNear) * b;
    fog.far = this.baseFar + (t.FogFar * wide - this.baseFar) * b;
    const hemi = this.atmosphere.hemi;
    hemi.color.lerp(this.skyColor, b);
    hemi.groundColor.lerp(this.groundColor, b);
    hemi.intensity += (t.AmbientIntensity - hemi.intensity) * b;
    this.atmosphere.sun.intensity *= 1 - b;
    this.motes.update(camera, b, this.fogColor, realTime);
    const surfaceY = camera.position.y + depthBelowSurface;
    this.strata.update(camera, b, surfaceY, this.layers.subsoil, this.layers.deep, fog.far);
  }
}
