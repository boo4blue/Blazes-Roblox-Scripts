// Drives the sun, sky light, fog and sky dome from the day / night clock. During the day the sun
// arcs from RiseYaw to SetYaw; at night the same directional light becomes a dim blue moon on the
// same arc. Light fades to zero at dawn and dusk, so switching sun <-> moon never pops.
import * as THREE from 'three';
import { Render } from '../config/webTuning';
import type { AtmosphereTuning, DayNightTuning, LinearColor } from '../data/types';
import type { DaylightState } from '../game/dayNight';
import type { Atmosphere } from './atmosphere';
import { setFoliageShadeNight } from './foliageShader';

const DEG = Math.PI / 180;
const NIGHT_GROUND_BOUNCE_SCALE = 0.3; // ground bounce colour at night, relative to day

const linear = (c: LinearColor) => new THREE.Color(c.R, c.G, c.B);

export class DayNightLighting {
  private dayFog: THREE.Color;
  private nightFog: THREE.Color;
  private daySkyTop = new THREE.Color(Render.skyTopColor);
  private daySkyHorizon = new THREE.Color(Render.skyHorizonColor);
  private nightSkyTop: THREE.Color;
  private nightSkyHorizon: THREE.Color;
  private dayHemi = new THREE.Color(Render.skyFillColor);
  private nightHemi: THREE.Color;
  private dayGround = new THREE.Color(Render.groundBounceColor);
  private nightGround = new THREE.Color(Render.groundBounceColor).multiplyScalar(NIGHT_GROUND_BOUNCE_SCALE);
  private sunColor: THREE.Color;
  private moonColor: THREE.Color;
  private dayHemiIntensity: number;
  private dir = new THREE.Vector3();

  constructor(
    private scene: THREE.Scene,
    private atmosphere: Atmosphere,
    private a: AtmosphereTuning,
    private t: DayNightTuning,
  ) {
    this.dayFog = linear(a.FogColor);
    this.nightFog = linear(t.NightFogColor);
    this.nightSkyTop = linear(t.NightSkyTopColor);
    this.nightSkyHorizon = linear(t.NightSkyHorizonColor);
    this.nightHemi = linear(t.NightSkyLightColor);
    this.sunColor = linear(a.SunColor);
    this.moonColor = linear(t.MoonColor);
    this.dayHemiIntensity = a.SkyLightIntensity * Render.skyLightToHemisphere;
  }

  apply(d: DaylightState): void {
    const t = this.t;
    const m = d.colorMix;
    // Sun / moon position along its arc (same rotator convention as the static Atmosphere sun).
    const elevation = (t.HorizonElevation + (t.NoonElevation - t.HorizonElevation) * Math.sin(Math.PI * d.arc)) * DEG;
    const yaw = (t.RiseYaw + (t.SetYaw - t.RiseYaw) * d.arc) * DEG;
    const pitch = -elevation;
    this.dir.set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw));
    const sun = this.atmosphere.sun;
    sun.position.copy(this.dir).multiplyScalar(-Render.sunDistanceM).add(sun.target.position); // around the shadow centre
    sun.color.copy(d.isDay ? this.sunColor : this.moonColor);
    sun.intensity = (d.isDay ? this.a.SunIntensityLux : t.MoonIntensityLux) * Render.luxToIntensity * d.strength;

    const hemi = this.atmosphere.hemi;
    hemi.color.copy(this.nightHemi).lerp(this.dayHemi, m);
    hemi.groundColor.copy(this.nightGround).lerp(this.dayGround, m);
    hemi.intensity = this.dayHemiIntensity * (t.NightSkyLightFraction + (1 - t.NightSkyLightFraction) * m);

    // Fog, background and the sky's horizon blend share one colour object.
    const sky = this.atmosphere.sky;
    sky.fogColor.value.copy(this.nightFog).lerp(this.dayFog, m);
    (this.scene.fog as THREE.Fog).color.copy(sky.fogColor.value);
    sky.top.value.copy(this.nightSkyTop).lerp(this.daySkyTop, m);
    sky.horizon.value.copy(this.nightSkyHorizon).lerp(this.daySkyHorizon, m);
    setFoliageShadeNight(1 - m); // the leaves' shade tint follows the clock too
  }
}
