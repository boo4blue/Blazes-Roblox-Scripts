# Tree Evolution model library

Every 3D model made for Tree Evolution, ready to drop into the running game: **132 monster forms** (with all their
animations, particles and **310 skill effects**), **126 plants**, **300 world models** and **32 skill props**, plus the
**1000 expansion models** added later the same day: **300 creatures**, **400 items** and **300 walk-in buildings**
(see "Expansion models" below).
Added 2026-12-13 at Blaze's request ("add all of them into the game for whatever AI working on the game can use them
wherever they want"). Nothing is placed in the world yet: the library only acts when code calls it, so gameplay is
unchanged until someone uses it.

## Where things are

| Path (in `TreeEvolutionWeb/public/`, served at `models/` next to `index.html`) | What |
|---|---|
| `models/catalog.json` | The index: every asset with id, name, set, group, kind, size, triangles, clips, skills, game area, and where it is (`file` = its pack, `entry` = its GLB name in the pack) |
| `models/monsters/<line>.pack.json` | One pack per monster line (22), holding each form's GLB: skinned mesh (`surface` + `emissive` glow parts) and every clip, skill clips included |
| `models/monsters/fx.json` | Each form's own particle preset (ambient + bursts timed to clips) |
| `models/monsters/skills.json` | Every skill's timeline: body clip, length, events (bursts, streams, ground marks, props, projectiles, beams, statuses, reactions, summons, lights, shakes, sky tint) |
| `models/monsters/props.pack.json`, `decals.png` | 32 small animated skill parts (mud ball, crystal, cocoon, jaw, tornado, roots, practice dummy, sapling...) and the 4x4 ground-mark atlas |
| `models/plants/<area>.pack.json` | 126 plants in nine packs, one per area (`surface`, `foliage`, `emissive` parts, per-vertex wind weight) |
| `models/world/<theme>.pack.json` | 300 rocks, trees, buildings, props and water features in 15 packs, one per theme (`surface`, `foliage`, `emissive`, `water` parts) |
| `models/lib/te-models.js` | The loader (readable source). Uses `three.js` in the same folder: three r170 + GLTFLoader + SkeletonUtils, the same version the game uses |
| `models/lib/config.js` | **Every number the library uses** (glow strength, wind, fades, particle caps, shake, default skill target distances) |
| `models/lib/fx.js`, `particles.js`, `skillfx.js` | Monster particles, skill particles, skill timeline player |
| `models/lib/generated.js`, `models/lib/gen/` | The 1000 expansion models' recipes: the generator code that builds each one on first use (numbers in `gen/tuning.js`) |

The original build scripts, contact sheets and viewers are in Blaze's Claude project folder
(`tree-evolution-models/`); the files here are their output. Viewers: monsters + skills
https://claude.ai/artifact/VVHN1JX8rGzSbo5SjjxYQe, plants https://claude.ai/artifact/C7WYUTWUCm1XACCGzCGPcM,
world https://claude.ai/artifact/5HWR9Qieek9S5cE6BUFnaj, expansion (creatures, items, buildings)
https://claude.ai/artifact/S5Cbr8E2yPGxtpe7ECAAmZ.

**Why packs:** the Claude page that hosts the game only serves listed file types, and `.glb` is not one (a publish with a
`.glb` file in it is refused whole). So each pack is a JSON file `{ format: "te-model-pack/1", files: { "<entry>.glb": "<base64>" } }`.
The loader downloads a pack once and decodes a model only when it is first used. To get a plain `.glb` back:
`node -e "const p=require('./plants/mire.pack.json');require('fs').writeFileSync('mire_lily.glb',Buffer.from(p.files['mire__mire_lily.glb'],'base64'))"`
or `await lib.glbBytes('plant/mire__mire_lily')` in the page. Never put `.glb` files in `public/`.

