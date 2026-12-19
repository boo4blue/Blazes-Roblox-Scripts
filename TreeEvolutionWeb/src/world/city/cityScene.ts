// New Hope City as its own THREE.Scene (Phase D, step 1), drawn instead of the forest while the player's human
// is in the city. Built from cityLayout.ts: one merged mesh for every building (a tiled window texture whose
// windows light up at night through an emissive map), raised sidewalks, road markings with zebra crossings and the
// big diagonal scramble crossing in the centre, street lamps and vending machines (instanced), neon signs
// (neonSigns.ts), a glowing door on each main building and the gate back to the world map. Day / night comes from
// the game's clock (update's colorMix: 1 = day, 0 = night). Few draw calls on purpose: phones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CityTuning } from '../../data/cityTypes';
import type { ForestGateTuning } from '../../data/worldMapTypes';
import { RoadGate } from '../roadGate';
import { FACE_DIR, cityGround, rng, type Building, type CityLayout, type Rect } from './cityLayout';
import { NeonSigns } from './neonSigns';
import { CityCrowdView } from './cityCrowdView';

function windowTextures(t: CityTuning, seed: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const n = t.Render.WindowCells;
  const c = t.Render.WindowCellPx;
  const [rx, ry, rw, rh] = t.Render.WindowRect;
  const lit = t.Look.LitWindows;
  const r = rng(seed);
  const make = (emissive: boolean) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = n * c;
    const g = cv.getContext('2d')!;
    g.fillStyle = emissive ? '#000000' : '#ffffff'; // the frame takes the vertex (facade) colour
    g.fillRect(0, 0, cv.width, cv.height);
    return { cv, g };
  };
  const base = make(false);
  const glow = make(true);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = i * c + c * rx;
      const y = j * c + c * ry;
      const w = c * rw;
      const h = c * rh;
      base.g.fillStyle = '#26303c';
      base.g.fillRect(x, y, w, h);
      if (r() < lit) {
        const warm = r();
        glow.g.fillStyle = warm < 0.6 ? '#ffd9a0' : warm < 0.85 ? '#cfe8ff' : '#ff9ec8';
        glow.g.globalAlpha = 0.55 + r() * 0.45;
        glow.g.fillRect(x, y, w, h);
        glow.g.globalAlpha = 1;
      }
    }
  }
  const tex = (cv: HTMLCanvasElement) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  };
  return { map: tex(base.cv), emissive: tex(glow.cv) };
}

