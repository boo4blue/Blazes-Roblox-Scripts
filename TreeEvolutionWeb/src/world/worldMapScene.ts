// The mini world map (web only, Phase C): its own THREE.Scene, drawn instead of the forest while the
// player's human is on it. A flat grass disc (WORLD_MAP.Radius) around WORLD_MAP.Origin, roads from the
// centre to each area's gate, each area as a small landmark (a tiny forest, a tiny town), a glowing gate
// ring per area and a floating name label (with "Opens soon" for areas not open yet). Flat ground: y = 0.
import * as THREE from 'three';
import type { MapArea, WorldMapTuning } from '../data/worldMapTypes';
import { RoadGate } from './roadGate';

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

  /** A tiny forest: cone trees in rings, one big glowing tree in the middle. */
  private forest(a: MapArea): void {
    const [cx, cz] = a.Centre;
    const leaf = new THREE.MeshStandardMaterial({ color: a.Color, roughness: 0.9 });
    const bark = new THREE.MeshStandardMaterial({ color: 0x5b4330, roughness: 0.9 });
    const cone = new THREE.ConeGeometry(1.4, 4, 8);
    const trunk = new THREE.CylinderGeometry(0.25, 0.3, 1.2, 6);
    let n = 0;
    for (let ring = 1; ring <= 3; ring++) {
      const r = (a.Size / 2) * (ring / 3);
      const count = 6 * ring;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + ring * 0.4;
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;
        const s = 0.8 + 0.4 * (((n++ * 7919) % 13) / 13);
        const t = new THREE.Mesh(trunk, bark);
        t.position.set(x, 0.6 * s, z);
        t.scale.setScalar(s);
        const c = new THREE.Mesh(cone, leaf);
        c.position.set(x, (1.2 + 2) * s, z);
        c.scale.setScalar(s);
        this.root.add(t, c);
      }
    }
    const big = new THREE.Mesh(new THREE.ConeGeometry(2.6, 8, 10), new THREE.MeshStandardMaterial({ color: 0x7fd36b, emissive: 0x2f6a24, emissiveIntensity: 0.6 }));
    big.position.set(cx, 5.2, cz);
    const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 2, 8), bark);
    bt.position.set(cx, 1, cz);
    this.root.add(big, bt);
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