## Model conventions
- Units are metres. Every model stands on y = 0 and faces **+X**. To face a direction `d`, set `rotation.y = Math.atan2(-d.z, d.x)`.
- Monsters are built at their catalog `size` (the same number as the creature `Size` / `BossSize` in the game's data).
- Look: flat-shaded vertex colours (Lambert), glow parts drawn at `CONFIG.emissiveStrength` with tone mapping off so the
  game's bloom picks them up, see-through `water` parts. All copies share one material per part: `lib.materials`.
- Monster skeleton joints: `root`, `body`, `head`, `tail`, `legL0`... `wing...`, worm segments (listed per form in the catalog `joints`).

## Using it in the game
`index.html` defines `window.TEModels`. Nothing downloads until `load()` is called.

```js
const lib = await window.TEModels.load();                 // loads models/lib/te-models.js + catalog.json once
lib.find({ set: 'monster', gameArea: 'mire' });           // catalog entries; also group, kind, boss, glow, water, text...
const toad = await lib.spawn('monster/toad__mire_toad', { position: [x, y, z], rotationY: 0, scale: 1 });
toad.play('attack');                                       // idle, move (loop); attack, hit, death, evolve, roar (once)
await toad.playSkill('toad__tongue_lash', {               // body clip + effects; resolves true when done
  target: someObject3D,                                    // library monster, any Object3D, Vector3 or [x,y,z]; optional
  onEvent: (e) => { /* game rules here: e.type 'react' / 'status' / 'proj'... */ },
});
const rock = await lib.spawn('world/rocks__granite_boulder', { position: [x, y, z] });
const lily = await lib.spawn('plant/mire__mire_lily', { position: [x, y, z], parent: someGroup });
const dummy = await lib.spawnProp('dummy', { position: [x, y, z] });
toad.dispose(); rock.dispose(); dummy.dispose();          // take them out again
```

- `spawn()` attaches the library to the game the first time (`window.__tree`): models go into `game.scene`, and the
  library steps every model just before each frame the game draws, with the game's world clock (pauses and bullet
  time apply). Skill camera shake is added to the camera only for the draw.
- A spawned model is `{ id, asset, object, model, ... }`: move, turn or scale `object` (a `THREE.Group`). `model` is the
  clone inside it. Monsters add `mixer`, `clips`, `bones`, `play()`, `playSkill()`, `stopSkill()`, `anchors()`
  (live world points: ground, body, head, front, feet, wings, facing), `setParticles(on)`, `skills` (ids it can use).
- One-shot clips go back to idle when they end; `death` holds its last pose. `play(name, { loop, fade, then })` changes that.
- Skills are **looks only**: no damage, cooldowns or sound. Each timeline event is passed to `onEvent` so game rules can
  hook in. Reactions (knock, lift, sink, swallow) and status looks (ghost, shake, tilt) only move library monsters;
  game creatures get the particles and marks, and react through `onEvent`. A "sky" event tints a see-through dome
  around the caster instead of changing the game's sky.
- `lib.preload(ids)` downloads and decodes ahead of time. `lib.glbBytes(id)` gives a model's GLB bytes. `lib.spawned()` lists what is out. `lib.particleCount()` counts live particles.
- Outside the game (a viewer, a test page): `lib.attach({ scene, camera, renderer })` and call `lib.update(dt)` each frame.
- Ids: `monster/<line>__<form>`, `plant/<area>__<plant>`, `world/<theme>__<model>`, `creature/<line>__<form>`, `item/<group>__<item>`,
  `building/<style>__<building>`. Skill ids: `<line>__<skill>`.

## Which game areas the sets were made for
| Game area id | Monster lines (catalog `group`) | Plants (`group`) |
|---|---|---|
| `forest` (Whispering Forest, home clearing) | `hare`, `moth` | `meadow` (Sunpetal, Dewfern, Thornberry, Glowcap, Puffball have `gameId`: model versions of the game's own plants) |
| `mire` | `toad`, `toadBoss` | `mire` |
| `glowdeep` | `beetle`, `beetleBoss` | `glowdeep` |
| `silkhollow` | `spider`, `spiderBoss` | `silkhollow` |
| `monkeycrown` | `monkey`, `monkeyBoss` | `monkeycrown` |
| `hawkcliffs` | `hawk`, `hawkBoss` | `hawkcliffs` |
| `mistveil` | `wolf`, `wolfBoss` | `mistveil` |
| `eldergrove` | `boar`, `boarBoss` | `eldergrove` |
| underground nests | `ant`, `nestBeetle`, `grub`, `antQueen`, `beetleQueen`, `grubQueen` | `nests` |

World themes (`group`) are not tied to one area: `rocks`, `trees`, `forest`, `desert`, `city`, `street`, `farm`, `river`,
`coast`, `reef`, `caves`, `snow`, `volcano`, `ruins`, `magic`.

Monster forms per line: base (Lv 1) → first evolution (Lv 10 for mobs and nest workers, Lv 20 for bosses and queens) → Kindred or
Feral branch (Lv 30 / 40) → top form of that branch (Lv 60). The catalog has `level`, `branch` (base, shared, kindred,
feral), `stage` (place in the line, 0-5) and `newSkills` (skills first learned in that form; `skills` has all it can use).

## Expansion models (creature, item, building)
Added 2026-12-13 at Blaze's request ("Add to game"). Same conventions as above (metres, +X forward, y = 0, flat vertex
colours, the scenery materials). They are **not stored as GLB packs**: their meshes would be about 140 MB (the 300
buildings alone 130 MB), too big for the page host. Instead each catalog entry has `gen: { set, key, seed }` and
`generated.js` rebuilds it on first use from the same generator code and seed that wrote its saved GLB file (the check
below proves the triangle counts match). Building all 1000 takes a few seconds; one model takes a few milliseconds to a
fraction of a second, so `preload()` big buildings before an area needs them. `spawn()`, `preload()`, `find()` and
`glbBytes()` work the same as for the other sets.

