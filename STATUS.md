# STATUS

> **Demon Lord: The Living World** (Godot game) has its own status file: `DemonLord/STATUS.md` (+ `DemonLord/REJECTED.md`).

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
