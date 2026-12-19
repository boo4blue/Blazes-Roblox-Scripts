// Generated models: the 1000 expansion models (creatures, items, walk-in buildings) are not stored as GLB packs.
// Each is rebuilt on first use from the same generator code and seed that wrote its saved GLB file, so the page only
// downloads about 300 KB of code instead of about 140 MB of meshes. Generator source: gen/ (numbers in gen/tuning.js).
import * as THREE from './three.js';
import { rng } from './gen/kit.js';
import { buildSlots } from './gen/merge.js';
import { colliders } from './gen/walk.js';
import { writeGLB } from './gen/glb.js';

const sets = new Map(), made = new Map();
const slug = (s) => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function defs(set) {
  if (!sets.has(set)) sets.set(set, import(`./gen/sets/${set}/index.js`).then(({ GROUPS }) =>
    new Map(GROUPS.flatMap(({ group, models }) => models.map((md) => [`${group.id}__${slug(md.name)}`, md])))));
  return sets.get(set);
}
/** Builds a generated catalog entry: { slots, parts, rooms, doors, colliders } (buildings fill the last three). Cached. */
export function make(a) {
  if (!made.has(a.id)) made.set(a.id, (async () => {
    const md = (await defs(a.gen.set)).get(a.gen.key);
    if (!md) throw new Error(`${a.id}: no recipe ${a.gen.set}/${a.gen.key}`);
    const out = md.build(rng(a.gen.seed ? `${a.gen.key}.glb#${a.gen.seed}` : `${a.gen.key}.glb`));
    const parts = (Array.isArray(out) ? out : out.parts).flat(Infinity).filter(Boolean);
    const r = { slots: buildSlots(parts, { wind: !!md.wind }), parts };
    if (!Array.isArray(out)) { r.rooms = a.rooms ?? []; r.doors = out.doors ?? []; r.colliders = colliders(parts); }
    return r;
  })());
  return made.get(a.id);
}
/** The same shape the GLTF loader gives for a pack model: { scene, scenes, animations }, one mesh per part named by slot. */
export async function gltfOf(a) {
  const { slots, rooms, doors, colliders: col } = await make(a);
  const root = new THREE.Group(); root.name = a.id;
  for (const [slot, s] of Object.entries(slots)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(s.col, 3));
    g.setAttribute('wind', new THREE.BufferAttribute(s.wind, 1)); g.setIndex(new THREE.BufferAttribute(s.idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g); m.name = slot; root.add(m);
  }
  if (rooms) root.userData = { rooms, doors, colliders: col };
  return { scene: root, scenes: [root], animations: [] };
}
export async function glbOf(a) {
  const { slots, rooms, doors, colliders: col } = await make(a);
  const extras = { id: a.id, name: a.name, kind: a.kind, size: a.size, ...(rooms ? { rooms, doors, colliders: col } : {}) };
  return writeGLB(a.gen.key, slots, extras);
}
