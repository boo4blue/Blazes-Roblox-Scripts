# Tree Evolution — Step 1: Mobile 3D Foundation (Unreal Engine 5.5)

You are a sapling in a forest clearing. Drag to look around, tap anything to select it; the world
slows, a popup shows what the object is and what you can do with it. Absorb, harvest and extract
to fill Nature Energy, Mana, Water and Nutrients.

## First run

1. Generate project files and build: right-click `TreeEvolution.uproject` > *Generate Visual Studio
   project files*, then build `TreeEvolutionEditor` (Development Editor). Needs UE 5.5 with C++.
2. Open the editor and run `Scripts/setup_project.py` (*Tools > Execute Python Script*). It creates
   the four materials and the empty `/Game/Maps/ForestClearing` map. Without the materials the game
   still runs, using the engine's vertex-colour debug material (flat, no highlight glow).
3. Press Play. Mouse clicks act as touch (`bUseMouseForTouch`). For real touch, use
   *Play > Mobile Preview ES3.1* or deploy to a device (Android: landscape, SDK 26+).

The forest, props, creatures, lighting and HUD are all spawned in code at runtime by
`ATreeGameMode` — the map is intentionally empty.

## Controls

| Input | Result |
|---|---|
| Drag on the right ~65 % of the screen | Look around (smoothed, pitch-limited) |
| Quick tap anywhere outside UI | Select the object under the finger (or deselect on empty ground) |
| Popup action button | Run the action (greyed buttons say why they can't run) |
| Eye button (top right) | Toggle crown view / canopy view |
| Gear button | Settings: look sensitivity, invert Y (saved) |

## Tuning

All balance and feel numbers live in `Content/Data/TreeTuning.json` (keys = UPROPERTY names in
`Source/TreeEvolution/Data/TreeTuningTypes.h`). UI sizes live in `Core/HudLayout.h` (layout) and
`UI/TreeUIStyle.h` (colours, fonts, timings). After editing the JSON run:

```
python3 Tests/Data/validate_tuning.py
```

Unreal silently ignores unknown JSON keys, so this check is what catches typos.

## Tests

| Suite | Command | Needs UE |
|---|---|---|
| Core logic (gestures, look math, time-scale stack, resources, action rules, HUD layout, meshes, layout, icons) | `Tests/Native/run_tests.sh` | no |
| Tuning data | `python3 Tests/Data/validate_tuning.py` | no |
| Unreal data wiring | Session Frontend > Automation > `TreeEvolution.` | yes |
| Geometry preview screenshots | `Tools/Preview` (see `ExportScene.cpp` header) | no |
