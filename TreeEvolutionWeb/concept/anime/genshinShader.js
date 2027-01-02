// Genshin-style character shading for three.js (an original implementation of the publicly described technique):
//  - colour-ramp cel shading on half-lambert with a narrow soft edge and a tinted (not grey) shadow colour
//  - a face shadow that moves across the face by light angle instead of following the face normals
//  - a thin rim light and a view-dependent "angel ring" band on hair
//  - inverted-hull outlines that push along smoothed normals so they don't split at UV seams
import * as THREE from 'three';
import { T } from './tuning.js';

/** Uniforms every cel material shares (updated once per frame by updateLighting). */
export const shared = {
  uLightDirV: { value: new THREE.Vector3(0, 1, 0) }, // toward the light, view space
  uLightDirW: { value: new THREE.Vector3(...T.sunDir).normalize() },
  uLightCol: { value: new THREE.Color(T.sunColor).multiplyScalar(T.sunIntensity) },
  uAmbient: { value: new THREE.Color(T.ambient) },
  uRimCol: { value: new THREE.Color(T.rim.color) },
};
const _m = new THREE.Matrix3();
export function updateLighting(camera) {
  _m.setFromMatrix4(camera.matrixWorldInverse);
  shared.uLightDirV.value.copy(shared.uLightDirW.value).applyMatrix3(_m).normalize();
}

/** Per-character head frame for the face shadow (world space), updated each frame from the head bone. */
export function makeHeadUniforms() {
  return {
    uHeadPos: { value: new THREE.Vector3() }, uHeadFwd: { value: new THREE.Vector3(0, 0, 1) },
    uHeadRight: { value: new THREE.Vector3(1, 0, 0) }, uHeadUp: { value: new THREE.Vector3(0, 1, 0) },
  };
}
const _q = new THREE.Quaternion();
export function updateHead(u, headBone, faceCenterOffset) {
  headBone.getWorldQuaternion(_q);
  u.uHeadFwd.value.set(0, 0, 1).applyQuaternion(_q);
  u.uHeadRight.value.set(1, 0, 0).applyQuaternion(_q); // the character's left (VRM faces +Z, left is +X)
  u.uHeadUp.value.set(0, 1, 0).applyQuaternion(_q);
  headBone.localToWorld(u.uHeadPos.value.copy(faceCenterOffset));
}

const KIND = { cloth: 0, skin: 1, face: 2, hair: 3 };

/**
 * A cel material. kind: 'cloth' | 'skin' | 'face' | 'hair'. head: makeHeadUniforms() result (face only).
 * The base material is MeshToonMaterial so skinning, morph targets, maps and shadows come from three.js.
 */
