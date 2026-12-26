// Hawk Cliffs' landmarks (the novel's falcons and great eagle on their cliffs, original names): giant
// stick nests with eggs on the mesa's rim, trees on the top bent all one way by the wind, and
// sandstone spires round the cliff foot. Built once. Numbers in worldTuning.json (Landmarks.HawkCliffs).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rgb, WorldTuning } from '../../../data/worldTypes';
import { sharedMaterial, rockMaterial } from '../../../render/materials';
import type { Area } from '../areas';
import { hash2 } from '../noise2';
import { leafyTreeMaterial, paint, treeGeometry } from '../treeModels';
import type { Land } from '../worldHeight';
import { cragGeometry } from './mistveil';
import { areaPoint, flatEnough, rngFor, scatterInArea, windBend } from './place';

const RIM_FROM = 0.5; // area fraction where the top's height is read, and the rim search starts
const RIM_TO = 1.3;
const RIM_STEP = 0.01;
const ANGLE_JITTER = 0.3; // of the even spacing between nests
const NEST_SINK = 0.15; // of a nest's size
const SPIRE_TINT: [number, number] = [0.85, 1.15];
const TREE_TINT: [number, number] = [0.8, 1.05];
const TREE_SINK = 0.4; // m
const UP = new THREE.Vector3(0, 1, 0);
// Nest model, 1 unit across: a bowl, sticks laid round its rim, eggs in it.
const NEST_BOWL = { top: 0.42, bottom: 0.28, height: 0.14 };
const NEST_STICKS = 22;
const NEST_STICK = { radius: 0.025, length: 0.62, ring: 0.42 };
const NEST_EGGS: [number, number][] = [[-0.08, 0.04], [0.09, -0.02], [0.0, -0.12]]; // x, z
const EGG = { radius: 0.085, tall: 1.3 };

export class HawkCliffsLandmarks {
  readonly group = new THREE.Group();
  readonly counts: { nests: number; trees: number; spires: number };
  /** Nest spots [x, ground y, z], for tests and screenshots. */
  readonly nestAt: [number, number, number][];
  /** The top's height (m) read inside the mesa. */
  readonly topHeight: number;

  constructor(t: WorldTuning, land: Land) {
    const hc = t.Landmarks.HawkCliffs;
    const a = land.areas.find((it) => it.t.Id === hc.Area) as Area;
    const seed = t.Landmarks.Seed;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const colour = new THREE.Color();

    // Nests: round the rim, each where the top ends (has dropped RimDrop m), Inset m back.
    const ns = hc.Nests;
    const r = rngFor(seed, 51);
    const step = (Math.PI * 2) / Math.max(1, ns.Count);
    const nests: [number, number, number][] = [];
    let topSum = 0;
    let topN = 0;
    for (let i = 0; i < ns.Count; i++) {
      const ang = step * (i + r.range(-ANGLE_JITTER, ANGLE_JITTER));
      const at = (d: number) => areaPoint(a, Math.cos(ang) * d, Math.sin(ang) * d);
      const [tx, tz] = at(RIM_FROM);
      const top = land.height(tx, tz);
      topSum += top;
      topN++;
      let rim: [number, number] | null = null;
      for (let d = RIM_FROM; d <= RIM_TO; d += RIM_STEP) {
        const [x, z] = at(d);
        if (land.height(x, z) < top - ns.RimDrop) break;
        rim = [x, z];
      }
      if (!rim) continue;
      // Back toward the centre by Inset m.
      const dx = a.cx - rim[0];
      const dz = a.cz - rim[1];
      const l = Math.hypot(dx, dz) || 1;
      const x = rim[0] + (dx / l) * ns.Inset;
      const z = rim[1] + (dz / l) * ns.Inset;
      nests.push([x, land.height(x, z), z]);
    }
    this.topHeight = topN > 0 ? topSum / topN : land.height(a.cx, a.cz);
    const nestMesh = new THREE.InstancedMesh(nestGeometry(ns.TwigColor, ns.EggColor), sharedMaterial('surface'), Math.max(1, nests.length));
    nests.forEach(([x, y, z], i) => {
      const s = r.range(ns.Size[0], ns.Size[1]);
      mat.compose(pos.set(x, y - NEST_SINK * s, z), q.setFromAxisAngle(UP, r.range(0, Math.PI * 2)), scale.set(s, s, s));
      nestMesh.setMatrixAt(i, mat);
    });
    nestMesh.count = nests.length;
    nestMesh.castShadow = true;
    nestMesh.receiveShadow = true;
    nestMesh.computeBoundingSphere();
    this.group.add(nestMesh);

    // Wind-bent trees on the top.
    const bt = hc.BentTrees;
    const br = rngFor(seed, 52);
    const treeSpots = scatterInArea(a, bt.Count, br, bt.From, (x, z) => flatEnough(land.height, x, z, bt.MinNy) && land.height(x, z) > this.topHeight - ns.RimDrop);
    const trees = new THREE.InstancedMesh(treeGeometry('conifer', 'near', t.Trees, 0, (bt.Height[0] + bt.Height[1]) / 2), leafyTreeMaterial(), Math.max(1, treeSpots.length));
    const bend = windBend(bt.WindDeg, bt.Lean);
    const local = new THREE.Matrix4();
    treeSpots.forEach(([x, z], i) => {
      const h = br.range(bt.Height[0], bt.Height[1]);
      local.compose(pos.set(0, 0, 0), q.setFromAxisAngle(UP, br.range(0, Math.PI * 2)), scale.set(h, h, h));
      mat.makeTranslation(x, land.height(x, z) - TREE_SINK, z).multiply(bend).multiply(local);
      trees.setMatrixAt(i, mat);
      const k = br.range(TREE_TINT[0], TREE_TINT[1]);
      trees.setColorAt(i, colour.setRGB(k, k, k));
    });
    trees.count = treeSpots.length;
    trees.castShadow = true;
    trees.receiveShadow = true;
    trees.computeBoundingSphere();
    this.group.add(trees);

    // Spires round the foot.
    const sp = hc.Spires;
    const sr = rngFor(seed, 53);
    const spireSpots = scatterInArea(a, sp.Count, sr, sp.From, (x, z) => land.height(x, z) < this.topHeight - ns.RimDrop);
    const spires = new THREE.InstancedMesh(cragGeometry(), rockMaterial(), Math.max(1, spireSpots.length));
    spireSpots.forEach(([x, z], i) => {
      const h = sr.range(sp.Height[0], sp.Height[1]);
      const w = sr.range(sp.Width[0], sp.Width[1]);
      mat.compose(pos.set(x, land.height(x, z) - sp.Sink, z), q.setFromAxisAngle(UP, sr.range(0, Math.PI * 2)), scale.set(w, h, w));
      spires.setMatrixAt(i, mat);
      const k = sr.range(SPIRE_TINT[0], SPIRE_TINT[1]);
      spires.setColorAt(i, colour.setRGB(sp.Color[0] * k, sp.Color[1] * k, sp.Color[2] * k));
    });
    spires.count = spireSpots.length;
    spires.castShadow = true;
    spires.receiveShadow = true;
    spires.computeBoundingSphere();
    this.group.add(spires);

    this.nestAt = nests;
    this.counts = { nests: nests.length, trees: treeSpots.length, spires: spireSpots.length };
  }
}

