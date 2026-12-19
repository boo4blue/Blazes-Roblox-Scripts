// Which scene the player's human is in (web only, Phase C): the forest or the mini world map.
// User: "a glowing road gate at the forest edge; step on it to go to the world map; on the map, step on the
// forest's gate to come back". A gate works when the human stands within ForestGate.TriggerRadius of it.
// After going through, every gate stays shut until the human is RearmDistance from the gate they came out
// by, so arriving next to a gate never bounces them straight back. A gate whose area is not open yet
// (Enterable false) only says so, once per approach. Map coordinates sit around WORLD_MAP.Origin.
// Phase D: the map's New Hope City gate leads into the city (its own scene around CITY.Origin); the city's gate
// leads back out to the map. The city gate uses the city's own Gate radius / rearm distance and ArriveOffset.
// Pure logic: app.ts moves the human, switches the rendered scene and shows the banners.
import type { CityTuning } from '../data/cityTypes';
import type { MapArea, WorldMapTuning } from '../data/worldMapTypes';

export type SceneId = 'forest' | 'map' | 'city';

/** The map area whose gate leads into the city. */
export const CITY_AREA = 'new_hope';

/** What the scene manager needs to know about the city: its tuning and its gate (city-local coordinates). */
export interface CityLink {
  t: CityTuning;
  gate: { x: number; z: number };
}

export interface SceneSave {
  scene: SceneId;
}

export type SceneStep =
  | { kind: 'enter'; scene: SceneId; x: number; z: number; heading: number; banner: string }
  | { kind: 'closed'; area: MapArea };

interface Spot {
  x: number;
  z: number;
}

export class SceneManager {
  scene: SceneId = 'forest';
  /** False right after going through a gate (or being told one is shut) until the human walks away. */
  private armed = true;

  constructor(
    readonly t: WorldMapTuning,
    private trunk: () => Spot,
    private city?: CityLink,
  ) {}

  get onMap(): boolean {
    return this.scene === 'map';
  }

  get inCity(): boolean {
    return this.scene === 'city';
  }

  /** × speed for the human in the current scene. */
  speedScale(): number {
    if (this.onMap) return this.t.SpeedMultiplier;
    if (this.inCity && this.city) return this.city.t.SpeedMultiplier;
    return 1;
  }

  /** The city's gate back to the map (world coordinates), if there is a city. */
  cityGate(): Spot | undefined {
    if (!this.city) return undefined;
    const [ox, oz] = this.city.t.Origin;
    return { x: ox + this.city.gate.x, z: oz + this.city.gate.z };
  }

  /** The scene an area's map gate leads to, if it is open and built. */
  private leadsTo(a: MapArea): SceneId | null {
    if (!a.Enterable) return null;
    if (a.Id === 'forest') return 'forest';
    if (a.Id === CITY_AREA && this.city) return 'city';
    return null;
  }

  /** The road gate in the forest (world coordinates). */
  forestGate(): Spot {
    const tr = this.trunk();
    const a = (this.t.ForestGate.AngleDeg * Math.PI) / 180;
    return { x: tr.x + Math.cos(a) * this.t.ForestGate.Distance, z: tr.z + Math.sin(a) * this.t.ForestGate.Distance };
  }

  /** An area's gate ring on the map (world coordinates). */
  mapGate(a: MapArea): Spot {
    const [ox, oz] = this.t.Origin;
    return { x: ox + a.Centre[0] + a.GateOffset[0], z: oz + a.Centre[1] + a.GateOffset[1] };
  }

  area(id: string): MapArea | undefined {
    return this.t.Areas.find((a) => a.Id === id);
  }

  /** Call every frame with the human's position; returns a move to make, if any. */
  update(x: number, z: number): SceneStep | null {
    const G = this.t.ForestGate;
    if (this.inCity && this.city) {
      const C = this.city.t.Gate;
      const g = this.cityGate()!;
      const d = Math.hypot(x - g.x, z - g.z);
      if (!this.armed) {
        if (d >= C.RearmDistance) this.armed = true;
        return null;
      }
      if (d > C.TriggerRadius) return null;
      this.scene = 'map';
      this.armed = false;
      const [ox, oz] = this.t.Origin;
      const at = this.away(this.mapGate(this.area(CITY_AREA)!), { x: ox, z: oz }, this.t.ArriveOffset);
      return { kind: 'enter', scene: 'map', ...at, banner: 'World Map' };
    }
    if (!this.onMap) {
      const g = this.forestGate();
      const d = Math.hypot(x - g.x, z - g.z);
      if (!this.armed) {
        if (d >= G.RearmDistance) this.armed = true;
        return null;
      }
      if (d > G.TriggerRadius) return null;
      this.scene = 'map';
      this.armed = false;
      const forest = this.area('forest')!;
      const [ox, oz] = this.t.Origin;
      const at = this.away(this.mapGate(forest), { x: ox, z: oz }, this.t.ArriveOffset);
      return { kind: 'enter', scene: 'map', ...at, banner: 'World Map' };
    }
    let near: { a: MapArea; d: number } | null = null;
    for (const a of this.t.Areas) {
      const g = this.mapGate(a);
      const d = Math.hypot(x - g.x, z - g.z);
      if (!near || d < near.d) near = { a, d };
    }
    if (!near) return null;
    if (!this.armed) {
      if (near.d >= G.RearmDistance) this.armed = true;
      return null;
    }
    if (near.d > G.TriggerRadius) return null;
    this.armed = false;
    const to = this.leadsTo(near.a);
    if (!to) return { kind: 'closed', area: near.a };
    this.scene = to;
    if (to === 'city') {
      const [cx, cz] = this.city!.t.Origin;
      const at = this.away(this.cityGate()!, { x: cx, z: cz }, this.city!.t.ArriveOffset);
      return { kind: 'enter', scene: 'city', ...at, banner: near.a.Name };
    }
    const at = this.away(this.forestGate(), this.trunk(), this.t.ArriveOffset);
    return { kind: 'enter', scene: 'forest', ...at, banner: near.a.Name };
  }

  /** `o` m from `gate` towards `toward`, facing that way. */
  private away(gate: Spot, toward: Spot, o: number): { x: number; z: number; heading: number } {
    let dx = toward.x - gate.x;
    let dz = toward.z - gate.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    return { x: gate.x + dx * o, z: gate.z + dz * o, heading: Math.atan2(dz, dx) };
  }

  /** Keeps a map position on the map disc. */
  clamp(x: number, z: number): Spot {
    if (!this.onMap) return { x, z };
    const [ox, oz] = this.t.Origin;
    const dx = x - ox;
    const dz = z - oz;
    const r = Math.hypot(dx, dz);
    const R = this.t.Radius;
    return r <= R ? { x, z } : { x: ox + (dx * R) / r, z: oz + (dz * R) / r };
  }

  toSave(): SceneSave {
    return { scene: this.scene };
  }

  restore(s: SceneSave | undefined): void {
    this.scene = s?.scene === 'map' ? 'map' : s?.scene === 'city' && this.city ? 'city' : 'forest';
    this.armed = false; // a reload next to a gate must not send the human through it
  }
}
