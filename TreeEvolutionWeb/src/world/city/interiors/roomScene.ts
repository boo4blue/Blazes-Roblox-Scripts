// One main building's room as its own THREE.Scene (Phase D step 2), drawn while the player's human is inside.
// Floor, walls seen from inside, ceiling, a trim stripe in the shop's colour, a warm ceiling light, a lit exit
// door on the entrance wall and the room's furniture boxes (roomLayout.ts + the building's own file). Props of
// one colour share a merged mesh: few draw calls on purpose (phones).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityTuning, MainBuildingId, RoomTuning } from '../../../data/cityTypes';
import { roomCollide, roomExit, roomOf, roomProps, type Prop, type Spot } from './roomLayout';

export class RoomScene {
  readonly scene = new THREE.Scene();
  readonly root = new THREE.Group();
  readonly room: RoomTuning;
  readonly props: Prop[];
  readonly exit: Spot;

  constructor(
    private t: CityTuning,
    readonly id: MainBuildingId,
  ) {
    const R = t.Rooms;
    const room = (this.room = roomOf(t, id));
    this.props = roomProps(t, id);
    this.exit = roomExit(t, room);
    const [ox, oz] = R.Origin;
    this.root.position.set(ox, 0, oz);
    this.scene.add(this.root);
    this.scene.background = new THREE.Color(room.Wall).multiplyScalar(R.Background);
    this.scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(room.Floor), R.Ambient * room.Bright));
    const lamp = new THREE.PointLight(room.LightColor, R.Light * room.Bright, Math.max(room.Width, room.Depth) * R.LampRange, 1);
    lamp.position.set(ox, room.Height - R.LampDrop, oz);
    this.scene.add(lamp);

    const W = room.Width;
    const D = room.Depth;
    const H = room.Height;
    // Walls + ceiling + floor: a box seen from inside.
    const shell = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [
      new THREE.MeshStandardMaterial({ color: room.Wall, side: THREE.BackSide, roughness: 0.9 }), // +x
      new THREE.MeshStandardMaterial({ color: room.Wall, side: THREE.BackSide, roughness: 0.9 }), // -x
      new THREE.MeshStandardMaterial({ color: room.Wall, side: THREE.BackSide, roughness: 0.9 }), // ceiling
      new THREE.MeshStandardMaterial({ color: room.Floor, side: THREE.BackSide, roughness: 0.8 }), // floor
      new THREE.MeshStandardMaterial({ color: room.Wall, side: THREE.BackSide, roughness: 0.9 }), // +z
      new THREE.MeshStandardMaterial({ color: room.Wall, side: THREE.BackSide, roughness: 0.9 }), // -z
    ]);
    shell.position.y = H / 2;
    shell.name = `room-${id}`;
    this.root.add(shell);
    // Trim stripe round the walls at door-top height.
    const trimMat = new THREE.MeshBasicMaterial({ color: room.Trim, toneMapped: false });
    const [dw, dh] = R.DoorSize;
    const inset = 0.02; // m off the wall: no z-fighting
    const stripe = (w: number, x: number, z: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, R.TrimHeight), trimMat);
      m.position.set(x, dh + R.TrimAboveDoor, z);
      m.rotation.y = ry;
      this.root.add(m);
    };
    stripe(W, 0, -D / 2 + inset, 0);
    stripe(W, 0, D / 2 - inset, Math.PI);
    stripe(D, -W / 2 + inset, 0, Math.PI / 2);
    stripe(D, W / 2 - inset, 0, -Math.PI / 2);
    // Exit door: a lit plane on the entrance wall.
    const door = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), new THREE.MeshBasicMaterial({ color: 0xfff3d6, toneMapped: false }));
    door.position.set(0, dh / 2, -D / 2 + inset * 2);
    door.name = `exit-${id}`;
    this.root.add(door);
    // Furniture, merged per colour and kind.
    const groups = new Map<string, THREE.BufferGeometry[]>();
    for (const p of this.props) {
      const g = new THREE.BoxGeometry(p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0);
      g.translate((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2);
      const key = `${p.glow ? 'g' : 's'}${p.color}`;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(g);
    }
    for (const [key, geos] of groups) {
      const color = key.slice(1);
      const mat = key[0] === 'g' ? new THREE.MeshBasicMaterial({ color, toneMapped: false }) : new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
      this.root.add(new THREE.Mesh(mergeGeometries(geos)!, mat));
    }
  }

  /** Floor height (the room is flat). */
  ground(): number {
    return 0;
  }

  /** Keeps a world point (a body of `radius`) inside the walls and out of the furniture. */
  collide(x: number, z: number, radius: number): Spot {
    const [ox, oz] = this.t.Rooms.Origin;
    const c = roomCollide(this.t, this.room, this.props, x - ox, z - oz, radius);
    return { x: ox + c.x, z: oz + c.z };
  }
}
