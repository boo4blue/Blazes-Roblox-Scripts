// The open world's fog curve (web only). three's linear fog goes from clear at `near` to solid at `far`.
// With a far end of hundreds of metres that would lose the clearing's misty look, so the curve is
// split: a haze that reaches Render.fogHaze by a fraction Render.fogHazeFraction of the way to `far`
// (the old misty look close by), then the rest of the way to solid at `far` (distant hills show through
// the haze). It still follows fog.near / fog.far, so the underground fog (which narrows them) works as
// before. Installed once, before any material compiles.
import * as THREE from 'three';
import { Render } from '../config/webTuning';

const LINEAR = 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );';

/** 0..1 fog at distance d (the same curve as the shader; exported for tests). */
export function fogAmount(d: number, near: number, far: number, haze: number, fraction: number): number {
  const s = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const mid = near + (far - near) * fraction;
  return d < mid ? haze * s(near, mid, d) : haze + (1 - haze) * s(mid, far, d);
}

export function installFogCurve(): void {
  const chunk = THREE.ShaderChunk.fog_fragment;
  if (!chunk.includes(LINEAR)) return; // already installed (or three changed: keep its own fog)
  const haze = Render.fogHaze.toFixed(4);
  const fraction = Render.fogHazeFraction.toFixed(4);
  THREE.ShaderChunk.fog_fragment = chunk.replace(
    LINEAR,
    `float fogMid = fogNear + ( fogFar - fogNear ) * ${fraction};
		float fogFactor = vFogDepth < fogMid ? ${haze} * smoothstep( fogNear, fogMid, vFogDepth ) : ${haze} + ( 1.0 - ${haze} ) * smoothstep( fogMid, fogFar, vFogDepth );`,
  );
}