/** Walls + roof of one building with window UVs (one texture repeat = WindowCells² windows) and its facade colour. */
function buildingGeometry(b: Building, color: THREE.Color, t: CityTuning, y0: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const sx = t.Render.WindowCells * t.Heights.WindowSpacing;
  const sy = t.Render.WindowCells * t.Heights.FloorHeight;
  const top = y0 + b.h;
  const quad = (p: number[][], n: number[], u: number[][], shade: number) => {
    const base = pos.length / 3;
    for (let i = 0; i < 4; i++) {
      pos.push(...p[i]);
      nor.push(...n);
      uv.push(...u[i]);
      col.push(color.r * shade, color.g * shade, color.b * shade);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const W = b.x1 - b.x0;
  const D = b.z1 - b.z0;
  const ox = (b.seed % t.Render.WindowCells) / t.Render.WindowCells; // windows start somewhere different on every building
  const v1 = b.h / sy;
  // south (-z), east (+x), north (+z), west (-x); counter-clockwise seen from outside
  quad([[b.x0, y0, b.z0], [b.x0, top, b.z0], [b.x1, top, b.z0], [b.x1, y0, b.z0]].map((q) => q) as number[][], [0, 0, -1], [[ox + W / sx, 0], [ox + W / sx, v1], [ox, v1], [ox, 0]], 0.92);
  quad([[b.x1, y0, b.z0], [b.x1, top, b.z0], [b.x1, top, b.z1], [b.x1, y0, b.z1]], [1, 0, 0], [[ox + D / sx, 0], [ox + D / sx, v1], [ox, v1], [ox, 0]], 1);
  quad([[b.x1, y0, b.z1], [b.x1, top, b.z1], [b.x0, top, b.z1], [b.x0, y0, b.z1]], [0, 0, 1], [[ox + W / sx, 0], [ox + W / sx, v1], [ox, v1], [ox, 0]], 0.85);
  quad([[b.x0, y0, b.z1], [b.x0, top, b.z1], [b.x0, top, b.z0], [b.x0, y0, b.z0]], [-1, 0, 0], [[ox + D / sx, 0], [ox + D / sx, v1], [ox, v1], [ox, 0]], 0.78);
  const frame = [0.002, 0.002]; // a frame pixel: plain roof
  quad([[b.x0, top, b.z0], [b.x0, top, b.z1], [b.x1, top, b.z1], [b.x1, top, b.z0]], [0, 1, 0], [frame, frame, frame, frame], 0.62);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

function flat(r: Rect, y: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0);
  g.rotateX(-Math.PI / 2);
  g.translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);
  return g;
}

export class CityScene {
  readonly scene = new THREE.Scene();
  readonly root = new THREE.Group();
  readonly gate: RoadGate;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private buildingMat: THREE.MeshStandardMaterial;
  private lampMat: THREE.MeshBasicMaterial;
  private doorMat: THREE.MeshBasicMaterial;
  private signs: NeonSigns;
  /** Phase D step 3: pedestrians on the sidewalks. */
  readonly crowd: CityCrowdView;
  private time = 0;
  private daySky: THREE.Color;
  private nightSky: THREE.Color;
  private sky = new THREE.Color();
  /** 0 = day, 1 = night (last update). */
  night = 0;

  constructor(
    private t: CityTuning,
    readonly layout: CityLayout,
    gateTuning: ForestGateTuning,
  ) {
    const L = t.Look;
    this.daySky = new THREE.Color(L.DaySky);
    this.nightSky = new THREE.Color(L.NightSky);
    this.scene.background = this.sky.copy(this.daySky);
    this.scene.fog = new THREE.Fog(this.sky.getHex(), L.FogNear, L.FogFar);
    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a4640, L.DayLight);
    this.sun = new THREE.DirectionalLight(0xfff0dc, L.DayLight);
    const [ox, oz] = t.Origin;
    const [sx, sy, sz] = t.Render.SunOffset;
    this.sun.position.set(ox + sx, sy, oz + sz);
    this.sun.target.position.set(ox, 0, oz);
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.root.position.set(ox, 0, oz);
    this.scene.add(this.root);
    const sw = t.Grid.SidewalkHeight;

    // Roads + sidewalks
    const gm = t.Render.GroundMargin;
    const ground = flat({ x0: -layout.halfX - gm, x1: layout.halfX + gm, z0: -layout.halfZ - gm, z1: layout.halfZ + gm }, 0);
    this.root.add(new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ color: L.Asphalt, roughness: 0.95 })));
    const walks = mergeGeometries(
      layout.blocks.map((b) => {
        const g = new THREE.BoxGeometry(b.x1 - b.x0, sw, b.z1 - b.z0);
        g.translate((b.x0 + b.x1) / 2, sw / 2, (b.z0 + b.z1) / 2);
        return g;
      }),
    )!;
    this.root.add(new THREE.Mesh(walks, new THREE.MeshStandardMaterial({ color: L.Sidewalk, roughness: 0.9 })));
    this.root.add(this.markings());

    // Buildings
    const tex = windowTextures(t, 0x9e3779b9);
    this.buildingMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.map, emissiveMap: tex.emissive, emissive: 0xffffff, emissiveIntensity: L.WindowDay, roughness: 0.8, metalness: 0.05 });
    const facades = L.Facades.map((c) => new THREE.Color(c));
    const geos = layout.buildings.map((b) => {
      const c = b.main ? new THREE.Color(t.MainBuildings.find((m) => m.Id === b.main)!.Color) : facades[b.facade];
      return buildingGeometry(b, c, t, sw);
    });
    const city = new THREE.Mesh(mergeGeometries(geos)!, this.buildingMat);
    city.name = 'city-buildings';
    this.root.add(city);

    // Signs
    this.signs = new NeonSigns(t, layout.signs.map((s) => ({ ...s, y: s.y + sw })));
    this.root.add(this.signs.group);

    // Lamps, vending machines, doors
    this.lampMat = new THREE.MeshBasicMaterial({ color: L.Lamp, toneMapped: false });
    const P = t.Props;
    const poleGeo = new THREE.CylinderGeometry(P.LampPole, P.LampPole * 1.2, t.Street.LampHeight, 6);
    const headGeo = new THREE.BoxGeometry(...P.LampHead);
    const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.6 }), layout.lamps.length);
    const heads = new THREE.InstancedMesh(headGeo, this.lampMat, layout.lamps.length);
    const m4 = new THREE.Matrix4();
    layout.lamps.forEach((p, i) => {
      poles.setMatrixAt(i, m4.makeTranslation(p.x, sw + t.Street.LampHeight / 2, p.z));
      heads.setMatrixAt(i, m4.makeTranslation(p.x, sw + t.Street.LampHeight, p.z));
    });
    this.root.add(poles, heads);
    const vend = new THREE.InstancedMesh(new THREE.BoxGeometry(...P.VendingSize), new THREE.MeshBasicMaterial({ toneMapped: false }), Math.max(1, layout.vending.length));
    const vcol = L.Vending.map((c) => new THREE.Color(c));
    layout.vending.forEach((v, i) => {
      const [dx] = FACE_DIR[v.face];
      m4.makeRotationY(dx !== 0 ? Math.PI / 2 : 0).setPosition(v.x, sw + P.VendingSize[1] / 2, v.z);
      vend.setMatrixAt(i, m4);
      vend.setColorAt(i, vcol[v.color]);
    });
    vend.count = layout.vending.length;
    this.root.add(vend);
    this.doorMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, toneMapped: false });
    for (const d of layout.doors) {
      const [dx, dz] = FACE_DIR[d.face];
      const [dw, dh] = P.DoorSize;
      const back = P.MainDoorOut - P.DoorInset; // from the trigger back to just in front of the facade
      const door = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), this.doorMat);
      door.position.set(d.x - dx * back, sw + dh / 2, d.z - dz * back);
      door.rotation.y = Math.atan2(dx, dz);
      door.name = `door-${d.id}`;
      this.root.add(door);
    }

    // Pedestrians.
    this.crowd = new CityCrowdView(t, layout, sw);
    this.root.add(this.crowd.group);

    // The gate out to the world map, facing into the city.
    this.gate = new RoadGate(gateTuning, t.Gate.Color, t.Gate.TriggerRadius);
    this.gate.place(layout.gate.x, 0, layout.gate.z, Math.PI / 2);
    this.root.add(this.gate.group);
  }

  /** Zebra crossings round every intersection, the scramble crossing's diagonals, dashed centre lines. */
  private markings(): THREE.Mesh {
    const l = this.layout;
    const parts: THREE.BufferGeometry[] = [];
    const M = this.t.Markings;
    const MARK_Y = M.Y;
    const z = { stripe: M.ZebraStripe, gap: M.ZebraGap, depth: M.ZebraDepth };
    const DASH = { len: M.DashLength, gap: M.DashGap, width: M.DashWidth };
    const stripes = (r: Rect, alongX: boolean) => {
      const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
      for (let a = z.gap / 2; a + z.stripe <= len; a += z.stripe + z.gap) {
        parts.push(alongX ? flat({ x0: r.x0 + a, x1: r.x0 + a + z.stripe, z0: r.z0, z1: r.z1 }, MARK_Y) : flat({ z0: r.z0 + a, z1: r.z0 + a + z.stripe, x0: r.x0, x1: r.x1 }, MARK_Y));
      }
    };
    for (const gx of l.gapsX) {
      for (const gz of l.gapsZ) {
        const box: Rect = { x0: gx.start, x1: gx.start + gx.width, z0: gz.start, z1: gz.start + gz.width };
        // a crossing on each side of the intersection, across the road that leaves it
        stripes({ x0: box.x0, x1: box.x1, z0: box.z1, z1: box.z1 + z.depth }, true);
        stripes({ x0: box.x0, x1: box.x1, z0: box.z0 - z.depth, z1: box.z0 }, true);
        stripes({ z0: box.z0, z1: box.z1, x0: box.x1, x1: box.x1 + z.depth }, false);
        stripes({ z0: box.z0, z1: box.z1, x0: box.x0 - z.depth, x1: box.x0 }, false);
      }
    }
    // Scramble crossing: stripes along both diagonals of the centre intersection.
    const c = l.crossing;
    const cx = (c.x0 + c.x1) / 2;
    const cz = (c.z0 + c.z1) / 2;
    const diag = Math.hypot(c.x1 - c.x0, c.z1 - c.z0);
    for (const ang of [Math.atan2(c.z1 - c.z0, c.x1 - c.x0), Math.atan2(c.z1 - c.z0, -(c.x1 - c.x0))]) {
      for (let a = -diag / 2 + z.gap; a + z.stripe <= diag / 2 - z.gap; a += z.stripe + z.gap) {
        const g = new THREE.PlaneGeometry(z.stripe, z.depth);
        g.rotateX(-Math.PI / 2);
        g.rotateY(-ang);
        g.translate(cx + Math.cos(ang) * (a + z.stripe / 2), MARK_Y * 1.5, cz + Math.sin(ang) * (a + z.stripe / 2));
        parts.push(g);
      }
    }
    // Dashed centre lines down the middle of every road (stopping before intersections).
    const blocksX = l.gapsX.slice(0, -1).map((g, i) => ({ a: g.start + g.width, b: l.gapsX[i + 1].start }));
    const blocksZ = l.gapsZ.slice(0, -1).map((g, i) => ({ a: g.start + g.width, b: l.gapsZ[i + 1].start }));
    for (const gz of l.gapsZ) {
      const mz = gz.start + gz.width / 2;
      for (const seg of blocksX) for (let x = seg.a + DASH.gap; x + DASH.len <= seg.b - DASH.gap; x += DASH.len + DASH.gap) parts.push(flat({ x0: x, x1: x + DASH.len, z0: mz - DASH.width / 2, z1: mz + DASH.width / 2 }, MARK_Y));
    }
    for (const gx of l.gapsX) {
      const mx = gx.start + gx.width / 2;
      for (const seg of blocksZ) for (let zz = seg.a + DASH.gap; zz + DASH.len <= seg.b - DASH.gap; zz += DASH.len + DASH.gap) parts.push(flat({ z0: zz, z1: zz + DASH.len, x0: mx - DASH.width / 2, x1: mx + DASH.width / 2 }, MARK_Y));
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ color: this.t.Look.Marking, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.name = 'city-markings';
    return mesh;
  }

  /** Ground height at a world point. */
  ground(x: number, z: number): number {
    return cityGround(this.layout, this.t, x - this.t.Origin[0], z - this.t.Origin[1]);
  }

  /** Real time; colorMix from the day / night clock (1 = full day, 0 = full night). */
  update(dt: number, colorMix: number): void {
    const L = this.t.Look;
    const night = Math.min(1, Math.max(0, 1 - colorMix));
    this.night = night;
    this.time += dt;
    this.gate.update(dt);
    this.crowd.update(this.time, night);
    this.sky.copy(this.daySky).lerp(this.nightSky, night);
    (this.scene.fog as THREE.Fog).color.copy(this.sky);
    const light = L.DayLight + (L.NightLight - L.DayLight) * night;
    this.hemi.intensity = light;
    this.sun.intensity = light * (1 - night);
    this.buildingMat.emissiveIntensity = L.WindowDay + (L.WindowNight - L.WindowDay) * night;
    const N = this.t.Neon;
    this.signs.setBrightness(N.DayBrightness + (N.NightBrightness - N.DayBrightness) * night);
    const R = this.t.Render;
    this.lampMat.color.set(L.Lamp).multiplyScalar(R.LampGlow[0] + R.LampGlow[1] * night);
    this.doorMat.color.setScalar(R.DoorGlow[0] + R.DoorGlow[1] * night);
  }
}
