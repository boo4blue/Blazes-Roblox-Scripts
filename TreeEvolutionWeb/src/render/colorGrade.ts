// Colour grade (stylised look step 5): the last pass of the post chain (render/bloom.ts), on display-referred
// colour after tone mapping and sRGB. More saturation, a little less contrast around mid grey, a small
// shadow lift. Numbers: ColorGrade in webTuning.ts.
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { ColorGrade } from '../config/webTuning';

const f = (n: number) => n.toFixed(4);

/** Pure function of the shader, for tests and docs: one display-space colour graded. */
export function gradeColor(rgb: readonly [number, number, number]): [number, number, number] {
  const g = ColorGrade;
  const l = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  return rgb.map((c) => {
    let v = l + (c - l) * g.saturation;
    v = g.midGrey + (v - g.midGrey) * g.contrast;
    v += g.lift * Math.max(0, 1 - v / g.midGrey);
    return Math.min(1, Math.max(0, v));
  }) as [number, number, number];
}

export function createColorGradePass(): ShaderPass {
  const g = ColorGrade;
  return new ShaderPass({
    name: 'ColorGradeShader',
    uniforms: { tDiffuse: { value: null } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 v = l + (c.rgb - l) * ${f(g.saturation)};
        v = ${f(g.midGrey)} + (v - ${f(g.midGrey)}) * ${f(g.contrast)};
        v += ${f(g.lift)} * max(vec3(0.0), 1.0 - v / ${f(g.midGrey)});
        gl_FragColor = vec4(clamp(v, 0.0, 1.0), c.a);
      }`,
  });
}
