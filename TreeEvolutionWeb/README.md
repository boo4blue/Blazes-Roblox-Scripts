# Tree Evolution — browser build (Step 1)

The Step 1 slice of Tree Evolution, playable in a phone browser (landscape). Same world, data and
rules as the Unreal project in `../TreeEvolution`: the C++ core (terrain, forest layout, all meshes,
icons) is compiled to WebAssembly, and the gameplay logic is a TypeScript port of the tested C++.

## Play
Open the published link on the phone, turn it sideways, tap to start (this also goes fullscreen
where the browser allows it).

| Input | Result |
|---|---|
| Drag on the right ~65 % of the screen | Look around |
| Quick tap on an object | Select it: the world slows, the popup shows what you can do |
| Tap empty ground / the X | Deselect |
| Popup button | Run the action (greyed ones say why they can't run) |
| Eye button | Crown view / canopy view |
| Gear button | Sensitivity, invert Y, graphics quality, reset save |

A day lasts 20 minutes of play (10 day, 10 night). Every sunrise gives +0.1 **Evolution**. Hares
(Lv 1–5) and glowmoths (Lv 3–8) have levels: stronger ones take more hits and are worth more
Evolution when killed (0.1 × level) and when their remains are absorbed (up to 0.1 × level more).
Analyze a creature to see its health, defense, speed and worth.

Tap the day / Evolution box to open **Tree Status** and spend Evolution on upgrades: Deep Roots
(reach), Thorned Roots (attack), Broad Leaves (energy regen), Heartwood (storage).

Progress saves on the phone every 5 s and when the app goes to the background.

## Develop
Needs Node 18+ and Python 3 (for zig, installed automatically into `.tools/` on first wasm build).

```
npm install
npm run build:wasm   # only after changing ../TreeEvolution/Source/TreeEvolution/Core/*.cpp
npm run dev          # local server
npm test             # unit tests (core ports, WASM geometry, data parity, actions)
npm run build        # typecheck + dist/
npm run shots        # headless phone run + screenshots in tests/e2e/shots/
```

`src/wasm/tree_core.wasm` is committed so the web build works without a C++ toolchain.
Gameplay numbers live only in `src/data/tuning.json` (identical to the Unreal tuning file; a test
enforces it). Browser-only numbers live in `src/config/webTuning.ts`.
