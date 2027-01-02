// All numbers for the world model build live here: shapes, budgets, wind, checks and the viewer look.
// Units are metres (the game's units). Every model faces +X and stands on y = 0.
export const T = {
  shapes: { ballDetail: 1, sides: 6, bladeSides: 3 },
  // Triangle budgets by size class. tiny = pebbles and small props, building = houses, huge = landmarks.
  budget: { tiny: 600, small: 1200, medium: 1800, large: 3000, building: 4000, tree: 4000, huge: 8000,
    // Expansion sets (2026-12-13): items, monsters by tier, and walk-in buildings with interiors.
    item: 900, bigItem: 1600, furniture: 1800,
    mob: 2500, mob30: 3500, mob60: 5000, boss: 9000,
    walkin: 28000, walkinLarge: 44000, walkinHuge: 56000 },
  // Walk-in buildings: sized for the game's people (name tag at 1.75 m) and its walking rule (StepUp 0.4 m).
  walk: {
    bodyHeight: 1.8, bodyRadius: 0.32, stepUp: 0.4, cell: 0.15, margin: 2.0,
    doorWidth: 1.2, doorHeight: 2.3, storey: 3.2, slab: 0.2, stairRise: 0.27, stairRun: 0.35, stairWidth: 1.2,
    // A room passes if this share of its standable floor is reachable from outside; a building passes if every room does.
    roomReach: 0.5, colliderMin: 0.25,
  },
  // Wind weight written per vertex (_WIND attribute): 0 at the base, 1 at the top.
  // Only models marked wind: true (trees, bushes, grass on a prop) sway. Rocks, buildings and props stay still.
  wind: { foliage: 1, surface: 0.25, power: 1.5 },
  // Floating-part check: two parts touch if a vertex of one sits within this many metres of the other's inside.
  // A part counts as on the ground if its lowest point is at or below groundTouch.
  check: { touch: 0.004, groundTouch: 0.02, buried: -0.6 },
  glow: { heal: '#86ff98', mana: '#6fd8ff', spirit: '#c9a8ff', sun: '#ffe27a', rot: '#b8ff3a', ember: '#ff9a55', lava: '#ff6a2a', lamp: '#ffd98a', sea: '#5ff0e0' },
  // Shared water colours (water meshes are see-through in the viewer).
  water: { fresh: '#4fa8d8', deep: '#2a6fa8', sea: '#2fa0b8', swamp: '#5a7a4a', lava: '#ff6a2a', ice: '#bfe8f5' },
  // Red glows are lifted toward white until they pass the viewer's bloom threshold (same rule as the monsters).
  redGlowMargin: 1.15,
  viewer: {
    emissiveStrength: 2.2, bloomThreshold: 0.85, bloomStrength: 0.9, bloomRadius: 0.45,
    sunDir: [0.45, 0.75, 0.6], sunIntensity: 2.4, ambient: 0.9, hemiSky: '#cfe6ff', hemiGround: '#3b3222',
    turnSpeed: 0.3, windHz: 0.45, windSway: 0.05, gridGap: 0.35, waterOpacity: 0.72,
  },
  // Render check (software rasteriser in scripts/render.js).
  render: { width: 360, height: 360, sheetCols: 8, sun: [0.45, 0.75, 0.6], ambient: 0.45, background: [19, 36, 26] },
};
