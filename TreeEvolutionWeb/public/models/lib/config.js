// Every number the Tree Evolution model library uses. Change them here, not in the other library files.
// Distances marked "Sizes" are multiples of the caster's Size (a monster's size in the catalog times its scale).
export const CONFIG = {
  emissiveStrength: 2.2,   // glow parts are drawn at this brightness so the game's bloom picks them up (same as the viewers)
  waterOpacity: 0.72,      // see-through water, ice and lava on world models
  wind: { hz: 0.45, sway: 0.05 }, // plants and wind-marked world models sway: cycles per second, sideways lean per metre of height
  shadows: { cast: true, receive: true },
  fade: 0.15,              // seconds to cross-fade from one monster clip to the next
  skillReturnFade: 0.25,   // seconds to fade from a skill's body clip back to idle
  maxDt: 0.05,             // longest frame step the library will take, in seconds
  monsterParticles: true,  // each monster's own particles (fx.json); false turns them off for every monster
  skillParticleCap: 600,   // live particles shared by every skill being cast at once
  skillShake: 1,           // camera shake from skills (0 turns it off, 1 is as built)
  skyTint: { radius: 30, opacity: 0.35 }, // a "sky" skill event tints a see-through dome around the caster: radius in Sizes
  defaultTarget: 2.4,      // a skill cast with no target aims at a point this many Sizes in front of the caster
  defaultFriend: [-1.2, 0, -1.6], // a skill's "friend" with none given: this offset in Sizes (x forward, z to the side)
  pointTarget: { body: 0.6, head: 0.9, above: 1.25 }, // heights in Sizes used when a target is only a point
  reactions: { knock: 0.45, knockTime: 0.8, lift: 0.7, liftTime: 0.7, sinkTime: 3 }, // how far and long library monsters react to hits
};
