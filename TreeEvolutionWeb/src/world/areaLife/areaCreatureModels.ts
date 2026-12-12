// Low-poly models of the areas' animals and their bosses (web only, step C part 4), built from simple
// shapes and returned as PropMeshes so they plug into InteractableProp / Creature like the core's hares.
// Forward is +x, up is +y, about 1 m long before Size. A hopping animal stands on y = 0; a flyer is centred
// on y = 0 (its root flies) and keeps its wings in the wing slots so Creature flaps them. Each boss is a
// different, evolved body (crown, crystals, sigil, garden on its back…), not a scaled-up copy.
// Shapes and proportions are model constants; colours and sizes come from areaLifeTuning.json. Boxes in the
// builders are drawn as balls of the same extents (rounded), except glowing markings.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AreaKindTuning, AreaLifeColors, Rgb } from '../../data/areaLifeTypes';
import type { MaterialKind } from '../../render/materials';
import { SLOT, type MeshArrays, type PropMeshes } from '../../wasm/coreBridge';

type SlotName = 'surface' | 'emissive' | 'wingLeft' | 'wingRight';
type Shape = 'ball' | 'box' | 'cone' | 'cyl';

interface Part {
  shape: Shape;
  color: Rgb;
  slot?: SlotName; // default surface
  at: [number, number, number];
  size: [number, number, number]; // full extents (ball: diameters)
  rot?: [number, number, number]; // Euler XYZ, radians
}

const SELECT_RADIUS = 0.6; // × Size

function shapeGeometry(s: Shape): THREE.BufferGeometry {
  if (s === 'ball') return new THREE.IcosahedronGeometry(0.5, 1);
  if (s === 'box') return new THREE.BoxGeometry(1, 1, 1);
  if (s === 'cone') return new THREE.ConeGeometry(0.5, 1, 6);
  return new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
}

/** Body parts are rounded like the body (user: "any blocky legs or anything make them look like the rest of the
 *  body"): a box that is not a glowing marking is built as a ball of the same extents. */
function rounded(p: Part): Part {
  return p.shape === 'box' && p.slot !== 'emissive' ? { ...p, shape: 'ball' } : p;
}

/** Merges the parts of one slot into flat-shaded MeshArrays (scaled by `scale`). */
function bake(parts: Part[], scale: number): MeshArrays | null {
  if (parts.length === 0) return null;
  const geos = parts.map(rounded).map((p) => {
    const raw = shapeGeometry(p.shape);
    const g = raw.index ? raw.toNonIndexed() : raw; // the icosahedron already is
    g.deleteAttribute('uv');
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...p.at).multiplyScalar(scale),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))),
      new THREE.Vector3(...p.size).multiplyScalar(scale),
    );
    g.applyMatrix4(m);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(p.color, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  });
  const merged = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  merged.computeVertexNormals(); // non-indexed: one normal per face (faceted look)
  const positions = merged.getAttribute('position').array as Float32Array;
  const normals = merged.getAttribute('normal').array as Float32Array;
  const colors = merged.getAttribute('color').array as Float32Array;
  const count = positions.length / 3;
  const indices = new Uint32Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  return { positions, normals, colors, windWeight: new Float32Array(count), indices };
}

/** Builder helpers: mirrored pairs along z. */
function pair(p: Part): Part[] {
  const m: Part = { ...p, at: [p.at[0], p.at[1], -p.at[2]], rot: p.rot ? [-p.rot[0], -p.rot[1], p.rot[2]] : undefined };
  if (p.slot === 'wingLeft') m.slot = 'wingRight';
  return [p, m];
}

function legs(c: Rgb, xs: number[], z: number, top: number, len: number, w: number, splay = 0): Part[] {
  return xs.flatMap((x) => pair({ shape: 'box', color: c, at: [x, top - len / 2, z], size: [w, len, w], rot: [splay, 0, 0] }));
}

// ---- The animals ------------------------------------------------------------------------------

