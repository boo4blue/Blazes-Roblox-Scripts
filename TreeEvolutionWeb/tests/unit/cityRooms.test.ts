// Phase D step 2: main building rooms (world/city/interiors/) and walking in and out through their doors.
import { describe, expect, it } from 'vitest';
import { CITY, validateCityTuning, type CityTuning, type MainBuildingId } from '../../src/data/cityTypes';
import { WORLD_MAP } from '../../src/data/worldMapTypes';
import { SceneManager, cityLink } from '../../src/game/sceneManager';
import { buildCityLayout } from '../../src/world/city/cityLayout';
import { roomArrive, roomCollide, roomExit, roomOf, roomProps } from '../../src/world/city/interiors/roomLayout';

const IDS: MainBuildingId[] = ['konbini', 'ramen', 'hunter'];
const R = CITY.Rooms;
const L = buildCityLayout(CITY);
const inSolid = (id: MainBuildingId, x: number, z: number, r: number) =>
  roomProps(CITY, id).some((p) => p.solid && x > p.x0 - r && x < p.x1 + r && z > p.z0 - r && z < p.z1 + r);

describe('city rooms', () => {
  for (const id of IDS) {
    it(`${id}: furniture inside the walls, arrival and exit clear of it`, () => {
      const room = roomOf(CITY, id);
      const props = roomProps(CITY, id);
      expect(props.length).toBeGreaterThan(3);
      for (const p of props) {
        expect(p.x0).toBeGreaterThanOrEqual(-room.Width / 2 - 1e-9);
        expect(p.x1).toBeLessThanOrEqual(room.Width / 2 + 1e-9);
        expect(p.z0).toBeGreaterThanOrEqual(-room.Depth / 2 - 1e-9);
        expect(p.z1).toBeLessThanOrEqual(room.Depth / 2 + 1e-9);
        expect(p.y1).toBeLessThanOrEqual(room.Height);
      }
      const a = roomArrive(CITY, room);
      const e = roomExit(CITY, room);
      expect(inSolid(id, a.x, a.z, CITY.HumanRadius)).toBe(false);
      expect(inSolid(id, e.x, e.z, CITY.HumanRadius)).toBe(false);
      expect(a.z - e.z).toBeGreaterThan(R.ExitTrigger); // arriving does not stand on the exit
      expect(a.z - e.z).toBeLessThan(R.ExitRearm); // a step further in re-arms it
    });
  }

  it('collision keeps the human inside the walls and out of solid furniture', () => {
    const room = roomOf(CITY, 'konbini');
    const props = roomProps(CITY, 'konbini');
    expect(roomCollide(CITY, room, props, 999, -999, 0.35)).toEqual({ x: room.Width / 2 - R.WallInset, z: -room.Depth / 2 + R.WallInset });
    const shelf = props.find((p) => p.name === 'shelf-0')!;
    const c = roomCollide(CITY, room, props, (shelf.x0 + shelf.x1) / 2, (shelf.z0 + shelf.z1) / 2, 0.35);
    expect(inSolid('konbini', c.x, c.z, 0.34)).toBe(false);
  });

  it('the hunter hall has a ring with posts and ropes, dummies and a desk', () => {
    const names = roomProps(CITY, 'hunter').map((p) => p.name);
    expect(names).toContain('ring');
    expect(names).toContain('desk');
    expect(names.filter((n) => n?.startsWith('dummy-')).length).toBe(CITY.Hunter.Dummies);
  });

  it('a city door leads into its room; the exit leads back out in front of that door', () => {
    const m = new SceneManager(WORLD_MAP, () => ({ x: 0, z: 0 }), cityLink(CITY, L));
    m.restore({ scene: 'city' });
    m.update(0, 0); // far from everything: armed
    for (const id of IDS) {
      const door = m.cityDoor(id)!;
      const s = m.update(door.x, door.z)!;
      expect(s.kind === 'enter' && s.scene).toBe('room');
      if (s.kind !== 'enter') return;
      expect(s.room).toBe(id);
      expect(s.banner).toBe(CITY.MainBuildings.find((b) => b.Id === id)!.Name);
      expect(m.inRoom && m.room).toBe(id);
      expect(m.speedScale()).toBe(CITY.SpeedMultiplier);
      const ex = m.roomExit(id)!;
      expect(m.update(s.x, s.z)).toBeNull(); // arriving: shut
      expect(m.update(ex.x, ex.z)).toBeNull(); // still shut until you walk in ExitRearm
      expect(m.update(ex.x, ex.z + R.ExitRearm + 0.1)).toBeNull();
      const out = m.update(ex.x, ex.z)!;
      expect(out.kind === 'enter' && out.scene).toBe('city');
      if (out.kind !== 'enter') return;
      expect(Math.hypot(out.x - door.x, out.z - door.z)).toBeCloseTo(CITY.Doors.ArriveOut, 6);
      expect(m.update(door.x, door.z)).toBeNull(); // not straight back in
      m.update(0, 0); // re-arm for the next door (the origin is a road crossing, far from every door)
    }
  });

  it('saves and restores the room; an unknown room falls back to the forest', () => {
    const m = new SceneManager(WORLD_MAP, () => ({ x: 0, z: 0 }), cityLink(CITY, L));
    m.restore({ scene: 'room', room: 'ramen' });
    expect(m.inRoom && m.room).toBe('ramen');
    expect(m.toSave()).toEqual({ scene: 'room', room: 'ramen' });
    const ex = m.roomExit('ramen')!;
    expect(m.update(ex.x, ex.z)).toBeNull(); // a reload never fires the exit
    m.restore({ scene: 'room', room: 'nope' as MainBuildingId });
    expect(m.scene).toBe('forest');
  });

  it('validation refuses a main building without a room and a room too small to arrive in', () => {
    const bad = (f: (t: CityTuning) => void) => {
      const t = structuredClone(CITY) as CityTuning;
      f(t);
      return () => validateCityTuning(t);
    };
    expect(bad((t) => (t.Rooms.List = t.Rooms.List.filter((r) => r.Id !== 'ramen')))).toThrow(/no room/);
    expect(bad((t) => (t.Rooms.List[0].Depth = 3))).toThrow(/too small/);
    expect(bad((t) => (t.Doors.RearmDistance = 0.5))).toThrow(/Doors/);
  });
});