export function celMaterial({ map = null, color = 0xffffff, kind = 'cloth', shadowTint, head = null, emissive = 0x000000, emissiveIntensity = 0,
  transparent = false, alphaMap = null, side = THREE.FrontSide, depthWrite = true, rim = 1 } = {}) {
  const m = new THREE.MeshToonMaterial({ map, color, emissive, emissiveIntensity, transparent, alphaMap, side, depthWrite });
  const tint = new THREE.Color(shadowTint ?? T.shadowTint[kind === 'face' ? 'skin' : kind] ?? T.shadowTint.cloth);
  const local = {
    uKind: { value: KIND[kind] }, uShadowTint: { value: tint }, uShadowPos: { value: T.shadowPos }, uSoft: { value: T.shadowSoft },
    uRimW: { value: T.rim.width }, uRimS: { value: T.rim.strength * rim }, uCast: { value: T.castShadowStrength },
    uRingS: { value: T.hairRing.strength }, uRingY: { value: new THREE.Vector2(T.hairRing.y0, T.hairRing.y1) },
    uFaceSoft: { value: T.faceShadow.soft }, uNose: { value: T.faceShadow.nose },
    ...(head ?? makeHeadUniforms()),
  };
  m.userData.cel = local;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, local);
    sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `
uniform vec3 uLightDirV, uLightDirW, uLightCol, uAmbient, uRimCol, uShadowTint;
uniform float uKind, uShadowPos, uSoft, uRimW, uRimS, uCast, uRingS, uFaceSoft, uNose;
uniform vec2 uRingY;
uniform vec3 uHeadPos, uHeadFwd, uHeadRight, uHeadUp;
varying vec3 vWPos;
` + sh.fragmentShader.replace('#include <opaque_fragment>', `
  vec3 nV = normalize(normal);
  vec3 albedo = diffuseColor.rgb;
  float halfL = dot(nV, uLightDirV) * 0.5 + 0.5;
  float lit = smoothstep(uShadowPos - uSoft, uShadowPos + uSoft, halfL);
  if (uKind > 1.5 && uKind < 2.5) {
    // face: the light's angle round the head decides where the shadow edge crosses the face
    vec3 p = vWPos - uHeadPos;
    float x = dot(p, uHeadRight) / 0.07;
    float y = dot(p, uHeadUp) / 0.09;
    vec3 L = uLightDirW - uHeadUp * dot(uLightDirW, uHeadUp);
    float len = length(L);
    L = len > 1e-4 ? L / len : uHeadFwd;
    float fl = dot(L, uHeadFwd);
    float side = dot(L, uHeadRight) >= 0.0 ? 1.0 : -1.0;
    float edge = -fl * 1.15 - uNose * (1.0 - clamp(y * y, 0.0, 1.0)) * (1.0 - abs(fl));
    lit = smoothstep(edge - uFaceSoft, edge + uFaceSoft, x * side);
  }
  float castSh = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow dls = directionalLightShadows[0];
    castSh = receiveShadow ? getShadow(directionalShadowMap[0], dls.shadowMapSize, dls.shadowIntensity, dls.shadowBias, dls.shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
  #endif
  if (uKind < 1.5 || uKind > 2.5) lit = min(lit, mix(1.0, castSh, uCast));
  vec3 col = albedo * mix(uShadowTint, vec3(1.0), lit) * uLightCol + albedo * uAmbient;
  float fres = 1.0 - clamp(dot(nV, normalize(vViewPosition)), 0.0, 1.0);
  col += uRimCol * uRimS * smoothstep(1.0 - uRimW, 1.0 - uRimW + 0.03, fres) * (0.35 + 0.65 * lit) * (0.5 + 0.5 * albedo);
  if (uKind > 2.5) {
    float ring = smoothstep(uRingY.x, uRingY.x + 0.06, nV.y) * (1.0 - smoothstep(uRingY.y - 0.06, uRingY.y, nV.y));
    col += albedo * uRingS * ring * (0.4 + 0.6 * lit) + vec3(0.06) * ring * lit;
  }
  outgoingLight = col + totalEmissiveRadiance;
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'cel-genshin-1';
  return m;
}

/** Average the normals of vertices that share a position, into a "smoothNormal" attribute for the outline pass. */
export function smoothNormals(geo) {
  if (geo.attributes.smoothNormal) return;
  const p = geo.attributes.position, n = geo.attributes.normal;
  if (!n) { geo.computeVertexNormals(); }
  const nn = geo.attributes.normal, map = new Map(), key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); const a = map.get(k) ?? [0, 0, 0]; a[0] += nn.getX(i); a[1] += nn.getY(i); a[2] += nn.getZ(i); map.set(k, a); }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const a = map.get(key(i)); const l = Math.hypot(a[0], a[1], a[2]) || 1; out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
  geo.setAttribute('smoothNormal', new THREE.BufferAttribute(out, 3));
}

const outlineCache = new Map();
/** Back-face hull pushed out along (smoothed) normals; width scales a little with distance so it reads at every zoom. */
export function outlineMaterial(color, width = 1) {
  const c = new THREE.Color(color); const key = `${c.getHexString()}|${width}`;
  if (outlineCache.has(key)) return outlineCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uW = { value: T.outline.width * width };
    sh.vertexShader = 'uniform float uW;\nattribute vec3 smoothNormal;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = smoothNormal;\n#ifdef USE_TANGENT\nvec3 objectTangent = vec3( tangent.xyz );\n#endif')
      .replace('#include <project_vertex>', `
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  #ifdef USE_SKINNING
    vec3 oN = normalize( transformedNormal );
  #else
    vec3 oN = normalize( normalMatrix * smoothNormal );
  #endif
  mvPosition.xyz += oN * uW * clamp( -mvPosition.z, 0.5, 5.0 );
  gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'outline-genshin-1';
  m.userData.cached = true;
  outlineCache.set(key, m); return m;
}

/** Add an outline twin to a mesh (skinned or not). The twin shares geometry, skeleton and morph weights. */
export function addOutline(mesh, color, width = 1) {
  smoothNormals(mesh.geometry);
  let o;
  if (mesh.isSkinnedMesh) {
    o = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial(color, width));
    o.bind(mesh.skeleton, mesh.bindMatrix);
    o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale);
    if (mesh.morphTargetInfluences) { o.morphTargetInfluences = mesh.morphTargetInfluences; o.morphTargetDictionary = mesh.morphTargetDictionary; }
    mesh.parent.add(o);
  } else {
    o = new THREE.Mesh(mesh.geometry, outlineMaterial(color, width)); mesh.add(o);
  }
  o.frustumCulled = false; o.castShadow = false; o.userData.isOutline = true;
  return o;
}