function toad(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [0, 0.24, 0], size: [0.75, 0.42, 0.62] },
    { shape: 'ball', color: c.Belly, at: [0.05, 0.16, 0], size: [0.62, 0.26, 0.52] },
    { shape: 'ball', color: c.Body, at: [0.34, 0.3, 0], size: [0.38, 0.26, 0.5] },
    ...pair({ shape: 'ball', color: c.Body, at: [0.36, 0.43, 0.15], size: [0.16, 0.16, 0.16] }),
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.42, 0.45, 0.16], size: [0.08, 0.08, 0.08] }),
    ...pair({ shape: 'box', color: c.Body, at: [-0.22, 0.08, 0.3], size: [0.36, 0.12, 0.14], rot: [0, 0.5, 0] }), // hind legs
    ...pair({ shape: 'box', color: c.Body, at: [0.28, 0.07, 0.26], size: [0.1, 0.14, 0.1] }),
  ];
  if (boss) {
    // A crown of bone spurs, a ridge of glowing warts and a jaw of teeth.
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.28;
      p.push({ shape: 'cone', color: c.Accent, at: [0.3 - Math.abs(a) * 0.2, 0.52, a * 0.7], size: [0.07, 0.26 - Math.abs(a) * 0.2, 0.07], rot: [a, 0, -0.2] });
    }
    for (let i = 0; i < 6; i++) p.push({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [-0.25 + i * 0.09, 0.44 - Math.abs(i - 2.5) * 0.02, (i % 2 ? 1 : -1) * 0.12], size: [0.07, 0.07, 0.07] });
    for (let i = 0; i < 6; i++) p.push({ shape: 'cone', color: c.Accent, at: [0.5, 0.2, -0.2 + i * 0.08], size: [0.04, 0.08, 0.04], rot: [Math.PI, 0, 0] });
    p.push({ shape: 'ball', color: c.Belly, at: [0.42, 0.19, 0], size: [0.3, 0.12, 0.5] }); // throat sac
  }
  return p;
}

function beetle(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [-0.05, 0.22, 0], size: [0.7, 0.3, 0.48] },
    { shape: 'ball', color: c.Belly, at: [-0.05, 0.15, 0], size: [0.66, 0.14, 0.44] },
    { shape: 'ball', color: c.Accent, at: [0.33, 0.18, 0], size: [0.22, 0.16, 0.22] },
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.42, 0.21, 0.07], size: [0.05, 0.05, 0.05] }),
    ...pair({ shape: 'box', color: c.Accent, at: [0.48, 0.3, 0.06], size: [0.2, 0.02, 0.02], rot: [0, 0.3, 0.6] }), // antennae
    ...legs(c.Accent, [-0.2, 0, 0.18], 0.22, 0.12, 0.2, 0.045, 0.9),
  ];
  for (let i = 0; i < 3; i++) p.push({ shape: 'cone', color: c.Glow, slot: 'emissive', at: [-0.2 + i * 0.12, 0.38, (i - 1) * 0.08], size: [0.06, 0.12, 0.06], rot: [(i - 1) * 0.3, 0, 0] });
  if (boss) {
    // Armoured in living crystal: tall spires, a horn and mandibles.
    const spires: [number, number, number, number][] = [
      [-0.15, 0, 0.42, 0],
      [-0.3, 0.14, 0.3, 0.35],
      [-0.3, -0.14, 0.3, -0.35],
      [0, 0.16, 0.26, 0.4],
      [0, -0.16, 0.26, -0.4],
      [-0.45, 0, 0.24, 0],
    ];
    for (const [x, z, h, tilt] of spires) p.push({ shape: 'cone', color: c.Glow, slot: 'emissive', at: [x, 0.34 + h / 2, z], size: [0.12, h, 0.12], rot: [tilt, 0, 0.15] });
    p.push({ shape: 'cone', color: c.Accent, at: [0.5, 0.33, 0], size: [0.08, 0.32, 0.08], rot: [0, 0, -1.0] });
    p.push(...pair({ shape: 'cone', color: c.Accent, at: [0.48, 0.14, 0.08], size: [0.05, 0.2, 0.05], rot: [0.6, 0, -1.5] }));
  }
  return p;
}

