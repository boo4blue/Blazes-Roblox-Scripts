// The mini world map (web only, Phase C): its own THREE.Scene, drawn instead of the forest while the
// player's human is on it. A flat grass disc (WORLD_MAP.Radius) around WORLD_MAP.Origin, roads from the
// centre to each area's gate, each area as a small landmark (a tiny forest of leaf-card trees, a tiny town), a glowing gate
// ring per area and a floating name label (with "Opens soon" for areas not open yet). Flat ground: y = 0.
import * as THREE from 'three';
import type { MapArea, WorldMapTuning } from '../data/worldMapTypes';
import { RoadGate } from './roadGate';
import { WorldMapTrees } from '../config/webTuning';
import { WORLD } from '../data/worldTypes';
import { leafyTreeMaterial, treeGeometry } from './terrain/treeModels';

export class WorldMapScene {
  readonly scene = new THREE.Scene();
  private root = new THREE.Group();
  private gates: RoadGate[] = [];

  constructor(private t: WorldMapTuning) {
    const L = t.Look;
    this.scene.background = new THREE.Color(L.SkyColor);
    this.scene.fog = new THREE.Fog(L.SkyColor, L.FogNear, L.FogFar);
    this.scene.add(new THREE.HemisphereLight(0xdff2ff, 0x5a7a3a, 1.4));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
    sun.position.set(t.Origin[0] + 60, 120, t.Origin[1] + 40);
    sun.target.position.set(t.Origin[0], 0, t.Origin[1]);
    this.scene.add(sun, sun.target);
    this.root.position.set(t.Origin[0], 0, t.Origin[1]);
    this.scene.add(this.root);

    const ground = new THREE.Mesh(new THREE.CircleGeometry(t.Radius + 6, 72), new THREE.MeshStandardMaterial({ color: L.GroundColor, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    this.root.add(ground);
    const edge = new THREE.Mesh(new THREE.RingGeometry(t.Radius, t.Radius + 6, 72), new THREE.MeshStandardMaterial({ color: L.EdgeColor, roughness: 1 }));
    edge.rotation.x = -Math.PI / 2;
    edge.position.y = 0.02;
    this.root.add(edge);

    const road = new THREE.MeshStandardMaterial({ color: L.RoadColor, roughness: 1 });
    for (const a of t.Areas) {
      const gx = a.Centre[0] + a.GateOffset[0];
      const gz = a.Centre[1] + a.GateOffset[1];
      this.road(0, 0, gx, gz, road);
      if (a.Id === 'forest') this.forest(a);
      else this.town(a);
      const gate = new RoadGate(t.ForestGate, a.Enterable ? t.ForestGate.Color : '#b8b0a0');
      gate.place(gx, 0, gz, Math.atan2(-gz, -gx));
      this.root.add(gate.group);
      this.gates.push(gate);
      this.label(a);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(L.RoadWidth * 1.4, L.RoadWidth * 1.4, 0.05, 24), road);
    hub.position.y = 0.04;
    this.root.add(hub);
  }

  /** Map ground height (flat). */
  ground(): number {
    return 0;
  }

  update(dt: number): void {
    for (const g of this.gates) g.update(dt);
  }

  private road(x0: number, z0: number, x1: number, z1: number, mat: THREE.Material): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, this.t.Look.RoadWidth), mat);
    m.position.set((x0 + x1) / 2, 0.03, (z0 + z1) / 2);
    m.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    this.root.add(m);
  }

  /** A tiny forest: rings of the forest's own leaf-card trees (conifers and broadleaves), one big broadleaf in the
   *  middle (user 2026-12-20: every tree in the new leaf style). Sizes: WorldMapTrees in webTuning.ts. */
  private forest(a: MapArea): void {
    const [cx, cz] = a.Centre;
    const T = WorldMapTrees;
    const spots: { kind: 'conifer' | 'broadleaf'; x: number; z: number; h: number }[] = [];
    let n = 0;
    for (let ring = 1; ring <= 3; ring++) {
      const r = (a.Size / 2) * (ring / 3);
      const count = 6 * ring;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + ring * 0.4;
        const j = ((n * 7919) % 13) / 13;
        const kind = n++ % 3 === 0 ? 'broadleaf' : 'conifer';
        spots.push({ kind, x: cx + Math.cos(ang) * r, z: cz + Math.sin(ang) * r, h: T.height * (T.jitter[0] + (T.jitter[1] - T.jitter[0]) * j) });
      }
    }
    spots.push({ kind: 'broadleaf', x: cx, z: cz, h: T.bigHeight });
    const material = leafyTreeMaterial();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const kind of ['conifer', 'broadleaf'] as const) {
      const mine = spots.filter((s) => s.kind === kind);
      const mesh = new THREE.InstancedMesh(treeGeometry(kind, 'near', WORLD.Trees, 0, T.height), material, mine.length);
      mine.forEach((s, i) => {
        q.setFromAxisAngle(up, i * 2.39996);
        m.compose(new THREE.Vector3(s.x, 0, s.z), q, new THREE.Vector3(s.h, s.h, s.h));
        mesh.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
  }

  /** A tiny town: a square of houses with roofs and a tall hall in the middle. */
  private town(a: MapArea): void {
    const [cx, cz] = a.Centre;
    const wall = new THREE.MeshStandardMaterial({ color: 0xe8dcc2, roughness: 0.9 });
    const roof = new THREE.MeshStandardMaterial({ color: a.Color, roughness: 0.8 });
    const half = a.Size / 2;
    const step = a.Size / 4;
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        if (i > 0 && i < 4 && j > 0 && j < 4) continue; // houses round the edge
        const x = cx - half + i * step;
        const z = cz - half + j * step;
        const h = 1.6 + ((i * 3 + j * 5) % 4) * 0.4;
        const box = new THREE.Mesh(new THREE.BoxGeometry(2.6, h, 2.6), wall);
        box.position.set(x, h / 2, z);
        const r = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.4, 4), roof);
        r.position.set(x, h + 0.7, z);
        r.rotation.y = Math.PI / 4;
        this.root.add(box, r);
      }
    }
    const hall = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), wall);
    hall.position.set(cx, 2.5, cz);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 3.5, 4), roof);
    spire.position.set(cx, 6.75, cz);
    spire.rotation.y = Math.PI / 4;
    this.root.add(hall, spire);
  }

  /** Name (and note) on a canvas sprite above the area. */
  private label(a: MapArea): void {
    const L = this.t.Look;
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 160;
    const g = cv.getContext('2d')!;
    g.fillStyle = 'rgba(14, 28, 20, 0.72)';
    g.beginPath();
    g.roundRect(8, 8, 496, 144, 28);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = 'bold 54px sans-serif';
    g.fillText(a.Name, 256, 74);
    g.fillStyle = a.Enterable ? '#9fe6a0' : '#f3d08a';
    g.font = '38px sans-serif';
    g.fillText(a.Note, 256, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false }));
    s.scale.set(L.LabelScale, (L.LabelScale * 160) / 512, 1);
    s.position.set(a.Centre[0], L.LabelHeight, a.Centre[1]);
    this.root.add(s);
  }
}
