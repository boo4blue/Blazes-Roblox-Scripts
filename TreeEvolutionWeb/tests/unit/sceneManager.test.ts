// Phase C: forest road gate <-> mini world map (sceneManager.ts).
import { describe, expect, it } from 'vitest';
import { WORLD_MAP, validateWorldMapTuning, type WorldMapTuning } from '../../src/data/worldMapTypes';
import { CITY } from '../../src/data/cityTypes';
import { SceneManager, CITY_AREA, cityLink } from '../../src/game/sceneManager';
import { buildCityLayout } from '../../src/world/city/cityLayout';

const T = WORLD_MAP;
const G = T.ForestGate;
const LAYOUT = buildCityLayout(CITY);
const make = (t: WorldMapTuning = T) => new SceneManager(t, () => ({ x: 0, z: 0 }), cityLink(CITY, LAYOUT));

describe('scene manager', () => {
  it('the forest gate sits Distance from the trunk at AngleDeg', () => {
    const m = make();
    const g = m.forestGate();
    expect(Math.hypot(g.x, g.z)).toBeCloseTo(G.Distance, 6);
    expect(Math.atan2(g.z, g.x)).toBeCloseTo(Math.atan2(Math.sin((G.AngleDeg * Math.PI) / 180), Math.cos((G.AngleDeg * Math.PI) / 180)), 6);
  });

  it('stepping on the forest gate goes to the map, next to the forest gate there; back again by the map gate', () => {
    const m = make();
    const g = m.forestGate();
    expect(m.update(g.x + G.TriggerRadius + 0.1, g.z)).toBeNull();
    const s = m.update(g.x, g.z)!;
    expect(s.kind).toBe('enter');
    if (s.kind !== 'enter') return;
    expect(s.scene).toBe('map');
    expect(m.onMap).toBe(true);
    expect(m.speedScale()).toBe(T.SpeedMultiplier);
    const fg = m.mapGate(m.area('forest')!);
    expect(Math.hypot(s.x - fg.x, s.z - fg.z)).toBeCloseTo(T.ArriveOffset, 6);
    // Not straight back: shut until RearmDistance away.
    expect(m.update(fg.x, fg.z)).toBeNull();
    expect(m.update(fg.x + G.RearmDistance + 0.1, fg.z)).toBeNull();
    const back = m.update(fg.x, fg.z)!;
    expect(back.kind === 'enter' && back.scene).toBe('forest');
    expect(m.onMap).toBe(false);
    if (back.kind !== 'enter') return;
    expect(back.banner).toBe('Whispering Forest');
    expect(Math.hypot(back.x - g.x, back.z - g.z)).toBeCloseTo(T.ArriveOffset, 6);
    expect(Math.hypot(back.x, back.z)).toBeLessThan(G.Distance); // towards the trunk
    expect(m.update(g.x, g.z)).toBeNull(); // still shut right after arriving
  });

  it('a gate that is not open yet only says so, once per approach', () => {
    const shut = structuredClone(T) as WorldMapTuning;
    shut.Areas.find((a) => a.Id === CITY_AREA)!.Enterable = false;
    const m = make(shut);
    const g = m.forestGate();
    m.update(g.x, g.z);
    const city = m.area('new_hope')!;
    const cg = m.mapGate(city);
    m.update(cg.x + G.RearmDistance + 1, cg.z); // walk away from the arrival gate: armed
    const s = m.update(cg.x, cg.z)!;
    expect(s).toEqual({ kind: 'closed', area: city });
    expect(m.onMap).toBe(true);
    expect(m.update(cg.x, cg.z)).toBeNull();
  });

  it('keeps the human on the map disc; saves the scene; a reload does not fire a gate', () => {
    const m = make();
    const g = m.forestGate();
    m.update(g.x, g.z);
    const [ox, oz] = T.Origin;
    const c = m.clamp(ox + T.Radius * 3, oz);
    expect(c.x).toBeCloseTo(ox + T.Radius, 6);
    const n = make();
    n.restore(JSON.parse(JSON.stringify(m.toSave())));
    expect(n.onMap).toBe(true);
    const fg = n.mapGate(n.area('forest')!);
    expect(n.update(fg.x, fg.z)).toBeNull();
    n.restore(undefined);
    expect(n.onMap).toBe(false);
  });

  it('the New Hope gate on the map leads into the city; the city gate leads back to the map', () => {
    const m = make();
    const g = m.forestGate();
    m.update(g.x, g.z); // forest -> map, next to the forest gate
    const cg = m.mapGate(m.area(CITY_AREA)!);
    m.update(cg.x + G.RearmDistance + 1, cg.z);
    const s = m.update(cg.x, cg.z)!;
    expect(s.kind === 'enter' && s.scene).toBe('city');
    if (s.kind !== 'enter') return;
    expect(s.banner).toBe('New Hope City');
    expect(m.inCity).toBe(true);
    expect(m.speedScale()).toBe(CITY.SpeedMultiplier);
    const gate = m.cityGate()!;
    expect(gate.x).toBeCloseTo(CITY.Origin[0] + LAYOUT.gate.x, 6);
    expect(Math.hypot(s.x - gate.x, s.z - gate.z)).toBeCloseTo(CITY.ArriveOffset, 6);
    const [ox, oz] = CITY.Origin;
    expect(Math.hypot(s.x - ox, s.z - oz)).toBeLessThan(Math.hypot(gate.x - ox, gate.z - oz)); // towards the city
    // The city gate is shut until the human walks RearmDistance away from it.
    expect(m.update(gate.x, gate.z)).toBeNull();
    expect(m.update(gate.x, gate.z + CITY.Gate.RearmDistance + 0.1)).toBeNull();
    expect(m.update(gate.x, gate.z + CITY.Gate.TriggerRadius + 0.1)).toBeNull();
    const out = m.update(gate.x, gate.z)!;
    expect(out.kind === 'enter' && out.scene).toBe('map');
    if (out.kind !== 'enter') return;
    expect(Math.hypot(out.x - cg.x, out.z - cg.z)).toBeCloseTo(T.ArriveOffset, 6);
    expect(m.update(cg.x, cg.z)).toBeNull(); // not straight back in
  });

  it('saves and restores the city; without a city a saved city falls back to the forest', () => {
    const m = make();
    m.restore({ scene: 'city' });
    expect(m.inCity).toBe(true);
    const g = m.cityGate()!;
    expect(m.update(g.x, g.z)).toBeNull(); // a reload next to the gate does not fire it
    const bare = new SceneManager(T, () => ({ x: 0, z: 0 }));
    bare.restore({ scene: 'city' });
    expect(bare.scene).toBe('forest');
    expect(bare.cityGate()).toBeUndefined();
  });

  it('validation refuses a map with no way back to the forest or gates off the map', () => {
    const bad = (f: (t: WorldMapTuning) => void) => {
      const t = structuredClone(T) as WorldMapTuning;
      f(t);
      return () => validateWorldMapTuning(t);
    };
    expect(bad((t) => (t.Areas = t.Areas.filter((a) => a.Id !== 'forest')))).toThrow(/forest/);
    expect(bad((t) => (t.Areas[0].GateOffset = [t.Radius * 2, 0]))).toThrow(/outside/);
    expect(bad((t) => (t.ForestGate.RearmDistance = 0.1))).toThrow(/RearmDistance/);
  });
});
