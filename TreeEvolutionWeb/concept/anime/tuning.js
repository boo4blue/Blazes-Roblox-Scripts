// All tuning numbers for the anime character viewer live here.
export const T = {
  // ---- placement ----
  slots: { elder: -0.95, younger: 0, spirit: 0.95 },
  facing: { elder: 0.28, younger: 0, spirit: -0.28 },
  scale: { elder: 1.0, younger: 0.96, spirit: 1.03 },
  spiritFloat: 0.12, spiritBob: 0.035, spiritBobSpeed: 1.1,

  // ---- camera ----
  camAll: { pos: [0, 1.35, 4.4], target: [0, 0.85, 0] },
  camAllTall: { pos: [0, 1.4, 9.8], target: [0, -0.55, 0] },
  camOne: { dist: 3.0, height: 1.12, targetY: 0.9 },
  camFace: { dist: 0.55, height: 1.4, targetY: 1.38 },
  autoRotateSpeed: 0.6,

  // ---- light (one key light drives the cel shading) ----
  sunDir: [0.45, 0.75, 0.6],        // toward the light, world space
  sunColor: 0xfff1de, sunIntensity: 1.0,
  ambient: 0x5d6680,                // flat sky fill added on top of the ramp
  backLight: 0x9db8ff,

  // ---- cel shading (Genshin-style) ----
  shadowPos: 0.5,     // where on the half-lambert (0..1) the lit/shadow edge sits
  shadowSoft: 0.035,  // half-width of the soft edge
  shadowTint: { skin: 0xf0b3a6, cloth: 0xa7a4c8, hair: 0x9b8ab0 }, // multiplied into albedo in shadow
  castShadowStrength: 0.85,
  rim: { width: 0.18, strength: 0.38, color: 0xfff4e6 },
  hairRing: { strength: 0.32, y0: 0.42, y1: 0.62 }, // view-space normal.y band for the "angel ring"
  faceShadow: { soft: 0.07, nose: 0.12 },
  outline: { width: 0.0011, face: 0.55 },

  // ---- pose (radians on normalized VRM bones) ----
  pose: {
    upperArmZ: 1.18, lowerArmZ: 0.12, lowerArmY: 0.25, handZ: 0.08, fingersCurl: 0.25,
  },
  breath: 0.015, headSway: 0.03, blinkEvery: [2.2, 5.0], blinkTime: 0.14,

  // ---- per-character face/head shape (sculpt.js); characters not listed keep the base face ----
  faces: {
    elder: {
      headScale: 0.94,      // a smaller head reads older
      chinDrop: 0.08, jawNarrow: 0.12, cheekNarrow: 0.04, eyeScale: 0.9, eyeLift: 0,
      brow: { thin: 0.6, length: 1.1, tilt: 0.16, lift: 0.004 }, // thin, straight, outer ends swept up
      morphs: { 'Face_Blendshape.Fcl_MTH_Small': 0.35 },
      // her hair is entirely hair.js (the base model's hair is hidden). Angles in degrees round the head from the face (th) and
      // latitude on the head (ph); lengths in metres along the lock; lift = how far a layer stands off the skull (fraction of head radius);
      // w = clump width. frontMax: clumps rooted closer than this to the face fall in front of the shoulders, the rest go down the back.
      hair: {
        seed: 7, faceGap: 48, frontMax: 62, sub: [1, 2], fan: 0.14, wave: 0.005, bangTipY: 1.485, bangJag: 0.018,
        hairline: [30, -12, -38], // cap edge latitude at [front, side, back]
        inner: { n: 26, ph: [62, 80], lift: [0.02, 0.04], w: [0.08, 0.1], len: [0.5, 0.64] },
        outer: { n: 40, ph: [55, 84], lift: [0.06, 0.12], w: [0.085, 0.11], len: [0.56, 0.76] },
        frame: { n: 6, th: [50, 70], ph: [20, 45], w: [0.045, 0.06], len: [0.36, 0.5] },
        bangs: { n: 11, span: 46, ph: [52, 68], lift: [0.06, 0.1], w: [0.045, 0.06] },
        ahoge: { h: 0.075, w: 0.012 },
        swayAmp: 0.022, swaySpeed: 1.2,
        colors: { outer: ['#9a1a22', '#b0212a', '#c22a30', '#d23a38', '#e04a42'], inner: ['#4a080e', '#5e0c14', '#701018', '#80141c'], tip: '#ff8a5a' },
        outline: 0x2a0508,
      },
    },
  },

  // ---- stage ----
  grassTufts: 520, willowStrands: 70, motes: 70, flames: 16, embers: 40,
};