function spider(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [-0.22, 0.3, 0], size: [0.46, 0.38, 0.42] },
    { shape: 'ball', color: c.Body, at: [0.12, 0.24, 0], size: [0.28, 0.2, 0.26] },
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.25, 0.28, 0.05], size: [0.045, 0.045, 0.045] }),
  ];
  // Eight legs, two segments each: up and out, then down to the ground.
  for (const [x, yaw] of [
    [0.2, 0.5],
    [0.12, 0.2],
    [0.04, -0.2],
    [-0.04, -0.55],
  ] as [number, number][]) {
    const r = 0.38;
    const kx = x + Math.sin(yaw) * r * 0.6;
    const kz = 0.12 + Math.cos(yaw) * r * 0.6;
    p.push(...pair({ shape: 'box', color: c.Belly, at: [(x + kx) / 2, 0.36, (0.12 + kz) / 2], size: [0.035, 0.035, r * 0.7], rot: [0.5, yaw, 0] }));
    p.push(...pair({ shape: 'box', color: c.Belly, at: [kx + Math.sin(yaw) * 0.06, 0.2, kz + 0.06], size: [0.03, 0.42, 0.03], rot: [-0.35, 0, 0] }));
  }
  if (boss) {
    // A pale sigil on the abdomen, a crest of spikes, fangs and a cluster of glowing eyes.
    p.push({ shape: 'cyl', color: c.Accent, at: [-0.22, 0.49, 0], size: [0.24, 0.02, 0.24] });
    p.push({ shape: 'box', color: c.Glow, slot: 'emissive', at: [-0.22, 0.505, 0], size: [0.04, 0.012, 0.2] });
    p.push({ shape: 'box', color: c.Glow, slot: 'emissive', at: [-0.22, 0.505, 0], size: [0.2, 0.012, 0.04] });
    for (let i = 0; i < 5; i++) p.push({ shape: 'cone', color: c.Accent, at: [-0.42 + i * 0.07, 0.46 - Math.abs(i - 2) * 0.03, 0], size: [0.05, 0.14, 0.05], rot: [0, 0, 0.3] });
    p.push(...pair({ shape: 'cone', color: c.Accent, at: [0.26, 0.13, 0.05], size: [0.04, 0.12, 0.04], rot: [0, 0, Math.PI - 0.3] }));
    for (let i = 0; i < 4; i++) p.push({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.24, 0.33 + (i % 2) * 0.03, (i - 1.5) * 0.035], size: [0.035, 0.035, 0.035] });
  }
  return p;
}

function monkey(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [0, 0.42, 0], size: [0.34, 0.46, 0.34], rot: [0, 0, -0.3] },
    { shape: 'ball', color: c.Belly, at: [0.06, 0.4, 0], size: [0.22, 0.32, 0.26], rot: [0, 0, -0.3] },
    { shape: 'ball', color: c.Body, at: [0.14, 0.72, 0], size: [0.26, 0.24, 0.26] },
    { shape: 'ball', color: c.Belly, at: [0.24, 0.7, 0], size: [0.12, 0.14, 0.18] }, // face
    { shape: 'cyl', color: c.Accent, at: [0.1, 0.66, 0], size: [0.36, 0.08, 0.36] }, // mane
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.28, 0.75, 0.05], size: [0.04, 0.04, 0.04] }),
    ...pair({ shape: 'ball', color: c.Body, at: [0.12, 0.76, 0.14], size: [0.07, 0.09, 0.04] }), // ears
    ...pair({ shape: 'box', color: c.Body, at: [0.16, 0.36, 0.16], size: [0.07, 0.42, 0.07], rot: [0.15, 0, 0.35] }), // arms
    ...pair({ shape: 'box', color: c.Body, at: [-0.08, 0.14, 0.1], size: [0.08, 0.3, 0.08], rot: [0, 0, 0.3] }), // legs
  ];
  for (let i = 0; i < 4; i++) p.push({ shape: 'box', color: c.Body, at: [-0.2 - i * 0.08, 0.3 + Math.sin(i * 0.9) * 0.12, 0], size: [0.1, 0.04, 0.04], rot: [0, 0, 0.6 - i * 0.5] });
  if (boss) {
    // Broad shoulders, huge fists, a silver back and a crown of woven branches.
    p.push({ shape: 'ball', color: c.Belly, at: [-0.04, 0.55, 0], size: [0.4, 0.3, 0.52] });
    p.push(...pair({ shape: 'ball', color: c.Body, at: [0.25, 0.08, 0.24], size: [0.16, 0.14, 0.16] }));
    p.push(...pair({ shape: 'box', color: c.Body, at: [0.2, 0.36, 0.24], size: [0.12, 0.5, 0.12], rot: [0.2, 0, 0.25] }));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      p.push({ shape: 'cone', color: c.Accent, at: [0.14 + Math.cos(a) * 0.1, 0.9, Math.sin(a) * 0.1], size: [0.035, 0.16, 0.035], rot: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
    }
    p.push({ shape: 'cyl', color: c.Accent, at: [0.14, 0.84, 0], size: [0.26, 0.04, 0.26] });
    p.push({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.22, 0.93, 0], size: [0.06, 0.06, 0.06] });
  }
  return p;
}

