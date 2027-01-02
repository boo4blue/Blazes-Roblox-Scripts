// Loads the shared anime base body (VRM) once per character, swaps every material for the Genshin-style cel
// shader, adds outlines, poses the arms down and runs the idle life (breathing, blinking, head sway, spring bones).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { T } from './tuning.js';
import { celMaterial, makeHeadUniforms, updateHead, addOutline } from './genshinShader.js';
import { sculptFace, trimHair } from './sculpt.js';
import { restyleHair } from './hairRestyle.js';

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

let baseBuffer = null;
// onProgress(received, total) is optional: total is 0 when the server does not say the size.
async function fetchBase(url, onProgress) {
  if (!baseBuffer) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Could not load the base model (${r.status})`);
    const total = Number(r.headers.get('content-length')) || 0;
    if (!onProgress || !r.body) baseBuffer = await r.arrayBuffer();
    else {
      const reader = r.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        onProgress(got, total);
      }
      const buf = new Uint8Array(got);
      let at = 0;
      for (const p of parts) { buf.set(p, at); at += p.length; }
      baseBuffer = buf.buffer;
    }
  }
  return baseBuffer;
}
const parse = (buf) => new Promise((res, rej) => loader.parse(buf.slice(0), '', res, rej));

// which cel kind each base material becomes; anything listed in FLAT is drawn unlit (eye and face details)
const KIND = { Body_00_SKIN: 'skin', Face_00_SKIN: 'face', Hair_00_HAIR: 'hair', HairBack_00_HAIR: 'hair', Tops_01_CLOTH: 'cloth', Bottoms_01_CLOTH: 'cloth', Shoes_01_CLOTH: 'cloth' };
const FLAT = new Set(['FaceMouth_00_FACE', 'EyeIris_00_EYE', 'EyeWhite_00_EYE', 'FaceEyeline_00_FACE', 'FaceBrow_00_FACE', 'EyeHighlight_00_EYE']);
const baseName = (n) => n.replace(/ \(.*\)$/, '');

/**
 * Build one character. `look` (from outfits.js) supplies: textures(matName, image) → texture or null,
 * outline colours, garments(ctx) and an optional per-frame hook.
 */
export async function loadCharacter(url, look, onProgress) {
  const gltf = await parse(await fetchBase(url, onProgress));
  const vrm = gltf.userData.vrm;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons?.(gltf.scene);
  vrm.scene.traverse((o) => { o.frustumCulled = false; });

  const head = makeHeadUniforms();
  const meshes = [];
  vrm.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const byMat = {}, orig = {};
  for (const m of meshes) {
    // three-vrm may give a [surface, outline] material pair with geometry groups; keep the surface only
    const src = Array.isArray(m.material) ? m.material[0] : m.material;
    if (Array.isArray(m.material)) { m.material.forEach((x) => x.dispose()); m.geometry.clearGroups(); } else src.dispose();
    const name = baseName(src.name);
    const oldMap = src.map; orig[name] = oldMap;
    const map = look.texture(name, oldMap) ?? oldMap;
    if (FLAT.has(name)) {
      m.material = new THREE.MeshBasicMaterial({ map, color: look.flatTint?.[name] ?? 0xffffff });
      if (name === 'EyeHighlight_00_EYE') { m.material.blending = THREE.AdditiveBlending; m.material.transparent = true; m.material.depthWrite = false; m.renderOrder = 2; }
    } else {
      const kind = KIND[name] ?? 'cloth';
      m.material = celMaterial({ map, kind, head: kind === 'face' ? head : null, side: kind === 'hair' || kind === 'cloth' ? THREE.DoubleSide : THREE.FrontSide,
        shadowTint: look.shadowTint?.[kind], emissive: look.emissive?.[name] ?? 0, emissiveIntensity: look.emissive?.[name] ? 1 : 0 });
      m.material.name = name;
      m.castShadow = true; m.receiveShadow = true;
    }
    byMat[name] = m;
  }
  // per-character face shape and head size (before outlines, which read the final geometry)
  if (look.face) {
    sculptFace(byMat, look.face);
    if (look.face.hairCut) trimHair(byMat, look.face.hairCut);
    if (look.face.backHairCut) trimHair(byMat, look.face.backHairCut.y, look.face.backHairCut.z);
    if (look.face.hairRestyle) restyleHair(vrm, byMat, look.face.hairRestyle);
    if (look.face.headScale) { vrm.humanoid.getRawBoneNode('head').scale.setScalar(look.face.headScale); vrm.scene.updateMatrixWorld(true); vrm.springBoneManager?.setInitState(); }
  }
  // outlines on the big shapes only (eyes and face lines have their own drawn lines)
  for (const [name, w] of [['Body_00_SKIN', 1], ['Tops_01_CLOTH', 1], ['Bottoms_01_CLOTH', 1], ['Shoes_01_CLOTH', 1], ['Hair_00_HAIR', 1], ['HairBack_00_HAIR', 1], ['Face_00_SKIN', T.outline.face]]) {
    const m = byMat[name]; if (!m) continue;
    m.userData.outline = addOutline(m, look.outline[KIND[name]] ?? look.outline.cloth, w);
  }

  // face centre for the face-shadow frame, measured from the face mesh in the bind pose
  vrm.scene.updateMatrixWorld(true);
  // the normalized head has an identity rest rotation, so its axes are the face's axes (raw bones may not be)
  const headBone = vrm.humanoid.getNormalizedBoneNode('head');
  const faceBox = new THREE.Box3().setFromBufferAttribute(byMat.Face_00_SKIN.geometry.attributes.position);
  const faceCenter = headBone.worldToLocal(faceBox.getCenter(new THREE.Vector3()).setZ(faceBox.max.z - 0.05));

  // garments are built in bind-pose space and then parented to bones, so they follow the pose
  const hide = (name) => { const m = byMat[name]; if (m) { m.visible = false; if (m.userData.outline) m.userData.outline.visible = false; } };
  const ctx = { vrm, bone: (n) => vrm.humanoid.getRawBoneNode(n), byMat, hide };
  const extras = look.garments ? look.garments(ctx) : { parts: [], update: null };

  const root = new THREE.Group(); root.add(vrm.scene);
  let tris = 0;
  root.traverse((o) => { if (o.isMesh && !o.userData.isOutline && o.visible) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });

  applyPose(vrm);
  const st = { t: Math.random() * 10, nextBlink: 1 + Math.random() * 2, blinkT: -1 };
  function update(dt, time) {
    st.t += dt;
    const h = vrm.humanoid;
    const b = Math.sin(st.t * 1.6);
    h.getNormalizedBoneNode('chest').rotation.x = -T.breath * b;
    h.getNormalizedBoneNode('upperChest').rotation.x = -T.breath * 0.6 * b;
    h.getNormalizedBoneNode('leftShoulder').rotation.z = -0.01 * b;
    h.getNormalizedBoneNode('rightShoulder').rotation.z = 0.01 * b;
    h.getNormalizedBoneNode('neck').rotation.y = T.headSway * Math.sin(st.t * 0.37);
    h.getNormalizedBoneNode('head').rotation.z = T.headSway * 0.5 * Math.sin(st.t * 0.29 + 1);
    // blink
    st.nextBlink -= dt;
    if (st.nextBlink <= 0 && st.blinkT < 0) st.blinkT = 0;
    if (st.blinkT >= 0) {
      st.blinkT += dt; const k = st.blinkT / T.blinkTime;
      vrm.expressionManager?.setValue('blink', k < 1 ? Math.sin(Math.PI * Math.min(k, 1)) : 0);
      if (k >= 1) { st.blinkT = -1; st.nextBlink = T.blinkEvery[0] + Math.random() * (T.blinkEvery[1] - T.blinkEvery[0]); }
    }
    extras.update?.(dt, st.t);
    vrm.update(dt);
    updateHead(head, headBone, faceCenter);
  }
  /** Swap palettes (e.g. the fused fire form) without reloading. */
  function repaint(texFn) {
    for (const [name, m] of Object.entries(byMat)) { m.material.map = texFn(name, orig[name]) ?? orig[name]; m.material.needsUpdate = true; }
  }
  return { root, vrm, update, repaint, tris: Math.round(tris), byMat, extras };
}

function applyPose(vrm) {
  const h = vrm.humanoid, P = T.pose;
  const set = (n, x, y, z) => { const b = h.getNormalizedBoneNode(n); if (b) b.rotation.set(x, y, z); };
  set('leftUpperArm', 0, 0, -P.upperArmZ); set('rightUpperArm', 0, 0, P.upperArmZ);
  set('leftLowerArm', 0, -P.lowerArmY, -P.lowerArmZ); set('rightLowerArm', 0, P.lowerArmY, P.lowerArmZ);
  set('leftHand', 0, 0, -P.handZ); set('rightHand', 0, 0, P.handZ);
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    for (const f of ['Index', 'Middle', 'Ring', 'Little']) for (const j of ['Proximal', 'Intermediate', 'Distal']) set(`${side}${f}${j}`, 0, 0, s * P.fingersCurl);
    set(`${side}ThumbProximal`, 0, s * -0.3, 0);
  }
}