/** A stick nest 1 unit across standing on y = 0: a shallow bowl, sticks laid round its rim, eggs in it. */
function nestGeometry(twig: Rgb, egg: Rgb): THREE.BufferGeometry {
  const dark: Rgb = [twig[0] * 0.7, twig[1] * 0.7, twig[2] * 0.7];
  const flat = (g: THREE.BufferGeometry) => {
    const f = g.toNonIndexed();
    f.deleteAttribute('uv');
    f.computeVertexNormals();
    return f;
  };
  const bowl = flat(new THREE.CylinderGeometry(NEST_BOWL.top, NEST_BOWL.bottom, NEST_BOWL.height, 10));
  bowl.translate(0, NEST_BOWL.height / 2, 0);
  const parts = [paint(bowl, dark, twig, 0, NEST_BOWL.height, 0)];
  for (let i = 0; i < NEST_STICKS; i++) {
    const ang = (i / NEST_STICKS) * Math.PI * 2 + hash2(i, 0, 71) * 0.4;
    const s = flat(new THREE.CylinderGeometry(NEST_STICK.radius, NEST_STICK.radius, NEST_STICK.length, 4));
    s.rotateZ(Math.PI / 2 + (hash2(i, 1, 71) - 0.5) * 0.5); // lying down, a little tilted
    s.rotateY(-ang + Math.PI / 2 + (hash2(i, 2, 71) - 0.5) * 0.6); // along the rim
    const ring = NEST_STICK.ring * (0.9 + 0.2 * hash2(i, 3, 71));
    const y = NEST_BOWL.height * (0.5 + hash2(i, 4, 71));
    s.translate(Math.cos(ang) * ring, y, Math.sin(ang) * ring);
    parts.push(paint(s, dark, twig, 0, NEST_BOWL.height * 1.5, 0));
  }
  for (const [x, z] of NEST_EGGS) {
    const e = flat(new THREE.SphereGeometry(EGG.radius, 8, 6));
    e.scale(1, EGG.tall, 1);
    e.translate(x, NEST_BOWL.height + EGG.radius * 0.6, z);
    parts.push(paint(e, egg, egg, 0, 1, 0));
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('hawk cliffs landmarks: nest did not merge');
  return merged;
}
