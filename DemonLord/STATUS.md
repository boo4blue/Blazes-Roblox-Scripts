# STATUS — Demon Lord: The Living World

Read this and `REJECTED.md` before changing anything.

## What this is
The **first playable milestone** (master plan §29) of a custom game. It is not a Roblox game.
- Engine: **Godot 4.5.1**, GDScript, Compatibility (GLES3) renderer.
- Target: **Android APK**, landscape, touch controls. It also runs on desktop with keyboard and mouse.
- Art: every model is authored by Python scripts that drive Blender 5.3 (`art/blender/`). There are no placeholder primitives (see REJECTED.md).

## What works (first playable loop)
1. The Demon Lord starts in his castle. The castle has a great hall, a throne, torches, braziers, banners, an antechamber, a door and a portal.
2. There are three camera views of the same world: first person, third person and top-down. In top-down the castle ceiling is hidden.
3. Doors: an "Open Door" / "Close Door" prompt appears. Door state is saved.
4. The **Observation Chamber** orb opens the adventurer list. Each row shows name, class, level, numeric HP, alive or dead, link state, activity, kills and XP. Each row has Possess, Watch and Info (life story) buttons.
5. Travel through the portal to **Emberfold Vale**: a village with 4 cottages, a well, 70 trees, rocks, a goblin camp and a campfire.
6. **Possess** an adventurer, either from the orb or by walking up to them as the Demon Lord. The player then controls that exact body.
7. **Release**: control returns to the Demon Lord. The adventurer keeps living, run by AI. The link is kept.
8. **Repossess** a linked adventurer at any time.
9. **Death of a linked adventurer** severs the link forever and grants **exactly one** random reward. Reward quality scales with level. This works whether the death happens while you control them, while they are running on AI in the loaded region, or in the background simulation while the region is not loaded. The camera stays on the body for 2.8 s, a "LINK SEVERED" banner names the reward, and then control returns to the Demon Lord.
10. A dead adventurer cannot be possessed. The button is disabled and shows the reason.
11. **Save and reload** keep everything consistent: autosave every 30 s; saving on pause, focus loss and quit; atomic writes with a `.bak` fallback. Offline time is caught up when you return, capped at 2 h.
12. The menu shows Save, Load, New World (tap twice to confirm), the treasury (souls, gold, items, skills, titles, link counts) and the world history.

## Architecture (one system per file)
| File | System |
|---|---|
| `scripts/core/config.gd` | **All tuning numbers.** Change balance only here. |
| `scripts/core/world_state.gd` | Persistent world data: the single source of truth. Stable entity IDs. Serialisation. |
| `scripts/core/possession_rules.gd` | Possess, release and death rules (pure code, no nodes). |
| `scripts/core/reward_table.gd` | Level-scaled reward roll. |
| `scripts/core/save_service.gd` | Atomic JSON save/load with backup. |
| `scripts/core/world_sim.gd` | Background (abstract) simulation and offline catch-up. |
| `scripts/core/game.gd` | Autoload `Game`. Owns the state and connects saving, possession, simulation and deaths. |
| `scripts/actors/actor.gd` | One body class for the Demon Lord, adventurers and goblins. Movement, combat and animation. |
| `scripts/actors/adventurer_ai.gd`, `goblin_ai.gd` | AI drivers. The adventurer AI is skipped while the body is player-controlled. |
| `scripts/actors/player_controller.gd` | Touch and keyboard input to the controlled body. Finds the nearest interactable. |
| `scripts/actors/camera_rig.gd` | The three camera views. |
| `scripts/world/castle_level.gd`, `region_level.gd` | Build each level from the models and layout JSON. Sync live bodies back into state. |
| `scripts/world/door.gd`, `observation_orb.gd`, `portal.gd`, `level_tools.gd` | Interactables and helpers. |
| `scripts/ui/*.gd` | Theme, multi-touch controls, HUD, observation panel and menu panel. |
| `scripts/main.gd` | Loads the level the controlled entity is in. Handles possess, release, travel, watching and the death camera. |
| `art/blender/*.py` | Model, rig, animation and texture generators. Outputs go to `art/models/` and `art/textures/`. |
| `tests/test_runner.gd` | 49 headless rules tests. |
| `tests/visual_tour.gd` | Drives the real game and saves screenshots. **Resets the local save.** |

Commands:
- Rules tests: `godot --headless --path DemonLord -s res://tests/test_runner.gd`
- Visual tour: `xvfb-run -a godot --path DemonLord --rendering-driver opengl3 -s res://tests/visual_tour.gd -- <out_dir>`
- Rebuild art: `/opt/bpyenv/bin/python DemonLord/art/blender/build_characters.py` and `build_environment.py [castle|props|world]`
- APK: `godot --headless --path DemonLord --export-debug Android build/DemonLord.apk`

## Intentional quirks — do NOT "fix"
- The Demon Lord is **invulnerable**, and goblins never target him. Combat risk falls on possessed bodies.
- Only **adventurers** can be possessed (`POSSESSABLE_KINDS`). Goblins and the Demon Lord cannot.
- **Several links can exist at once.** Possessing B does not end the link to A.
- Only the Demon Lord can use portals. A possessed adventurer cannot leave Emberfold.
- While possessing someone, you may attack other adventurers (the master plan's "possess to cause chaos").
- The background "hunt" can kill a linked adventurer while you are away. That death grants the reward like any other.
- The death reward and the link-severance rules are kept separate from ordinary death handling, so the master plan's other death rules can be added later.
- The **reward pool is a PROTOTYPE** (`config.gd` `REWARD_POOL`). The final pool is an open design question.
- Goblins are not persistent entities. Only the camp's count is saved.
- There is no day/night cycle yet.
- Saves, logs and offline progress follow real time.

## Verification (2026-12-07)
- `tests/test_runner.gd`: **49 passed, 0 failed**. Covers the lifecycle, the reward being granted exactly once, no possessing the dead, the save round trip, sanitising impossible saves, background death, reward scaling and backup fallback.
- `tests/visual_tour.gd` ran under xvfb (llvmpipe) with **no script errors**. Screenshots were checked for: the castle in all 3 views, the orb and door prompts, the open door, the observation panel, possession in all 3 views, release, repossession, the death banner, the post-death observation list, the menu, portal travel, watching, and save→reload. After reload: dead=true, link severed, can_possess=false, rewards=1.
- Fixed after visual review: zero-size UI controls (anchors), an upside-down arch in the doorways, over-bright cottage plaster and windows, braces crossing cottage windows, and the camera landing inside the portal on arrival.
- **Not verified on a physical phone** from here. Touch was checked through code paths and layout screenshots only.

## Known limitations / next steps
- Characters are stylised procedural models with simple keyframed animations, not hand-sculpted art.
- Adventurer AI is basic: wander, chop wood, rest, hunt goblins.
- No sound yet.
- The APK is a debug-signed build (debug keystore). It needs a release keystore before any store upload.
