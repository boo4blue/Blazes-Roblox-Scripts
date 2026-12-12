// Each area's own light: with the camera inside, the sun and the sky light are tinted by the area's
// Light.Sun / Light.Sky (multipliers, worldTuning.json), by how far inside it is (area weight), so the
// Mire is sickly and dim, Glowdeep cold blue, the Hawk Cliffs bright. Day / night lighting resets both
// lights every frame, so this runs after it, once per frame (like areaFog.ts), and fades out below the
// soil.
import type * as THREE from 'three';
import type { Atmosphere } from '../render/atmosphere';
import { areaWeights, type Area } from './terrain/areas';

export class AreaSky {
  private weights: number[];
  private readonly sun: [number, number, number] = [1, 1, 1];
  private readonly sky: [number, number, number] = [1, 1, 1];

  constructor(
    private atmosphere: Atmosphere,
    private areas: Area[],
  ) {
    this.weights = new Array<number>(areas.length).fill(0);
  }

  /** The sun multiplier applied last frame (r, g, b), for tests. */
  get sunTint(): readonly number[] {
    return this.sun;
  }

  /** underground: 0 above the soil .. 1 fully below it. */
  apply(camera: THREE.Camera, underground: number): void {
    areaWeights(this.areas, camera.position.x, camera.position.z, this.weights);
    const keep = 1 - underground;
    this.sun.fill(1);
    this.sky.fill(1);
    for (let i = 0; i < this.areas.length; i++) {
      const w = this.weights[i] * keep;
      if (w <= 0) continue;
      const l = this.areas[i].t.Light;
      for (let c = 0; c < 3; c++) {
        this.sun[c] += (l.Sun[c] - 1) * w;
        this.sky[c] += (l.Sky[c] - 1) * w;
      }
    }
    const { sun, hemi } = this.atmosphere;
    sun.color.setRGB(sun.color.r * this.sun[0], sun.color.g * this.sun[1], sun.color.b * this.sun[2]);
    hemi.color.setRGB(hemi.color.r * this.sky[0], hemi.color.g * this.sky[1], hemi.color.b * this.sky[2]);
  }
}
