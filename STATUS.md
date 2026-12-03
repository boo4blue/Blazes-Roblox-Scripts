# STATUS

## OnionTools.lua

Single-file executor script (WindUI) — loaded with `loadstring(game:HttpGet(...))()`, so it stays one
file on purpose. Sections inside the file are kept one-system-per-block:

| Block (search for the header) | What it does |
|---|---|
| `Tuning` (`CONFIG` table, top of file) | Every timing / balance number. Change numbers here, not in logic. |
| `Remote spy` | `__namecall` hook, per-remote sections in the Remotes tab |
| `Detector tabs` / `makeDetectorTab` | Shared builder for Clicks / Touch / Prompts tabs |
| `Farm tab` | Tap-select, select-all-similar rules, pathfinding walker, firing on arrival |
| `Control tab` | Logging toggle, stop all loops, unblock/unignore all, destroy |
| `Tools tab` | Anti-AFK, rejoin server |

### Changed (this session)
- Remote spy: args are deep-copied and the calling script is read **inside** the hook (was deferred,
  so caller was wrong and args could be mutated by the game before copying).
- Remote spy: args are serialized lazily (only when the UI refreshes) — spammy remotes are cheap now.
- Remote spy: per remote **Block game calls**, **Ignore (stop logging)**, **Custom args** (+ Apply /
  Use captured args). Copy code falls back to printing when `setclipboard` is missing.
- RemoteFunction loops never stack calls: a new `InvokeServer` is skipped while one is in flight.
- `Destroy()` restores the original `__namecall` so re-running doesn't stack hooks.
- Farm: "Select all similar" now stores a **rule** (name or properties, range anchor, max) and the farm
  rescans rules each lap (min `CONFIG.FARM_RESCAN_MIN` s apart). Fixes targets vanishing on
  StreamingEnabled games and lets respawned resources be farmed. Toggle + "Forget similar rules" in UI.
- Removed the empty Skills tab; Tools tab now has Anti-AFK and Rejoin.
- Missing-function warning checks the same globals the tabs call (not `getgenv()`).

### Intentional quirks — do not "fix"
- Blocked RemoteFunctions return `nil` to the game's caller (the server is never asked).
- Our own fires (`checkcaller()` true) are never blocked or logged.
- Custom args stay locked even as new calls are captured, until "Use captured args".
- Deselecting a part that matches a similar-rule gets it re-added on the next rescan; use
  "Forget similar rules" (or "Clear all selections", which clears rules too).
- Similar-rule range is measured from where you stood when you created the rule, not your current spot.

### Verification
- `luau-compile` / `luau-analyze`: no errors (only Roblox/executor globals unknown, expected).
- A mock harness (stubbed `game`, WindUI, executor functions, task scheduler) exercised the remote spy:
  capture, caller, mutation safety, custom args, block, ignore, in-flight guard, copy code, destroy.
  Farm rules and UI layout were **not** run in a real game — needs an in-game check.

### Ideas not done yet
- Log incoming `OnClientEvent` (server → client).
- Also hook `FireServer`/`InvokeServer` via `hookfunction` to catch non-namecall calls.
- Save/load settings with WindUI's config manager.
- Remote search / clear log (needs WindUI element removal — not verified that the API exists).

## TreeEvolution (Unreal Engine 5.5, C++) — Step 1: Mobile 3D Foundation

Run / test instructions: `TreeEvolution/README.md`. **Not yet compiled in Unreal** (no engine in the
build container); the engine-independent core is compiled and unit-tested natively.

### Architecture (one system per file, all under `TreeEvolution/Source/TreeEvolution/`)
| Folder | Contents |
|---|---|
| `Core/` | Pure C++20, no UE headers: gesture classifier, look math, time-scale stack, resource ledger/pools, action rules, HUD layout, icon strokes, noise/terrain, sapling/prop/creature/decor mesh builders, forest layout + chunk assembler. Tested by `Tests/Native`. |
| `Data/` | `TreeTypes.h` (UENUMs mirroring Core), `TreeTuningTypes.h` (all tuning USTRUCTs), `UTreeDataSubsystem` (loads + validates `Content/Data/TreeTuning.json`). |
| `Mesh/` | `TreeMeshAdapter` (Core mesh -> ProceduralMeshComponent), `UTreeMaterialSubsystem` (4 materials by path + fallback). |
| `Time/` | `UTreeTimeScaleSubsystem` — the only code that sets global time dilation (stack of requests, eased). |
| `Resources/` | `UTreeResourceComponent` (tree's 4 resources, regen, change delegate). |
| `Player/` | `ATreePawn` (sapling mesh, camera, components), `UTreeCameraComponent` (eye/canopy rig, smoothing, focus framing), `UTreeProgressComponent` (abilities). |
| `Input/` | `UTreeTouchInputComponent` — touch -> look-drag / tap (wraps Core gesture classifier). |
| `Interaction/` | Selection trace (Interact channel), `UTreeInteractableComponent` (per-object state: pools, health, analyzed, protected, respawn, highlight), `UTreeInteractionComponent` (selection, slow-mo, action dispatch). |
| `Actions/` | `TreeActionEvaluator` (state + status text per action), `TreeActionExecutor` (cost, effect, message). |
| `World/` | GameMode (spawns forest before pawn), PlayerController (touch, settings, HUD), `AForestDirector` (generation), props, creatures, wisps, motes, atmosphere. |
| `UI/` | Native UMG (no Blueprint assets): HUD root, resource panel, interaction popup, action button, settings, toast, vector icon widget, touch blocker, style constants. |
| `Settings/` | `UTreeUserSettings` save game (sensitivity, invert Y). |
| `Tests/` | UE automation tests (data wiring). |

Other: `Content/Data/TreeTuning.json` (all balance/feel numbers + object/action/resource data),
`Config/*.ini`, `Scripts/setup_project.py` (materials + map), `Tests/Native`, `Tests/Data/validate_tuning.py`,
`Tools/Preview` (three.js geometry preview + screenshot capture).

### Intentional quirks — do not "fix"
- The map is empty on purpose; everything is spawned by `ATreeGameMode::EnsureForest` before the pawn.
- Camera, UI, wisps and highlight pulses run on **real** time; creatures, regen and respawn run on
  dilated time. Selecting slows the world to 0.25x, settings to 0.05x — the UI never slows.
- Global time dilation is set only by `UTreeTimeScaleSubsystem`. Don't call `SetGlobalTimeDilation` elsewhere.
- Look drag only starts on the right part of the screen (`LookZoneStartFraction`); taps work everywhere.
- Greyed (unaffordable / out of reach / full) action buttons stay tappable and answer with the reason.
- Locked actions (Break, Connect Root, Influence) are shown with a lock and "Requires X": abilities are
  not obtainable in Step 1. `Effect: None` actions never charge their cost.
- `CameraComponent` sensitivity starts at -1 so a saved value is never overwritten by the default.
- Named internal namespaces instead of anonymous ones (unity-build safety).
- No collision on any procedural mesh; selection uses one sphere per object on the Interact channel.
- UE ignores unknown JSON keys: run `Tests/Data/validate_tuning.py` after editing the tuning file.