function hawk(c: AreaLifeColors, boss: boolean): Part[] {
  const span = boss ? 0.8 : 0.6;
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [0, 0, 0], size: [0.5, 0.22, 0.22] },
    { shape: 'ball', color: c.Belly, at: [0.02, -0.04, 0], size: [0.42, 0.14, 0.18] },
    { shape: 'ball', color: c.Body, at: [0.27, 0.06, 0], size: [0.18, 0.16, 0.15] },
    { shape: 'cone', color: c.Accent, at: [0.38, 0.04, 0], size: [0.06, 0.1, 0.06], rot: [0, 0, -Math.PI / 2 - 0.3] },
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.31, 0.09, 0.06], size: [0.035, 0.035, 0.035] }),
    { shape: 'box', color: c.Body, at: [-0.3, 0, 0], size: [0.22, 0.03, 0.22] }, // tail fan
    // Wings (rooted near z = 0 so the flap turns them about the body).
    ...pair({ shape: 'box', color: c.Body, slot: 'wingLeft', at: [-0.02, 0.02, span / 2 + 0.06], size: [0.26, 0.025, span] }),
    ...pair({ shape: 'box', color: c.Belly, slot: 'wingLeft', at: [-0.1, 0.0, span * 0.75 + 0.06], size: [0.14, 0.02, span * 0.5] }),
  ];
  if (boss) {
    // A storm crest, a hooked beak and glowing storm bands along the wings.
    for (let i = 0; i < 4; i++) p.push({ shape: 'cone', color: c.Accent, at: [0.2 - i * 0.05, 0.16 + i * 0.01, 0], size: [0.03, 0.18, 0.03], rot: [0, 0, 0.9 + i * 0.15] });
    p.push({ shape: 'cone', color: c.Accent, at: [0.42, 0.0, 0], size: [0.07, 0.14, 0.07], rot: [0, 0, -Math.PI / 2 - 0.7] });
    for (let i = 0; i < 3; i++) p.push(...pair({ shape: 'box', color: c.Glow, slot: 'wingLeft', at: [0.02 - i * 0.05, 0.04, 0.25 + i * 0.22], size: [0.04, 0.03, 0.16] }));
    p.push({ shape: 'box', color: c.Glow, slot: 'emissive', at: [-0.4, 0.01, 0], size: [0.1, 0.035, 0.3] });
  }
  return p;
}

function wolf(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [0, 0.48, 0], size: [0.72, 0.3, 0.3] },
    { shape: 'ball', color: c.Belly, at: [0.2, 0.44, 0], size: [0.32, 0.3, 0.28] }, // chest
    { shape: 'ball', color: c.Body, at: [0.42, 0.62, 0], size: [0.22, 0.2, 0.2] },
    { shape: 'box', color: c.Body, at: [0.56, 0.58, 0], size: [0.16, 0.09, 0.1] }, // snout
    { shape: 'box', color: c.Accent, at: [0.64, 0.6, 0], size: [0.03, 0.04, 0.05] }, // nose
    ...pair({ shape: 'cone', color: c.Body, at: [0.4, 0.75, 0.06], size: [0.06, 0.11, 0.05] }),
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.5, 0.65, 0.06], size: [0.035, 0.035, 0.035] }),
    ...legs(c.Body, [0.24, -0.24], 0.1, 0.42, 0.42, 0.07),
    { shape: 'box', color: c.Body, at: [-0.44, 0.5, 0], size: [0.3, 0.07, 0.08], rot: [0, 0, 0.5] }, // tail
  ];
  if (boss) {
    // A mane of mist spikes, glowing runes down the back and long fangs.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      p.push({ shape: 'cone', color: c.Belly, at: [0.28, 0.62 + Math.sin(a) * 0.14, Math.cos(a) * 0.14], size: [0.05, 0.22, 0.05], rot: [a - Math.PI / 2, 0, -0.6] });
    }
    for (let i = 0; i < 4; i++) p.push({ shape: 'box', color: c.Glow, slot: 'emissive', at: [0.1 - i * 0.14, 0.635, 0], size: [0.07, 0.015, 0.03], rot: [0, 0.6, 0] });
    p.push(...pair({ shape: 'cone', color: c.Accent, at: [0.6, 0.52, 0.03], size: [0.025, 0.08, 0.025], rot: [Math.PI, 0, 0] }));
    p.push({ shape: 'cone', color: c.Belly, at: [-0.48, 0.6, 0], size: [0.12, 0.34, 0.12], rot: [0, 0, 1.0] }); // plume tail
  }
  return p;
}