| Set | Count | Groups (catalog `group`) | Notes |
|---|---|---|---|
| `creature` | 300 | 50 lines of 6 forms (45 mobs, 5 bosses: `sandWyrm`, `krakenCrab`, `frostColossus`, `emberDrake`, `ruinColossus`) | **Static, no skeleton or clips**: use them as statues, set dressing, or a base to rig later. Entries have `area` (Desert, City, Sea and Coast, Underwater, Mountains and Snow, Volcanic, Ancient Ruins, Caves and Crystals, Forest Floor, Rivers and Lakes, Farm and Village, Spirit and Magic, Rocks and Cliffs), `level`, `branch`, `stage`, `boss`, `line`. These areas are not in the game yet, so `gameArea` is `null`. |
| `item` | 400 | `weapons` 65, `armour` 40, `tools` 40, `potions` 40, `food` 50, `materials` 50, `loot` 40, `furniture` 75 | Held items and pickups at real size (a sword is about 1 m long). |
| `building` | 300 | 10 styles (`timber`, `brick`, `stone`, `white`, `blue`, `sand`, `pine`, `coral`, `moss`, `moon`) x 30 kinds | **Walk-in**: every room on every floor can be reached on foot from outside by a 1.8 m tall, 0.32 m wide walker with a 0.4 m step (the game's WalkSpace StepUp), through 1.2 x 2.3 m doors and stairs. Storey height 3.2 m. Entries have `storeys` and `rooms` (name, storey, floorY, area). |

Buildings for game code:
```js
const house = await lib.spawn('building/brick__brick_family_house', { position: [x, y, z], rotationY });
house.rooms;      // [{ name, storey, floorY, area }]   floorY in metres above the building's ground
house.doors;      // [{ at: [x, y, z], facing: '+X', width, main }]  front doors face +X
house.colliders;  // [[x, y, z, w, h, d, rotY], ...]   walls, floors, stair steps and furniture as boxes (centre, size, turn)
const info = await lib.buildingInfo('building/brick__brick_family_house'); // the same three lists without spawning
```
Rooms, doors and colliders are in the building's own space: apply the spawned `object`'s position, `rotationY` and
scale to use them in the world. The game's walking code does not read them yet, so a player can't climb the stairs
until game code turns the colliders into walkable ground.

## Checks
`npm run build && node tests/e2e/models.mjs` loads the built game, loads all 1558 models (558 from the 47 packs, 1000
built from their recipes and checked against their catalog triangle counts), spawns a showcase in front of the camera
(including a creature, two items and a building), plays a roar and a skill, removes everything and fails on any
console error or warning (screenshots `tests/e2e/shots/models-*.png`). `DIST=../docs` runs it on the website copy.
Last run 2026-12-13: passed, 0 console problems, all 1000 generated models matched.

## Known limits
- The library carries its own copy of three r170 (`lib/three.js`, about 730 KB, only downloaded on `load()`). Same version
  as the game, so its objects render in the game's scene. If the library is ever moved into `src/`, import `three`
  instead and delete `lib/three.js`.
- Static (unanimated) monster files were not copied: each animated model has the same mesh.
- Base64 makes the packs about a third bigger than the GLBs (35 MB for all of them); only the packs a game area uses need downloading.
- Hare and glowmoth sizes and colours were guessed when they were designed; only the base Silkhollow Spider is over its
  triangle budget (1,600 of 1,500).
- Expansion weak spots: wisps read as pale blobs, golem arms reach the ground like extra legs, crab and scorpion legs look
  comb-like, the Sand Lizard looks dog-like; building outsides are fairly plain boxes with roofs and trim, the 30 layouts
  repeat across the 10 styles, and some big ground-floor rooms are sparsely furnished.
- Nothing here is saved by the game: spawned models are gone after a reload unless game code spawns them again.
