import{C as m,e as c,x as H,y as L,aw as b,a6 as N,V as P,u as D,ad as W,B as C,Q as T,ac as V}from"./index-D2fnUz9H.js";import{T as a}from"./tuning-HynJjn2E.js";const p={uLightDirV:{value:new c(0,1,0)},uLightDirW:{value:new c(...a.sunDir).normalize()},uLightCol:{value:new m(a.sunColor).multiplyScalar(a.sunIntensity)},uAmbient:{value:new m(a.ambient)},uRimCol:{value:new m(a.rim.color)}},S=new V;function U(e){S.setFromMatrix4(e.matrixWorldInverse),p.uLightDirV.value.copy(p.uLightDirW.value).applyMatrix3(S).normalize()}function _(){return{uHeadPos:{value:new c},uHeadFwd:{value:new c(0,0,1)},uHeadRight:{value:new c(1,0,0)},uHeadUp:{value:new c(0,1,0)}}}const g=new T;function A(e,n,i){n.getWorldQuaternion(g),e.uHeadFwd.value.set(0,0,1).applyQuaternion(g),e.uHeadRight.value.set(1,0,0).applyQuaternion(g),e.uHeadUp.value.set(0,1,0).applyQuaternion(g),n.localToWorld(e.uHeadPos.value.copy(i))}const F={cloth:0,skin:1,face:2,hair:3};function k({map:e=null,color:n=16777215,kind:i="cloth",shadowTint:t,head:r=null,emissive:s=0,emissiveIntensity:d=0,transparent:o=!1,alphaMap:u=null,side:l=N,depthWrite:x=!0,rim:R=1}={}){const h=new b({map:e,color:n,emissive:s,emissiveIntensity:d,transparent:o,alphaMap:u,side:l,depthWrite:x}),M=new m(t??a.shadowTint[i==="face"?"skin":i]??a.shadowTint.cloth),w={uKind:{value:F[i]},uShadowTint:{value:M},uShadowPos:{value:a.shadowPos},uSoft:{value:a.shadowSoft},uRimW:{value:a.rim.width},uRimS:{value:a.rim.strength*R},uCast:{value:a.castShadowStrength},uRingS:{value:a.hairRing.strength},uRingY:{value:new P(a.hairRing.y0,a.hairRing.y1)},uFaceSoft:{value:a.faceShadow.soft},uNose:{value:a.faceShadow.nose},...r??_()};return h.userData.cel=w,h.onBeforeCompile=f=>{Object.assign(f.uniforms,p,w),f.vertexShader=`varying vec3 vWPos;
`+f.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`),f.fragmentShader=`
uniform vec3 uLightDirV, uLightDirW, uLightCol, uAmbient, uRimCol, uShadowTint;
uniform float uKind, uShadowPos, uSoft, uRimW, uRimS, uCast, uRingS, uFaceSoft, uNose;
uniform vec2 uRingY;
uniform vec3 uHeadPos, uHeadFwd, uHeadRight, uHeadUp;
varying vec3 vWPos;
`+f.fragmentShader.replace("#include <opaque_fragment>",`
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
  #include <opaque_fragment>`)},h.customProgramCacheKey=()=>"cel-genshin-1",h}function z(e){if(e.attributes.smoothNormal)return;const n=e.attributes.position;e.attributes.normal||e.computeVertexNormals();const t=e.attributes.normal,r=new Map,s=o=>`${Math.round(n.getX(o)*1e4)},${Math.round(n.getY(o)*1e4)},${Math.round(n.getZ(o)*1e4)}`;for(let o=0;o<n.count;o++){const u=s(o),l=r.get(u)??[0,0,0];l[0]+=t.getX(o),l[1]+=t.getY(o),l[2]+=t.getZ(o),r.set(u,l)}const d=new Float32Array(n.count*3);for(let o=0;o<n.count;o++){const u=r.get(s(o)),l=Math.hypot(u[0],u[1],u[2])||1;d[o*3]=u[0]/l,d[o*3+1]=u[1]/l,d[o*3+2]=u[2]/l}e.setAttribute("smoothNormal",new C(d,3))}const v=new Map;function y(e,n=1){const i=new m(e),t=`${i.getHexString()}|${n}`;if(v.has(t))return v.get(t);const r=new D({color:i,side:W});return r.onBeforeCompile=s=>{s.uniforms.uW={value:a.outline.width*n},s.vertexShader=`uniform float uW;
attribute vec3 smoothNormal;
`+s.vertexShader.replace("#include <beginnormal_vertex>",`vec3 objectNormal = smoothNormal;
#ifdef USE_TANGENT
vec3 objectTangent = vec3( tangent.xyz );
#endif`).replace("#include <project_vertex>",`
  vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
  #ifdef USE_SKINNING
    vec3 oN = normalize( transformedNormal );
  #else
    vec3 oN = normalize( normalMatrix * smoothNormal );
  #endif
  mvPosition.xyz += oN * uW * clamp( -mvPosition.z, 0.5, 5.0 );
  gl_Position = projectionMatrix * mvPosition;`)},r.customProgramCacheKey=()=>"outline-genshin-1",r.userData.cached=!0,v.set(t,r),r}function Y(e,n,i=1){z(e.geometry);let t;return e.isSkinnedMesh?(t=new H(e.geometry,y(n,i)),t.bind(e.skeleton,e.bindMatrix),t.position.copy(e.position),t.quaternion.copy(e.quaternion),t.scale.copy(e.scale),e.morphTargetInfluences&&(t.morphTargetInfluences=e.morphTargetInfluences,t.morphTargetDictionary=e.morphTargetDictionary),e.parent.add(t)):(t=new L(e.geometry,y(n,i)),e.add(t)),t.frustumCulled=!1,t.castShadow=!1,t.userData.isOutline=!0,t}export{Y as addOutline,k as celMaterial,_ as makeHeadUniforms,y as outlineMaterial,p as shared,z as smoothNormals,A as updateHead,U as updateLighting};