function boar(c: AreaLifeColors, boss: boolean): Part[] {
  const p: Part[] = [
    { shape: 'ball', color: c.Body, at: [0, 0.36, 0], size: [0.74, 0.42, 0.42] },
    { shape: 'ball', color: c.Body, at: [0.38, 0.36, 0], size: [0.3, 0.28, 0.28] },
    { shape: 'cyl', color: c.Belly, at: [0.54, 0.32, 0], size: [0.12, 0.08, 0.12], rot: [0, 0, Math.PI / 2] }, // snout
    ...pair({ shape: 'cone', color: c.Accent, at: [0.52, 0.32, 0.08], size: [0.03, 0.12, 0.03], rot: [0, 0, -0.4] }), // tusks
    ...pair({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.46, 0.43, 0.09], size: [0.035, 0.035, 0.035] }),
    ...pair({ shape: 'cone', color: c.Body, at: [0.36, 0.53, 0.09], size: [0.06, 0.1, 0.04] }),
    ...legs(c.Belly, [0.22, -0.22], 0.12, 0.2, 0.2, 0.08),
  ];
  for (let i = 0; i < 6; i++) p.push({ shape: 'cone', color: c.Belly, at: [0.25 - i * 0.1, 0.58, 0], size: [0.04, 0.08, 0.06] }); // bristles
  if (boss) {
    // A living garden on its back and tusks like roots.
    for (let i = 0; i < 5; i++) p.push({ shape: 'ball', color: [0.2, 0.42, 0.16], at: [0.2 - i * 0.11, 0.55 + Math.sin(i * 1.7) * 0.02, (i % 2 ? 1 : -1) * 0.07], size: [0.18, 0.1, 0.2] });
    for (let i = 0; i < 4; i++) {
      p.push({ shape: 'cyl', color: c.Belly, at: [0.12 - i * 0.12, 0.66, (i % 2 ? -1 : 1) * 0.05], size: [0.02, 0.1, 0.02] });
      p.push({ shape: 'ball', color: c.Glow, slot: 'emissive', at: [0.12 - i * 0.12, 0.72, (i % 2 ? -1 : 1) * 0.05], size: [0.07, 0.04, 0.07] });
    }
    p.push(...pair({ shape: 'cone', color: c.Accent, at: [0.58, 0.42, 0.12], size: [0.05, 0.26, 0.05], rot: [0.3, 0, -0.5] }));
    p.push(...pair({ shape: 'cone', color: c.Accent, at: [0.32, 0.6, 0.12], size: [0.05, 0.2, 0.05], rot: [0.5, 0, 0.6] })); // horns
  }
  return p;
}

const BUILDERS: Record<string, (c: AreaLifeColors, boss: boolean) => Part[]> = { toad, beetle, spider, monkey, hawk, wolf, boar };

export function hasAreaModel(kindId: string): boolean {
  return kindId in BUILDERS;
}

/** Slot materials: the hawk's wings are feathers, not glow. */
export function areaSlotMaterials(k: AreaKindTuning): (MaterialKind | undefined)[] {
  const m: (MaterialKind | undefined)[] = [];
  if (k.Gait === 'fly') {
    m[SLOT.wingLeft] = 'surface';
    m[SLOT.wingRight] = 'surface';
  }
  return m;
}

/** The animal (boss = false) or its boss, ready for an InteractableProp. */
export function buildAreaCreature(k: AreaKindTuning, boss: boolean): PropMeshes {
  const build = BUILDERS[k.Id];
  if (!build) throw new Error(`No model for area animal ${k.Id}`);
  const scale = boss ? k.BossSize : k.Size;
  const parts = build(boss ? k.BossColors : k.Colors, boss);
  const bySlot = (s: SlotName) => parts.filter((p) => (p.slot ?? 'surface') === s);
  const slots: (MeshArrays | null)[] = [];
  slots[SLOT.surface] = bake(bySlot('surface'), scale);
  slots[SLOT.foliage] = null;
  slots[SLOT.emissive] = bake(bySlot('emissive'), scale);
  slots[SLOT.water] = null;
  slots[SLOT.wingLeft] = bake(bySlot('wingLeft'), scale);
  slots[SLOT.wingRight] = bake(bySlot('wingRight'), scale);
  const centreY = k.Gait === 'fly' ? 0 : 0.35 * scale;
  return { slots, selectCenter: [0, centreY, 0], selectRadius: SELECT_RADIUS * scale, materials: areaSlotMaterials(k) };
}
