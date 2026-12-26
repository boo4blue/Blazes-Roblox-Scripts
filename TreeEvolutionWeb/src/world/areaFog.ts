// Area fog (web only): with the camera inside a named area its fog closes in and takes the area's
// colour (thick, pale mist on Mistveil Ridge, green-grey over Old Jaw Mire...). It reads the fog and
// sky colours the day / night lighting set this frame and adjusts them, so it runs after the lighting
// and the underground atmosphere; below the soil it fades out (the underground fog takes over).
import * as THREE from 'three';
import type { LinearColor } from '../data/types';
import type { Rgb } from '../data/worldTypes';
import type { Atmosphere } from '../render/atmosphere';
import { areaFog, areaWeights, type Area } from './terrain/areas';

const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export class AreaFog {
  private weights: number[];
  private base: Rgb = [0, 0, 0];
  private target: Rgb = [0, 0, 0];
  private dayLuma: number;
  /** Fog-end factor applied last frame (1 = none), for tests. */
  factor = 1;

  constructor(
    private scene: THREE.Scene,
    private atmosphere: Atmosphere,
    private areas: Area[],
    dayFog: LinearColor,
  ) {
    this.weights = new Array<number>(areas.length).fill(0);
    this.dayLuma = luma([dayFog.R, dayFog.G, dayFog.B]);
  }

  /** underground: 0 above the soil .. 1 fully below it. */
  apply(camera: THREE.Camera, underground: number): void {
    const fog = this.scene.fog as THREE.Fog;
    const keep = 1 - underground;
    areaWeights(this.areas, camera.position.x, camera.position.z, this.weights);
    for (let i = 0; i < this.weights.length; i++) this.weights[i] *= keep;
    fog.color.toArray(this.base);
    const light = Math.min(1, luma(this.base) / this.dayLuma);
    const far = areaFog(this.areas, this.weights, this.base, light, this.target);
    this.factor = far;
    if (far === 1 && this.target.every((v, i) => v === this.base[i])) return;
    fog.color.fromArray(this.target);
    fog.near *= far;
    fog.far *= far;
    const sky = this.atmosphere.sky;
    sky.fogColor.value.copy(fog.color);
    // Mist hides the sky too: pull it toward the fog by how much the fog closed in.
    const hide = 1 - far;
    sky.top.value.lerp(fog.color, hide);
    sky.horizon.value.lerp(fog.color, hide);
  }
}
