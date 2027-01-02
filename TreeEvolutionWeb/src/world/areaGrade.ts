// Each area's colour grade: with the camera inside, the ground bounce light is tinted by the area's
// Grade.Bounce, the renderer's exposure scaled by Grade.Exposure and the sky dome's colours and cloud cover
// by Grade.SkyTop / SkyHorizon / Clouds (worldTuning.json), by area weight,
// so moods blend as you walk between areas. Both are cheap (no extra screen pass), so it runs on every
// quality. Day / night lighting resets the bounce colour every frame, so this runs after it (with
// areaSky.ts), and fades out below the soil.
import type * as THREE from 'three';
import type { Atmosphere } from '../render/atmosphere';
import { SkyLook } from '../config/webTuning';
import { areaWeights, type Area } from './terrain/areas';

export class AreaGrade {
  private weights: number[];
  private readonly bounce: [number, number, number] = [1, 1, 1];
  private readonly skyTop: [number, number, number] = [1, 1, 1];
  private readonly skyHorizon: [number, number, number] = [1, 1, 1];
  private exposureScale = 1;
  private clouds = 0;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private atmosphere: Atmosphere,
    private areas: Area[],
    private baseExposure: number,
  ) {
    this.weights = new Array<number>(areas.length).fill(0);
  }

  /** The bounce multiplier applied last frame (r, g, b), for tests. */
  get bounceTint(): readonly number[] {
    return this.bounce;
  }

  /** The exposure multiplier applied last frame, for tests. */
  get exposure(): number {
    return this.exposureScale;
  }

  /** underground: 0 above the soil .. 1 fully below it. */
  apply(camera: THREE.Camera, underground: number): void {
    areaWeights(this.areas, camera.position.x, camera.position.z, this.weights);
    const keep = 1 - underground;
    this.bounce.fill(1);
    this.skyTop.fill(1);
    this.skyHorizon.fill(1);
    this.exposureScale = 1;
    this.clouds = 0;
    for (let i = 0; i < this.areas.length; i++) {
      const w = this.weights[i] * keep;
      if (w <= 0) continue;
      const g = this.areas[i].t.Grade;
      for (let c = 0; c < 3; c++) {
        this.bounce[c] += (g.Bounce[c] - 1) * w;
        this.skyTop[c] += (g.SkyTop[c] - 1) * w;
        this.skyHorizon[c] += (g.SkyHorizon[c] - 1) * w;
      }
      this.exposureScale += (g.Exposure - 1) * w;
      this.clouds += g.Clouds * w;
    }
    const ground = this.atmosphere.hemi.groundColor;
    ground.setRGB(ground.r * this.bounce[0], ground.g * this.bounce[1], ground.b * this.bounce[2]);
    this.renderer.toneMappingExposure = this.baseExposure * this.exposureScale;
    const sky = this.atmosphere.sky;
    if (sky) {
      const t = sky.top.value;
      t.setRGB(t.r * this.skyTop[0], t.g * this.skyTop[1], t.b * this.skyTop[2]);
      const h = sky.horizon.value;
      h.setRGB(h.r * this.skyHorizon[0], h.g * this.skyHorizon[1], h.b * this.skyHorizon[2]);
      sky.cloudCover.value = Math.min(1, Math.max(0, SkyLook.cloudCover + this.clouds));
    }
  }

  /** The cloud cover added last frame, for tests. */
  get cloudsAdded(): number {
    return this.clouds;
  }
}
