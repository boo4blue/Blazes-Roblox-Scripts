// Dawn, dusk and night on top of the day / night lighting (dayNightLighting.ts resets the lights, fog and
// sky every frame; this runs right after it): near dawn / dusk the sky's horizon, the haze, the fog and the
// low sun turn warm orange-pink and the clouds catch it; at night the clouds go dark, stars come out on the
// sky dome, and the moon and the night sky light are lifted a little so the forest reads as moonlit
// rather than black (glowing things, which ignore light, then stand out). Numbers: `Twilight` in webTuning.ts.
import * as THREE from 'three';
import { SkyLook, Twilight } from '../config/webTuning';
import type { DaylightState } from '../game/dayNight';
import type { Atmosphere } from './atmosphere';

export class TwilightLook {
  private readonly glowSky = new THREE.Color(Twilight.horizonColor);
  private readonly glowTop = new THREE.Color(Twilight.topColor);
  private readonly glowSun = new THREE.Color(Twilight.sunColor);
  private readonly glowFog = new THREE.Color(Twilight.fogColor);
  private readonly glowCloud = new THREE.Color(Twilight.cloudColor);
  private readonly dayCloud = new THREE.Color(SkyLook.cloudColor);
  private readonly dayShade = new THREE.Color(SkyLook.cloudShade);
  private readonly dayHaze = new THREE.Color(SkyLook.hazeColor);
  private readonly nightCloud = new THREE.Color(Twilight.nightCloudColor);
  private readonly moonSky = new THREE.Color(Twilight.moonSkyColor);
  private glowAmount = 0;
  private nightAmount = 0;

  constructor(
    private scene: THREE.Scene,
    private atmosphere: Atmosphere,
  ) {}

  /** 0..1 how much dawn / dusk colour was applied last frame, for tests. */
  get glow(): number {
    return this.glowAmount;
  }

  /** 0..1 how much night (stars, dark clouds) was applied last frame, for tests. */
  get night(): number {
    return this.nightAmount;
  }

  apply(d: DaylightState): void {
    // 1 right at dawn / dusk, gone once the phase is TwilightSeconds in; strongest on the day side.
    const edge = 1 - d.strength;
    const glow = edge * edge * (d.isDay ? 1 : Twilight.nightSideShare);
    const night = Math.min(1, Math.max(0, (0.5 - d.colorMix) * 2)); // 0 by dusk, 1 in full night
    this.glowAmount = glow;
    this.nightAmount = night;

    const { sun, hemi, sky } = this.atmosphere;
    sky.horizon.value.lerp(this.glowSky, glow * Twilight.horizonMix);
    sky.top.value.lerp(this.glowTop, glow * Twilight.topMix);
    sky.fogColor.value.lerp(this.glowFog, glow * Twilight.fogMix);
    (this.scene.fog as THREE.Fog).color.copy(sky.fogColor.value);
    if (d.isDay) sun.color.lerp(this.glowSun, glow * Twilight.sunMix);

    sky.haze.value.copy(this.dayHaze).lerp(this.glowSky, glow);
    sky.cloudColor.value.copy(this.dayCloud).lerp(this.glowCloud, glow).lerp(this.nightCloud, night);
    sky.cloudShade.value.copy(this.dayShade).lerp(this.glowCloud, glow * 0.5).lerp(this.nightCloud, night);
    sky.stars.value = night;

    if (!d.isDay) {
      sun.intensity *= Twilight.moonBoost;
      hemi.color.lerp(this.moonSky, night * Twilight.moonSkyMix);
      hemi.intensity *= 1 + (Twilight.nightSkyBoost - 1) * night;
    }
  }
}
