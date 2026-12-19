// Expansion monsters: 50 new lines (45 mobs, 5 bosses), six forms each like the game's own lines:
// base (Lv 1, bosses Lv 20), shared (Lv 10 / 20), Kindred 30 and 60 (raised gently, leaves and soft glow),
// Feral 30 and 60 (raised by fighting, spikes, horns and red glow). Sizes are body sizes in metres.
import { PLANS, decorate } from '../../creature.js';

const F = [{ kind: 'base', tier: 0, k: 1, level: 1 }, { kind: 'shared', tier: 0, k: 1.2, level: 10 }, { kind: 'kindred', tier: 1, k: 1.45, level: 30 },
  { kind: 'kindred', tier: 2, k: 1.8, level: 60 }, { kind: 'feral', tier: 1, k: 1.45, level: 30 }, { kind: 'feral', tier: 2, k: 1.8, level: 60 }];
const BRANCH = ['base', 'shared', 'kindred', 'kindred', 'feral', 'feral'];
const pal = (body, belly, accent, dark, glow, beak = '#e8b84a') => ({ body, belly, accent, dark, glow, beak });
// [id, line name, area, plan, size m, palette, options, six form names, boss?]
const LINES = [
  ['duneScorpion', 'Dune Scorpion', 'Desert', 'scorpion', 0.9, pal('#c9904a', '#e8c890', '#a86a2a', '#6a4220', '#ffd84a'), {}, ['Dune Scorpion', 'Sandpincer', 'Oasis Scorpion', 'Mirage Keeper', 'Venomtail', 'Sun Stinger']],
  ['sandLizard', 'Sand Lizard', 'Desert', 'quad', 0.8, pal('#d8a860', '#f0dca8', '#c9804a', '#7a5230', '#ffb84a'), { legs: 0.2, bh: 0.3, bw: 0.35, tail: 'drag', ears: 'none', head: 0.3 }, ['Sand Lizard', 'Dune Runner', 'Bloom Basker', 'Oasis Warden', 'Scorch Lizard', 'Sunscale Tyrant']],
  ['cactusCrawler', 'Cactus Crawler', 'Desert', 'plant', 0.9, pal('#5f9a4a', '#8ac86a', '#ff8ab8', '#3a5a2a', '#ffe27a'), { cactus: true }, ['Cactus Crawler', 'Spineling', 'Bloom Cactus', 'Desert Rose Spirit', 'Needle Brute', 'Thorn Colossus']],
  ['sunTortoise', 'Sunback Tortoise', 'Desert', 'turtle', 1.0, pal('#b8905a', '#e8d0a0', '#c9a050', '#6a5030', '#ffe27a'), {}, ['Sunback Tortoise', 'Gilded Shell', 'Garden Tortoise', 'Sunshrine Tortoise', 'Spikeshell', 'Dunebreaker']],
  ['dustSerpent', 'Dust Serpent', 'Desert', 'serpent', 1.4, pal('#c8a060', '#f0dca8', '#a87a3a', '#5a3a20', '#ffb84a'), {}, ['Dust Serpent', 'Dune Coil', 'Rain Serpent', 'Sky Coil', 'Fang Coil', 'Sandstorm Viper']],
  ['alleyRat', 'Alley Rat', 'City', 'quad', 0.45, pal('#8a8078', '#c8bcb0', '#d8a0a0', '#4a4440', '#ffd84a'), { legs: 0.3, ears: 'round', tail: 'long', head: 0.38, snout: 0.9 }, ['Alley Rat', 'Rooftop Rat', 'Pantry Friend', 'Hearth Rat King', 'Sewer Biter', 'Plague Brute']],
  ['lanternWisp', 'Lantern Wisp', 'City', 'wisp', 0.6, pal('#fff3d0', '#ffffff', '#ffd98a', '#8a6a3a', '#ffd98a'), {}, ['Lantern Wisp', 'Street Glow', 'Hearth Light', 'Beacon Spirit', 'Flicker Fiend', 'Blackout Wraith']],
  ['brickGolem', 'Brick Golem', 'City', 'golem', 1.6, pal('#b8644f', '#d88a6a', '#9a5040', '#5a3a30', '#ffb84a'), {}, ['Brick Golem', 'Mortar Golem', 'Ivy Golem', 'Garden Wall Guardian', 'Rubble Brute', 'Wrecking Golem']],
  ['gutterSlime', 'Gutter Slime', 'City', 'slime', 0.6, pal('#7a9a6a', '#9ab88a', '#5a7a4a', '#2a3a2a', '#b8ff3a'), {}, ['Gutter Slime', 'Puddle Slime', 'Moss Slime', 'Bloom Ooze', 'Sludge Biter', 'Muck Tyrant']],
  ['rooftopCrow', 'Rooftop Crow', 'City', 'bird', 0.5, pal('#2a2a34', '#4a4a5a', '#3a3a48', '#1a1a20', '#9ad8ff', '#3a3a3a'), { beak: 0.8 }, ['Rooftop Crow', 'Spire Crow', 'Gift Crow', 'Moon Crow', 'Thief Crow', 'Storm Raven']],
  ['tideCrab', 'Tide Crab', 'Sea and Coast', 'crab', 0.7, pal('#e0603a', '#f4c0a0', '#ff8a5a', '#8a3a2a', '#5ff0e0'), {}, ['Tide Crab', 'Rock Crab', 'Shell Garden Crab', 'Reef Keeper Crab', 'Spiked Crab', 'Siege Crab']],
  ['reefEel', 'Reef Eel', 'Sea and Coast', 'serpent', 1.3, pal('#3a8a9a', '#a8e0d0', '#2a6a7a', '#1a3a4a', '#5ff0e0'), { coil: 1.2 }, ['Reef Eel', 'Glimmer Eel', 'Kelp Eel', 'Tide Dragon', 'Shock Eel', 'Abyss Eel']],
  ['bubbleJelly', 'Bubble Jelly', 'Sea and Coast', 'jelly', 0.7, pal('#a8d8f0', '#e0f4ff', '#7ab8e0', '#4a7aa0', '#8ae0ff'), {}, ['Bubble Jelly', 'Pearl Jelly', 'Bloom Jelly', 'Moonbell Jelly', 'Sting Jelly', 'Storm Jelly']],
  ['shellTurtle', 'Shell Turtle', 'Sea and Coast', 'turtle', 0.9, pal('#6a9a7a', '#d8e8c0', '#4a8a6a', '#2a4a3a', '#5ff0e0'), {}, ['Shell Turtle', 'Coral Turtle', 'Kelp Turtle', 'Island Turtle', 'Barnacle Brute', 'Wave Crusher']],
  ['gull', 'Sea Gull', 'Sea and Coast', 'bird', 0.55, pal('#f4f4f4', '#ffffff', '#a8b4c0', '#e8a040', '#8ad8ff', '#f0b040'), { beak: 0.8 }, ['Sea Gull', 'Gale Gull', 'Harbor Friend', 'Lighthouse Gull', 'Snatcher Gull', 'Tempest Gull']],
  ['lanternFish', 'Lantern Fish', 'Underwater', 'fish', 0.6, pal('#3a4a7a', '#6a7aaa', '#5a6aa0', '#1a2040', '#ffe27a'), {}, ['Lantern Fish', 'Deep Glow', 'Reef Lantern', 'Abyss Beacon', 'Fanged Lantern', 'Deep Maw']],
  ['coralPolyp', 'Coral Polyp', 'Underwater', 'plant', 0.7, pal('#ff8a9a', '#ffc0c8', '#ffa8b8', '#a84a5a', '#ff9ad8'), {}, ['Coral Polyp', 'Fan Polyp', 'Reef Bloom', 'Coral Queen', 'Fire Coral', 'Blight Coral']],
  ['frostFox', 'Frost Fox', 'Mountains and Snow', 'quad', 0.7, pal('#f0f4f8', '#ffffff', '#c8d8e8', '#7a8aa0', '#a8f0ff'), { tail: 'bushy', ears: 'point', legs: 0.4 }, ['Frost Fox', 'Snow Fox', 'Aurora Fox', 'Winter Spirit Fox', 'Ice Fang', 'Blizzard Fox']],
  ['snowOwl', 'Snow Owl', 'Mountains and Snow', 'bird', 0.55, pal('#f4f4f4', '#ffffff', '#d8dce4', '#8a8a90', '#a8f0ff', '#e8b84a'), { tuft: true, beak: 0.35, beakDown: 0.6, head: 0.42, legs: 0.2 }, ['Snow Owl', 'Drift Owl', 'Hearth Owl', 'Aurora Owl', 'Hail Owl', 'Blizzard Owl']],
  ['iceGolem', 'Ice Golem', 'Mountains and Snow', 'golem', 1.7, pal('#bfe8f5', '#e8f8ff', '#9ad0e8', '#5a8aa8', '#a8f0ff'), { round: true }, ['Ice Golem', 'Glacier Golem', 'Snowdrop Golem', 'Frost Guardian', 'Shard Golem', 'Avalanche Golem']],
  ['woollyRam', 'Woolly Ram', 'Mountains and Snow', 'quad', 1.0, pal('#e8e0d0', '#f4f0e8', '#8a7a6a', '#4a3a2a', '#ffe27a'), { legs: 0.38, bh: 0.6, bw: 0.55, ears: 'round', tail: 'none', head: 0.3 }, ['Woolly Ram', 'Peak Ram', 'Meadow Ram', 'Mountain Shepherd', 'Battering Ram', 'Ironhorn']],
  ['emberSalamander', 'Ember Salamander', 'Volcanic', 'quad', 0.8, pal('#c8443a', '#ffa86a', '#ff8a3a', '#4a1a1a', '#ff8a3a'), { legs: 0.2, bh: 0.28, bw: 0.32, tail: 'drag', ears: 'none' }, ['Ember Salamander', 'Cinder Newt', 'Hearth Salamander', 'Flame Keeper', 'Scorch Salamander', 'Inferno Drakeling']],
  ['magmaSlime', 'Magma Slime', 'Volcanic', 'slime', 0.7, pal('#5a2a20', '#8a3a28', '#ff6a2a', '#2a1410', '#ff8a3a'), {}, ['Magma Slime', 'Lava Blob', 'Warm Stone Slime', 'Core Ooze', 'Molten Biter', 'Eruption Slime']],
  ['ashBat', 'Ash Bat', 'Volcanic', 'bat', 0.5, pal('#4a4040', '#6a5a58', '#7a4a3a', '#2a2020', '#ff8a3a'), {}, ['Ash Bat', 'Smoke Bat', 'Ember Bat', 'Hearth Bat', 'Cinder Fang', 'Ashstorm Bat']],
  ['cinderGolem', 'Cinder Golem', 'Volcanic', 'golem', 1.8, pal('#3a3030', '#5a4040', '#ff6a2a', '#1a1414', '#ff6a2a'), {}, ['Cinder Golem', 'Basalt Golem', 'Warmrock Golem', 'Forge Guardian', 'Slag Brute', 'Volcano Golem']],
  ['stoneSentinel', 'Stone Sentinel', 'Ancient Ruins', 'golem', 2.0, pal('#9a9488', '#c8c0b0', '#7a9a8a', '#5a564e', '#86ffd8'), {}, ['Stone Sentinel', 'Rune Sentinel', 'Moss Sentinel', 'Temple Guardian', 'Cracked Sentinel', 'Ruin Warden']],
  ['runeWisp', 'Rune Wisp', 'Ancient Ruins', 'wisp', 0.6, pal('#d8f0ff', '#ffffff', '#86ffd8', '#3a5a6a', '#86ffd8'), {}, ['Rune Wisp', 'Glyph Wisp', 'Memory Wisp', 'Ancient Spirit', 'Hex Wisp', 'Curse Wraith']],
  ['tombScarab', 'Tomb Scarab', 'Ancient Ruins', 'insect', 0.6, pal('#2a6a6a', '#4a9a8a', '#e6b84a', '#1a3a3a', '#ffe27a'), { horn: true }, ['Tomb Scarab', 'Gilded Scarab', 'Lotus Scarab', 'Sun Scarab', 'Crypt Scarab', 'Pharaoh Beetle']],
  ['caveBat', 'Cave Bat', 'Caves and Crystals', 'bat', 0.45, pal('#5a4a6a', '#7a6a8a', '#8a6aa8', '#2a2030', '#c9a8ff'), {}, ['Cave Bat', 'Echo Bat', 'Crystal Bat', 'Geode Bat', 'Shriek Bat', 'Night Terror Bat']],
  ['crystalSnail', 'Crystal Snail', 'Caves and Crystals', 'snail', 0.5, pal('#a8b8c8', '#d8e4f0', '#7fe2ff', '#4a5a6a', '#7fe2ff'), {}, ['Crystal Snail', 'Prism Snail', 'Garden Snail Spirit', 'Geode Shell', 'Shard Snail', 'Crusher Snail']],
  ['gemCrawler', 'Gem Crawler', 'Caves and Crystals', 'insect', 0.55, pal('#4a3a5a', '#6a5a7a', '#c86bff', '#2a2030', '#c86bff'), {}, ['Gem Crawler', 'Amethyst Crawler', 'Glow Crawler', 'Jewel Keeper', 'Shardback Crawler', 'Gem Tyrant']],
  ['mushSprout', 'Mushroom Sprout', 'Forest Floor', 'mushroom', 0.5, pal('#d8403a', '#f4ecd8', '#ff8a6a', '#6a4a3a', '#ffd84a'), {}, ['Mushroom Sprout', 'Cap Hopper', 'Glowcap Friend', 'Grove Elder Cap', 'Spore Biter', 'Rot Cap']],
  ['fernDeer', 'Fern Deer', 'Forest Floor', 'quad', 1.2, pal('#a8703a', '#f0dcb0', '#5fa36a', '#5a3a22', '#86ff98'), { legs: 0.7, bh: 0.42, bw: 0.35, neck: 0.6, ears: 'long', tail: 'none', legR: 0.05 }, ['Fern Deer', 'Glade Deer', 'Bloom Stag', 'Forest Monarch', 'Thorn Stag', 'Briar King']],
  ['thornHog', 'Thorn Hedgehog', 'Forest Floor', 'quad', 0.4, pal('#8a6a4a', '#d8c0a0', '#5a4a3a', '#3a2a1a', '#ffd84a'), { legs: 0.22, bh: 0.65, bw: 0.6, tail: 'none', ears: 'round', head: 0.32 }, ['Thorn Hedgehog', 'Burr Hedgehog', 'Berry Hedgehog', 'Bramble Elder', 'Needle Hog', 'Spike Tyrant']],
  ['riverOtter', 'River Otter', 'Rivers and Lakes', 'quad', 0.8, pal('#7a5a3a', '#d8c0a0', '#5a4030', '#3a2a1a', '#5ff0e0'), { legs: 0.22, bh: 0.35, bw: 0.32, tail: 'drag', ears: 'round', head: 0.3 }, ['River Otter', 'Brook Otter', 'Lily Otter', 'River Elder', 'Snap Otter', 'Flood Otter']],
  ['reedHeron', 'Reed Heron', 'Rivers and Lakes', 'bird', 0.6, pal('#8a9ab0', '#e0e8f0', '#6a7a90', '#3a3a40', '#9ae0ff', '#e8b84a'), { legs: 1.1, beak: 1.6 }, ['Reed Heron', 'Marsh Heron', 'Lotus Heron', 'Lake Sage', 'Spear Heron', 'Storm Heron']],
  ['riverSnapper', 'River Snapper', 'Rivers and Lakes', 'turtle', 1.0, pal('#5a6a3a', '#c8c890', '#4a5a2a', '#2a301a', '#b8ff3a'), { jaw: true }, ['River Snapper', 'Mud Snapper', 'Lily Shell', 'Pond Keeper', 'Bone Snapper', 'Jaw Tyrant']],
  ['fieldMouse', 'Field Mouse', 'Farm and Village', 'quad', 0.3, pal('#c8a070', '#f4e0c0', '#f0b0b0', '#6a5030', '#ffd84a'), { legs: 0.3, ears: 'round', head: 0.42, snout: 0.9 }, ['Field Mouse', 'Barn Mouse', 'Harvest Mouse', 'Granary Keeper', 'Crop Gnawer', 'Blight Mouse']],
  ['scareImp', 'Scarecrow Imp', 'Farm and Village', 'imp', 0.9, pal('#c8a050', '#e8d090', '#8a5a2a', '#5a3a22', '#ffb84a'), {}, ['Scarecrow Imp', 'Straw Imp', 'Harvest Sprite', 'Field Guardian', 'Crow Fiend', 'Pumpkin Horror']],
  ['hayGolem', 'Hay Golem', 'Farm and Village', 'golem', 1.5, pal('#e8c860', '#f4e0a0', '#a8803a', '#7a5a2a', '#ffe27a'), { round: true }, ['Hay Golem', 'Bale Golem', 'Sunflower Golem', 'Harvest Guardian', 'Burning Bale', 'Wildfire Golem']],
  ['spiritFox', 'Spirit Fox', 'Spirit and Magic', 'quad', 0.7, pal('#e8e2ff', '#ffffff', '#c9a8ff', '#5a4a8a', '#c9a8ff'), { tail: 'bushy', ears: 'long' }, ['Spirit Fox', 'Dream Fox', 'Starlight Fox', 'Nine Light Fox', 'Shade Fox', 'Void Fox']],
  ['starJelly', 'Star Jelly', 'Spirit and Magic', 'jelly', 0.8, pal('#c8b8ff', '#ffffff', '#ffe27a', '#5a4a8a', '#ffe27a'), {}, ['Star Jelly', 'Comet Jelly', 'Wish Jelly', 'Galaxy Bell', 'Meteor Jelly', 'Black Hole Jelly']],
  ['dreamOwl', 'Dream Owl', 'Spirit and Magic', 'bird', 0.6, pal('#5a4a8a', '#8a7ab8', '#c9a8ff', '#2a2040', '#c9a8ff', '#e8b84a'), { tuft: true, beak: 0.35, beakDown: 0.6, head: 0.42, legs: 0.2, spread: true }, ['Dream Owl', 'Moon Owl', 'Lullaby Owl', 'Star Sage Owl', 'Nightmare Owl', 'Eclipse Owl']],
  ['mountainGoat', 'Mountain Goat', 'Mountains and Snow', 'quad', 1.0, pal('#d8d0c0', '#f0ece0', '#8a8070', '#4a4438', '#ffe27a'), { legs: 0.55, bh: 0.45, ears: 'point', tail: 'none', neck: 0.45 }, ['Mountain Goat', 'Crag Goat', 'Alpine Goat', 'Summit Elder', 'Ram Goat', 'Peak Breaker']],
  ['cliffLizard', 'Cliff Lizard', 'Rocks and Cliffs', 'quad', 0.9, pal('#7a8a6a', '#c8d0a8', '#5a6a4a', '#3a4030', '#b8ff3a'), { legs: 0.25, bh: 0.3, bw: 0.38, tail: 'drag', ears: 'none' }, ['Cliff Lizard', 'Crag Lizard', 'Moss Lizard', 'Cliff Sage', 'Rock Biter', 'Boulder Lizard']],
  // Bosses (Lv 20 / 20 / 40 / 60 / 40 / 60).
  ['sandWyrm', 'Sand Wyrm', 'Desert', 'serpent', 5.0, pal('#b8864a', '#f0d8a0', '#8a5a2a', '#4a2a18', '#ffb84a'), { coil: 1.9 }, ['Sand Wyrm', 'Dune Wyrm', 'Oasis Wyrm', 'Sky Sand Dragon', 'Devourer Wyrm', 'Desert Doom'], true],
  ['krakenCrab', 'Kraken Crab', 'Sea and Coast', 'crab', 3.2, pal('#8a3a5a', '#e8a0b8', '#c8506a', '#4a1a2a', '#5ff0e0'), { claw: 0.42 }, ['Kraken Crab', 'Deep Kraken Crab', 'Reef Mother Crab', 'Ocean Throne Crab', 'Wreck Crab', 'Leviathan Crab'], true],
  ['frostColossus', 'Frost Colossus', 'Mountains and Snow', 'golem', 5.0, pal('#a8d8f0', '#e8f8ff', '#7fb3d0', '#4a6a88', '#a8f0ff'), { round: true }, ['Frost Colossus', 'Glacier Colossus', 'Spring Colossus', 'Winter Throne', 'Avalanche Colossus', 'Eternal Frost'], true],
  ['emberDrake', 'Ember Drake', 'Volcanic', 'quad', 3.6, pal('#a83a2a', '#f0a060', '#ff6a2a', '#3a1410', '#ff8a3a'), { legs: 0.45, bh: 0.42, ears: 'point', tail: 'long', neck: 0.55, head: 0.3, snout: 1.0, wings: true }, ['Ember Drake', 'Magma Drake', 'Hearth Drake', 'Sun Drake', 'Inferno Drake', 'Cataclysm Drake'], true],
  ['ruinColossus', 'Ruin Colossus', 'Ancient Ruins', 'golem', 5.5, pal('#8a8478', '#b8b0a0', '#6a9a8a', '#4a4640', '#86ffd8'), {}, ['Ruin Colossus', 'Rune Colossus', 'Garden Colossus', 'Ancient King', 'Shattered Colossus', 'Doom Colossus'], true],
];
const BOSS_LV = [20, 20, 40, 60, 40, 60];
export const GROUPS = LINES.map(([id, line, area, plan, s0, c, o, names, boss]) => ({
  group: { id, name: line, note: `${area} ${boss ? 'boss' : 'creature'}: six forms` },
  models: F.map((form, i) => {
    const s = s0 * form.k, cls = boss ? 'boss' : form.tier === 2 ? 'mob60' : form.tier === 1 ? 'mob30' : 'mob';
    const pc = form.kind === 'feral' ? { ...c, body: mixHex(c.body, '#201418', 0.25 + form.tier * 0.1), dark: mixHex(c.dark, '#000000', 0.2) } : form.kind === 'kindred' ? { ...c, accent: mixHex(c.accent, '#7ac86a', 0.25) } : c;
    return { name: names[i], kind: boss ? 'Boss' : 'Monster', cls, desc: `${names[i]}, ${i === 0 ? `the ${area.toLowerCase()} ${line.toLowerCase()}` : `a ${BRANCH[i]} form of the ${line}`}.`,
      info: { category: 'monster', line, lineId: id, area, level: boss ? BOSS_LV[i] : form.level, branch: BRANCH[i], form: i, boss: !!boss, bodySize: +s.toFixed(2) },
      build: () => { const P = { s, c: pc, o }, rig = PLANS[plan](P); return [...rig.parts, ...decorate(rig, P, form)]; } };
  }),
}));
function mixHex(a, b, t) { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
