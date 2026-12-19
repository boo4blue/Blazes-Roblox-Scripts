// The material of landmark pieces that glow through fog (Glowdeep's spirit-stone shards, Elder Grove's
// mushroom caps): unlit, in their own (vertex × instance) colour, taking only fogShare of the scene fog.
import * as THREE from 'three';

/** Unlit pieces in their own colour that take only fogShare of the scene fog, so they glow through it. */
export function fogShareGlowMaterial(fogShare: number): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  const share = fogShare.toFixed(3);
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor.rgb = mix(gl_FragColor.rgb, teDisplayToScene(fogColor), fogFactor * ${share}); // render/displayColor.ts
      #endif`,
    );
  };
  m.customProgramCacheKey = () => `fog-share-glow-${share}`;
  return m;
}
