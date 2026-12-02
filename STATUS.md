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

## BlackMarketBlock/BlackMarketBlock.html

Single-file browser game (canvas 2D): 2.5D alley/shop view, first-person shop view, 2D ledger.
Built in layered `STEP` sections; later sections override earlier functions (e.g. `drawPerson=function…`),
so the **last definition wins**. Search for the function name and check for later overrides before editing.

| What | Where (search for) |
|---|---|
| Item list | `const ITEMS=` + two `ITEMS.push(` |
| Item shape per id | `SHP6=` (in-hand) and `SHAPE=` (shelves) — keep both maps in sync |
| Item in a customer's hand | `function held(` |
| Item on a 2.5D shelf | `function isoItem(` (inside the iso-furniture section) |
| Item on a first-person shelf | `bProps` → `const item=` (3D box/cylinder props) |
| Characters (everyone, incl. player) | `function ug(` (upgraded renderer); old `drawPerson` is fallback only |
| Character look generation | `function mkLook(`, `LK=` (player/Vex presets) |

### Changed (this session)
- Item models now match their icons: pills = jar, tonic = flask, keys = key ring, relic = urn, idol = hooded
  weeping figure, jacket = hanging jacket, coins = round stacks, watch = watch face. In all 3 renderers.
- 2.5D shelf items gained cylinder/cone drawing (`FR` helper in `isoItem`).
- Held items: smaller (0.85×), thinner outlines, shaded; highlight no longer floats above short items.
- Bug fix: the holder's hand was drawn at their feet (`held()` drew it after restoring the transform).
  The thumb now draws over the item in the holder's skin tone (`held(...,sk)`).
- Player now uses the same renderer as everyone else (was the old chibi renderer).
- Hands 0.78× smaller; haggle pose = one hand on hip, one gesturing (was both arms straight out).
- Afro is large with curl texture; braids drawn as rope braids + cornrows; build variety 0.55→0.8;
  trousers vary in colour.
- HUD chips no longer slide under the ☰ menu button on narrow screens (CSS rule at end of file).
- First-person storage crate (open top) fixed: the rim/interior were sized as fixed fractions of the
  on-screen top face, so up close the near rim became a huge floating slab and the contents flickered as
  per-column colour stripes. Now each ray is intersected with the crate's inner opening (`RIM` = 0.1 tile)
  and contents are a 3×3 world-anchored grid. Hits carry the ray direction (`rx,ry`) for this.

### Intentional quirks — do not "fix"
- `fpItem()` is dead code (never called); first-person items come from `bProps`. Left untouched.
- Standing against a wall/door in first person fills the screen — normal for the raycaster, not clipping.

### Verification
- Headless Chromium (phone 430×860 and desktop 1280×800): no console errors or warnings; all 14 items
  rendered in hand / 2.5D / first-person; 29 characters rendered incl. haggle/pay/carry; 15 s open-shop run.
