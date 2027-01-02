// glTF 2.0 binary writer for the browser (same output as the build tool's writer): one node per mesh part,
// vertex colours, a _WIND weight, no normals (flat shaded). Used by lib.glbBytes() for generated models.
const MAT = [
  { name: 'Surface', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } },
  { name: 'Foliage', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true },
  { name: 'Glow', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} } },
  { name: 'Water', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 0.72], metallicFactor: 0, roughnessFactor: 0.2 }, alphaMode: 'BLEND', doubleSided: true },
];
const MAT_OF = { surface: 0, foliage: 1, emissive: 2, water: 3 };
const pad4 = (n) => (4 - (n % 4)) % 4;
export function writeGLB(name, slots, extras) {
  const chunks = [], views = [], accessors = [], meshes = [], nodes = [];
  let off = 0;
  const add = (arr, target) => {
    const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    chunks.push(u, new Uint8Array(pad4(u.length))); views.push({ buffer: 0, byteOffset: off, byteLength: u.length, target });
    off += u.length + pad4(u.length); return views.length - 1;
  };
  for (const [slot, s] of Object.entries(slots)) {
    const n = s.pos.length / 3, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.pos.length; i++) { min[i % 3] = Math.min(min[i % 3], s.pos[i]); max[i % 3] = Math.max(max[i % 3], s.pos[i]); }
    accessors.push({ bufferView: add(s.pos, 34962), componentType: 5126, count: n, type: 'VEC3', min, max });
    accessors.push({ bufferView: add(s.col, 34962), componentType: 5126, count: n, type: 'VEC3' });
    accessors.push({ bufferView: add(s.wind, 34962), componentType: 5126, count: n, type: 'SCALAR' });
    accessors.push({ bufferView: add(s.idx, 34963), componentType: s.idx instanceof Uint32Array ? 5125 : 5123, count: s.idx.length, type: 'SCALAR' });
    const a = accessors.length;
    meshes.push({ name: slot, primitives: [{ attributes: { POSITION: a - 4, COLOR_0: a - 3, _WIND: a - 2 }, indices: a - 1, material: MAT_OF[slot] }] });
    nodes.push({ name: slot, mesh: meshes.length - 1 });
  }
  nodes.push({ name, children: nodes.map((_, i) => i), extras });
  const gltf = { asset: { version: '2.0', generator: 'Tree Evolution model library' }, extensionsUsed: ['KHR_materials_unlit'],
    scene: 0, scenes: [{ name, nodes: [nodes.length - 1] }], nodes, meshes, materials: MAT, accessors, bufferViews: views, buffers: [{ byteLength: off }] };
  let json = new TextEncoder().encode(JSON.stringify(gltf));
  const jl = json.length + pad4(json.length), total = 12 + 8 + jl + 8 + off, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true); dv.setUint32(16, 0x4e4f534a, true); out.set(json, 20); out.fill(0x20, 20 + json.length, 20 + jl);
  dv.setUint32(20 + jl, off, true); dv.setUint32(24 + jl, 0x004e4942, true);
  let p = 28 + jl; for (const c of chunks) { out.set(c, p); p += c.length; }
  return out.buffer;
}
