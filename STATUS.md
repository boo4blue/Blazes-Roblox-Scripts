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

### Layout v2 (rooms, walls, doors, shop window, neon OPEN sign)
- Room plan lives in `const ARCH=` (12 strings × 12 chars, y=0 = back wall). `#` wall, `P` pillar,
  `b` barred door (rare room), `k` curtain (back room), `g` swing gate (staff area), `.` open.
  Helpers: `ARC(x,y)` (tile char), `ISWALL`, `DOORS`, `NOPLACE` (doorway approach tiles kept clear).
  NB: the name `AR` is already taken (haggle personalities table) — don't reuse it.
- Walls are written into `FG` as `'1'` by `buildFG()`, so collision (`free`), first-person raycast, routing
  (`blk`) and placement (`canPlace`) all respect them. `frontCell()` skips wall tiles.
- New-game layout: `defLay()` — 4 shelves in the back bay, rare case (`vend`, slot 4) in the rare room,
  3-tile counter at x=8 facing west, crate in the back room. Vex stands at (10,5) behind the counter.
- Old saves: `archMig()` (called from `mig3`) removes furniture standing on a wall/doorway tile, returns its
  stock to storage, refunds the full price and shows a one-time toast. It also pads `S.shelf` to the
  highest display slot.
- First person: doorway tiles push extra "low" entries during the raycast — `L` lintel/frame at the
  entry face plus a panel on the tile's centre line (`B` bars, `K` curtain, `G` gate) via `DOORPANEL`/`DOORFP`.
  The front wall x 0–2 returns `'w'` from `cell()` and is drawn by `WINFP` (painted street, real
  `npcs`/customers as silhouettes, neon sign on the middle pane via `SIGNCOL`).
- 2.5D view: `ISOZONES` (floor tints), `ISOARCH` (interior walls 44 high cutaway, doorways), `ISOWIN`
  (3 glass panes), `ISOSIGN` (neon OPEN in the window; CLOSED card on the door when shut). The old
  OPEN/CLOSED label above the door was replaced by this.
- Street view: outside map columns 6–8 are the shop window `'O'` (`SHOPWIN`), 9–11 and 15 shop front.
- The OPEN sign *is* the open/closed switch: walk to the window → USE shows SIGN → `toggleOpen()`
  (switching off ends the day, same as the counter).

### Intentional quirks — layout v2
- Interior walls are whole tiles (engine is tile-based); thin walls would need a renderer rewrite.
- The neon lettering reads correctly from both inside and outside (not physically mirrored), on purpose.
- Customers may path through the gate tile; nothing targets the staff area/back room, so they don't linger.
- First-person floors are not zoned per room (only the 2.5D view tints room floors).

### UI pass (counter, overlays, end of night)
- Load-order fix: the layout-v2 helper functions now sit in a `<script>` *before* the game's first script.
  The first frame (~50 ms) used to run before they were defined (`ISOZONES is not defined`).
- Counter screen (phone first, final `<style>` block "UI pass"): 14–15px dialogue/deal text, 46px buttons,
  bubble beside the portrait (can't cover ✕), unknown customers dimmed not black, "👥 n waiting",
  no tiny "probably stolen" tag, centred 560px column on wide screens.
- Talk options collapse behind "💬 … ▸ Talk" (`window.TKO`, wrapper around `ctrAct`); they open by
  themselves when a customer is waiting on a follow-up (`c.fu`).
- Trade shows "Trade · storage full" (disabled) instead of silently doing nothing.
- "Dawn" chip + sound button hidden on the Ledger and the counter (they covered buttons).
- Overview (2.5D) text is sized for the screen: customer bubbles, floating speech (with a dark backing)
  and name tags (`NM`) never render below ~12–13 screen px.
- End-of-night recap card (`#dayrec`): revenue, costs incl. rent, profit, served, walked out, cash;
  buttons Restock (→ Ledger supplier tab) / Next night.
- Layout editor arrows fixed (a shadowed variable printed "undefined"); new games start at the entry.

### Counter conversations v3 (replies per line)
- Lives at the end of the "COUNTER TALK v2" closure. Data: `GRR` (greeting replies, key `personality:mode`,
  24 sets), `CHR` (one set per chat line, key `tag+index` matching `CH`, 81 sets), `STR` (story beats,
  key `story+beat`, 18 sets). Each entry: `"reply|outcome|tone|their answer"`; 369 replies, no duplicates.
  If you add a line to `CH`/`ST`, add its reply set at the same key (falls back to the old tag pools if missing).
- Flow: greeting → replies about that deal → `ctrRep(i)` applies tone mood (`TF`) + outcome (same effects as
  before: tip/disc/favor/press/vip/warn/need/jab/storm/none) → they answer in their own words and raise a new
  subject (`nextTopic`: due story beat or an unseen chat line) with its own replies. "Move on" ends it.
  Length: voice budget (`AP`), +1 once when they like you (rp ≥ 2), max 6 exchanges (`RAP`).
- UI: replies are injected under the speech bubble (`.ccol` / `.creps` / `.crep`, parchment like the bubble)
  and pop in only after the line has had time to be read (`RV`). The old tone/topic button grid is gone
  (`ctrAct=_ca`). Reply taps stop propagating (the portrait area has its own tap/swipe handlers).
- Voice: hard black-market tone with swearing (no slurs, nothing sexual). Lines live in `AR` (personality
  greetings/deal lines), `CH`, `ST` (story beats), `END`, `OL`, `RT`, `STORM`, `PU`, `GG`/`GB`/`OW`, `TYL`, `FR`;
  replies in `GRR`/`CHR`/`STR`. Keys and outcomes unchanged from v3, so mechanics are the same.
- Known: two customers with the same personality and deal type get the same greeting replies
  (same core line); the optional prefix remark in a greeting isn't answered directly.

### Counter v4 ("across the counter") — replaces the old counter screen
- `ctrRender` is fully replaced (tail script, block "COUNTER v4"). Layout top→bottom: neon OPEN sign (tap = open/close),
  queue chip, green register (tap = books), ✕ · the stage: customer sprite standing under a lamp, paper speech bubble
  above them, **replies in a sideways scroll row** · the deal as a paper ticket on the counter plank · stamp buttons
  (SELL / COUNTER / HOLD / NO DEAL, or TRADE / ASK / NO DEAL) · pull-up drawer: goods on the counter (sideways cards),
  storage tray, Prices sheet (`window.CDR` = 0 / 'st' / 'pr').
- Tap the customer → their **suspect file** (`file4`): mugshot, name/type/job once known, mood meter, tags
  (personality, budget, wants — `c.pfk` set when they tell you, visits) and what they're doing now.
- Paper look: `.paper` class = translucent parchment + SVG noise texture + 0.5px ink outline (speech, replies,
  ticket, file).
- Kept hooks so old systems still work: `.ccust` + `data-drop="cust"` (swipe to serve, drop goods to sell),
  `data-dg` / `data-drop` (drag between counter slots and storage), `.clcd` (books), `cpop` popups, `srv`, `ctrRep`.
- HUD and ☰ are hidden while the counter is open (`body.ctro`).

### Performance: unknown ("???") customers
- They used `ctx.filter='brightness(.2)'`, which cost ~318 ms per customer per frame (flushed, headless) —
  the lag when looking at them. Now `drawPersonDark()` (early helper script) draws the person into a small
  off-screen canvas covering only their screen area (ctx calls are redirected for the duration of `drawPerson`),
  darkens it with one `source-atop` fill and copies it back: ~2.4 ms. Same look.
- Measured in first person with several unknown customers in view: 471 ms/frame → 25 ms/frame.
- Don't reintroduce `ctx.filter` in per-frame drawing.

### Outside: "the Block" city district (replaces the single street)
- Map `MO` is 60×46 tiles, built in code (search `const MO=`), same scale as the shop interior. The shop
  interior sits inside it: interior (x,y) = outside (x−SX0, y−SY0+10) with `SX0=24, SY0=22` (shop front row).
  Tiles: `#` edge, `G` glass tower, `T` tenement, `P` garage, `C` old church, `W` warehouse, `K` pawn shop,
  `R` rival stall, `B/S/O/D` our building / storefront / window / door, `:` alley, `.` street, `-` pier, `~` water,
  `|` rail pillar, `c` car, `d` dumpster. Walkable = `WALK` ('.:-').
- Heights in storeys: `BH()`. Facades: `wallC()` (lit/dark windows per storey, shopfronts, awnings, neon blades,
  fire escapes on alley walls, church stained glass…). Skyline, rail deck + passing train (`TRN`), water/pier floor
  painting, cars/dumpsters, street lamps (`OL`), 18 pedestrians (`ONP`, `onpNext`), minimap (`miniMap`).
- **See into the shop:** `seeThrough()` — when a ray hits our window/door glass it continues into the real interior
  grid (`cell()`) and draws walls/shelves/counter; Vex and customers inside are drawn as sprites clipped to the glass
  (`CLIP`), using the interior depth in the z-buffer. Customers on Pike Street use the same 1:1 mapping.
- Door: `outTarget()` (stand just south of the door, facing north). Stepping out puts you at the door.
- Inside looking out (`WINFP`) now uses Pike Street's far side (interior y 14), real lamps and pedestrians.
- 2.5D overview shows the city too: `paintCity(g)` (own script block at the end of the file, tuning in `ISOCITY`)
  paints it ONCE into the static overview cache after `paintStatic` (~50 ms on load/resize, 0 per frame).
  `isoSrc()` maps overview tiles to `MO` with stylised offsets (north rows shifted 8 back behind the north backdrop box,
  west shifted 1, south rows start at y=16 with rows 14–15 as sidewalk) so the map lines up with the overview's street.
  Tall buildings only behind the shop (y ≤ −2, or x ≤ −10 and y ≤ 9); everything in front is a low cutaway
  (`lowPx` + `lowStep` per storey) so it never hides the shop, street or customers. Haze by distance (`fog*`).

### Outside look v2 (street view) — module "OUTSIDE LOOK" at the end of the HTML, tuning in `OLOOK`
- **One pixel buffer per frame:** `oFloor` (lit ground: sidewalks with slabs, curbs, gutters, asphalt + manholes,
  cobbled alleys, pier planks, rippling water, puddles that reflect lights) and `wallT` (facade texels lit per pixel)
  write into the same small buffer; `oFlush` uploads/draws it once. Then `wallC` draws crisp per-column details on top.
  Don't go back to one drawImage / blend-mode switch per column — that was 3× slower.
- **Facades:** textures from `oTex` (brick ×3, stone, concrete, dark concrete, glass curtain wall, corrugated metal).
  Windows are recessed with parallax (jambs, head soffit, sill shift with view angle: `win()`), sills/lintels, string
  courses, cornices, AC units, blinds/curtains/silhouettes, fire escapes on alley walls, shutters with graffiti, recessed
  lit shop windows with goods, doors, striped awnings, neon signs with halos, garage levels with strip lights, church
  stained glass + arched doors, warehouse roller doors, corner AO / edge highlights, contact shadow, distance haze.
- **Light:** `oLight` lightmap (8 cells/tile) from lamps, neon, lit windows, our shop (shop channel follows OPEN/CLOSED),
  sign, rail lamps, vending/phone booths and fire barrels (fire channel flickers); occluded by buildings; soft curve `tone`.
- **Props** (`oProps`, models in `OPRD`, real 3D boxes/cylinders projected with `oPt`): lamp posts with light cones,
  cars (lights, glass, wheels), dumpsters, trash cans, bag piles, burning barrels, hydrants, newspaper boxes, mailboxes,
  vending machines, phone booths, crates, cardboard boxes, benches, bollards, cones, steam vents; pier lamps added to `OL`.
  Props block the player (`foP`) and pedestrians' paths (`propHit`); occluded per column; contact shadows.
- **Trash bags** are drawn by `oBag()` (lumpy body, cinched neck + knot, creases, glossy highlights tinted by light;
  palette `OBAGC`, some lie slumped). Cans: liner folded over the rim; overflowing cans have the lid on the ground and a
  stuffed bag bulging out. Open dumpsters have bags poking out.
- **Glow:** all halos/cones queued (`OGQ`/`OCQ`) and drawn in one additive pass (`oGlowFlush`). Sky: haze, clouds,
  searchlights (`oSkyFX`), blinking rooftop beacons (`oBeacons`).
- **Adaptive quality:** `oQual` drops to 4px columns/texels when frames average > `slowMs`, back at < `fastMs`.
- Fixed: the first-person use button kept "LEAVE / Step outside" outside — the outside loop now drives it (ENTER at the
  door, USE otherwise).

### Crime: cameras, shoplifting, shotgun, bodies, mop, police — module "CRIME" at the end of the HTML, tuning in `CRIME`
- **Counter tools** (`.c4tools`, right side of the counter screen): 📹 CAMS, 🔫 SHOTGUN (shows shells), +5 SHELLS ($30).
- **CCTV** (`CAMS`, `camOpen/camRender/camFX`): 4 feeds — shop floor (4.3,9.5), Pike St, side alley, rail & docks. Renders
  the real views by temporarily moving the camera (`Cm`/`OP`) and raising eye height (`EYEH` is `let` for this), then a
  grey-green CCTV filter, timestamp, REC. While on, `loop` renders the feed and the game keeps running.
  Tap a customer on a feed (`CAMREC` hit rects, small tolerance) → confrontation card.
- **Shoplifting** (wraps `eval1`): ~1 in 12 browsers (more with heat; drifters/thugs more), visibly pocket an item
  (shelf count drops) and walk out; escaped thefts go to notes + ledger.
- **Confrontation** (`crConfront`): thief → give it back & get out (+rep) / fine (1.5× market) / talk (up to 3 lines) /
  hold them there (grab the shotgun; they stay frozen ~25 s) / let it go. Innocent → they storm out, no penalty.
- **Shotgun** (`S.hold='gun'`): shop only (auto-stashed when you walk out), USE = FIRE at the crosshair, shells cost
  money. Anyone can be shot (not Vex). A kill: body + blood, heat +6, witnesses flee (−1.5 rep each, max −5),
  police scheduled for the next day (`S.cops`). Killing a thief recovers the item.
- **Body**: take a body bag from the box behind the register counter → USE on the body to zip it → LIFT → carry
  (slower; you can leave the shop) → USE next to any trash can / dumpster outside = DUMP. DROP anywhere (second button).
  Customers walk out if they see an unbagged body or blood.
- **Mop**: leans behind the register counter; USE on blood ×3 cleans it.
- **Police** (`crPolice`): morning after a shooting, once the night card is dismissed. Undisposed body → bribe
  (30% of cash, min $150, 55% works) or jail (3 days, rent still due). Blood only → heat +8. Heat decays 3/day; shown as
  🔥 next to rep. Tools' positions come from the layout (`crTools`).

### Tutorial — script block "TUTORIAL" at the end of the HTML
- Starts after the intro on a new save (`S.tut` = step, −1 done/skipped); "📱 Replay tutorial" in Settings.
  18 steps (`TSTEPS`) as Vex's burner texts (`#tut` card), a pulsing spotlight ring on the exact button (`spot`) and a
  bouncing world arrow / edge arrow for places (`world`, drawn after drawFP/drawOut, kept below the card).
  Do-steps complete on the real action (`done`): walk to the door, ENTER, talk to Vex (Buy screen), buy 5, Shop tab,
  stock a shelf, Open shop, get behind the counter, first customer, reply, first sale. Info steps ("Got it"): customer
  file, Prices, ⚡ energy (HUD forced visible: `body.tuthud`), counter tools (cams/shotgun/case file), street hustles,
  Case File, closing line. While it runs: no shoplifting, first customer arrives fast. Skippable on every step.
- Fix: on new saves suppliers had no stock of the new goods until the first night ended — now restocked on load/reset.

### Title screen + intro cutscene — script block "INTRO" at the end of the HTML
- **Title** (`tiOpen`, shown on every page load except under automation/`navigator.webdriver`): live render of Pike
  Street (slow dolly along the shop front, rain), neon logo, Continue (if the save has progress) / New Game (confirm
  before wiping a save with progress) / Settings (sound, music, joystick speed, replay intro). Music loop `musStart`
  (Am–F–Dm–E synth pad, bass, lo-fi drums, rain), ducks under voice lines.
- **Intro** (`ciStart`): 12 voiced lines (`LINES`, durations + word timings from the ElevenLabs recordings). Lines 1–3:
  three comic panels (night city render inked, card table, Vex close-up) with caption boxes / speech bubble. Lines 4–12:
  in-engine shots (`SHOTS`) on Pike Street with Vex standing at the door (`tiVex`), letterbox, word-by-word subtitles,
  skip button. Ends with `go('out')`, player at (SX0+6, SY0+2.6) facing the shop door, `S.started=1`.
- **Voices**: recorded with ElevenLabs (Vex = "Grav", you = "Mike"; flow "Black Market Block — intro cutscene").
  EMBEDDED: the 12 mp3s (~117 KB) are base64 data URIs in `window.VOICE`, set by the small
  "INTRO VOICES" `<script>` right before the INTRO block (order = `LINES` order). `ciSpeak` plays
  `VOICE[i]` (respects the sound option); the device speech voice is only a fallback if a clip is missing.
  To re-record: regenerate, then replace that one script tag; keep `LINES[i].d`/`w` in sync with the new clip.
  (They were pulled out via the ElevenLabs sandbox as base64 because the network blocks elevenlabsusercontent.com.)
- While the title/intro is up the loop renders only them (`TT.mode`); the game is paused; HUD hidden (`body.cine`).
- **Cutscene polish pass**: comic page lays out by orientation (portrait: wide strip + two panels; landscape: two
  panels left + tall Vex panel right); panel 1 is hand-drawn (skyline, PIKE ST neon, $8K stack) instead of the dark
  inked render; card fan centred so narrow panels keep all cards; Vex's bubble sits under his face (tail up).
  Shot 4 no longer starts inside the south building (dolly in from across the road); shot 8 is a side-on glance;
  final shot turns from the shop door to the neon street. During the cutscene passers-by within 3.2 of the camera
  or 2.2 of Vex are hidden (`tiStreet`), and Vex lip-flaps while his line plays (`drawPerson` `a.talk`).
  Subtitle / caption fonts scale with the screen (`clamp`).
- **CUTSCENE PROPS + VEX MOTION v2** (inside the INTRO ART block; tuning in `VB`, next to `TM`):
  - Beat 2: `cashStack` is now four painted, banded $2,000 bundles (`bundle()`) that slide forward with a soft overshoot and stop on the table (no longer grow off-frame).
  - Beat 9: crate moved left (`VB.b9crate`), Vex right (`VB.b9vex`), camera zoom capped at 1.06 so nothing touches. Items (`pills`, `papers`, `pistol`) are detailed and sit in separate slots; each rises out of the straw on its word (`W9[10..12]`) and settles. The lower part is hidden behind the crate front.
  - Beat 10: the bust is capped at scale 1.32. The old arm blob across the chest is replaced by a tapered sleeve from below frame on screen-right, with a gold cuff and a gloved raised index finger that wags from the wrist (`VB.hand`, `handS`, `wag`, `wagHz`), plus a signet ring.
  - Beat 12: the keys no longer drop onto the WELCOME text. The mat's lower-right corner flips up (`VB.fold`) to reveal the keys lying under it (`VB.keyAt`). WELCOME moved to (468,590) so the flap clears it.
  - **Close-ups (v3):** `vexBust` now renders Vex with the full-body `drawVex` (via `drawPerson`), scaled by `VB.bustK`=22 and cropped by the frame. Hood, fur collar, suit, idle motion and mouth are identical to the street/crate shots. The old separately painted bust (round hood, ball-chain collar) is gone. Do not bring it back.
  - The beat 10 raised hand is `vexHand()`: palm to camera, three curled fingers, thumb across them, and an index finger the same width as the other fingers, with signet ring and gold cuff. Size is `VB.handS`.
  - `glove()` (used by every Vex render) now has a palm, four curled fingers and a thumb instead of a mitten blob. It has the same footprint as before.
  - `talkOn()` is a stable "Vex is speaking this line" flag for drawVex's talking pose (cigar in hand). `talkV()` drives only the jaw, so the arm no longer flips between words.
  - `talkV()` is a per-word open/close envelope built from `L.w` word times, with a syllable ripple, low-passed (`VB.mouthK`). Measured maximum jaw change is about 0.11 per frame; before, it jumped 0↔1.
  - `vexFull` passes `say` (0..1) to `drawVex`. `drawVex` uses `a.say` when present (cutscene only); gameplay keeps its old flap. The open-mouth threshold was lowered (.04) so the switch from the smirk is invisible.
  - Intentional: the finger overlaps the right end of the fur collar (it is in front of him). Do not move the hand further right; x ≈ 737 is the edge of the phone frame.
- **Cutscene polish v4:**
  - `hoodSil()` (door kick, cop car, walk-off) now uses `silDraw()`: the real Vex renderer drawn off-screen, filled black, rim-lit, with glowing eyes. It walks when `o.sw` is set.
  - `youBack()` is a smooth hand-cut over-the-shoulder silhouette (beanie with cuff, ears, collar, shoulders, rim light). It is also used for the seated player in beat 4. Using the person renderer for the player looked lumpy; do not switch back.
  - Beat 12 shows Vex's real legs, coat hem and cane at the top of the frame. He walks off at t≈3.4.
  - Beat 11 reframed as a two-shot: Vex silhouette at (640,1005), you at (330,1040).
  - `shopIn` shelf goods are painted: labelled boxes, clocks with hands, glass bottles, framed pictures/TVs and lamps, all edge-lit.
  - The beat 14 title has a dark radial backing, so the PIKE ST. GOODS sign no longer shows through MARKET.
  - drawVex now has an eased blink (`bo`) and an eased talk pose (`a.tw`, fed by `talkW()` at rate `VB.poseK`), so the cigar arm no longer snaps when a line starts or ends. Gameplay is unchanged: without `tw` it falls back to the `talk` flag.
- **Legs fix:** `ug` used to skip legs for `robe`/`poncho` outfits, but those end above the knee, so the customers floated over their shoes. Legs are now always drawn under the garment. The old `_old` fallback renderer (error path only) still skips legs for robes.
- **CUTSCENE VOICE v2** — block at the end of the HTML overrides `ciSpeak` again: voice lines play as Web Audio
  buffers through `SND.ctx` (decoded once on the first tap; a tap also resumes the context and plays a silent sample
  for older iOS). Reason: a new `<audio>` per line started from a timer is blocked on iPhone/iPad Safari and many
  in-app browsers, so only line 1 was heard. Fallback after 1.5 s without a decoded buffer: the old `<audio>` path.
  Do not go back to `new Audio()` per line. Test: `voice/gesture.js` (Chromium with the user-gesture autoplay rule;
  WebKit is not available in this environment, so iOS itself is not tested). Web Audio follows the iPhone silent switch.
- **PAINTED-NOIR REDO (current intro)** — block "INTRO ART" (own `<script>` right after INTRO, preceded by a small
  "INTRO VOICES (painted-noir additions)" tag with `window.VOICE_ADD`). It overrides `ciStart`, `tiCine`, `ciSpeak`;
  the comic panels (`ciPanelArt`/`ciComic`) and street `SHOTS` above are now UNUSED (kept, not deleted). Title, SKIP,
  `ciEnd`, tutorial hand-off and the start outside the shop are unchanged.
  - 15 lines: 3 new recorded lines spliced into `LINES`/`VOICE` in place (1 Vex "Eight grand. Ninety days…",
    3 you "Ninety days went by like nothing.", 4 Vex "Knock knock."). `LB` maps line → beat (14 beats, ~80 s).
  - Beats: 1 rainy skyline + lightning + "THREE MONTHS AGO", 2 back room (lamp, goons, $8K slides over), 3 card flips /
    three aces / chips swept, 4 apartment + calendar X'd to 90, 5 door kicked in (flashlight, hooded Vex), 6 Vex red
    close-up, 7 car back seat (neon streaks, drops on glass), 8 Pike St facade (boarded "47", dead sign) with Vex +
    you over-shoulder, 9 shop interior + crate (pills/papers/iron pop on their words), 10 Vex leans in and points,
    11 squad car past the window (red/blue wash), 12 keys dropped on WELCOME mat, 13 (silent 3.2 s lead-in to the last
    line) Vex walks to a car that drives off, 14 "PIKE ST. GOODS" sign flickers on → BLACK / MARKET / BLOCK title.
  - Stage 1000×1000, scale `max(W/IA.wide, H/1000)` (IA.wide 1400 keeps the full height on landscape); key art inside
    x 280–720, y 270–730. Parallax `lay(p)`, ink-blot wipe between beats, post = rain / flash / soft-light grade /
    vignette / grain, shake on thunder + door kick. Vex bust `vexBust` is painted in the VEX LOOK palette (hood,
    gold trim, fur collar, amber eyes that blink, scar, goatee, talking jaw + gold tooth, cigar + smoke); full-body
    shots reuse `drawPerson(LK.vex)`.
  - Voice = recordings only (no speech-synthesis fallback). All timings in `IA` / `TM`; `FX` uses the same `TM` times.
  - **INTRO VOICES v3 + SFX** (own `<script>` just before CUTSCENE VOICE v2): Vex's 8 lines (1, 4, 5, 7, 9, 10, 12, 13)
    re-voiced with emotion (ElevenLabs v3 audio tags, voice "Grav", one take cut at the silent gaps). It replaces those
    `VOICE` entries and re-times `LINES[i].d` / `.w` from the take's word timestamps. The old Vex clips in
    `window.VOICE` / `VOICE_ADD` are `null` now (dead weight removed). "Knock knock" has 0.85 s of lead silence on
    purpose so the door kick (beat 5, `TM.kick`) lands first and Vex speaks after it.
    Do NOT run `loudnorm` on short clips (<3 s): it made "Knock knock" nearly silent (-38 dB peak). That clip is
    peak-normalized to -1.5 dB instead. The kick sample is trimmed to 2.3 s (the raw one had a 2nd bang at 2.6 s).
  - Real recorded SFX in `window.SFXS` (kick, thunder, cash, flip, chips, siren, carin, cargo, keys, neon, crate),
    decoded once on the first tap, played through `SND.mg` with per-sample levels in `SFX_GAIN`. `sfx(n)` calls
    `window.sfxSample(n)` first; if that sample isn't decoded yet it falls back to the old synth sound
    (`SFX_FB` maps carin/cargo→car, neon→buzz, crate→flip). Settings → Sound still mutes everything.
    The `FX` table now uses the sample names (car in = `carin`, car leaving = `cargo`, one `neon` per hotel/sign beat,
    `crate` for the lid, one `keys`). Test: `sfx3/t.js` (all samples decode + fire as samples, word counts match).
  - `window.IART` exposes `BS/LB/span/ART` for tests.
- **Robustness**: voice is best-effort (no `speechSynthesis` in Android/in-app web views used to throw and kill the
  loop → frozen intro, and a frozen game after Skip). The title/cutscene loop schedules its next frame before
  drawing and catches errors; `ciEnd` restarts the loop if it stalled (`TT.lf` watchdog). `roundRect` polyfilled.

### Character accessories v2 — block "ACCESSORIES v2" (`ACC`), just above the CUSTOMERS renderer
- NOTE: the live person renderer is `ug` inside the "CUSTOMERS: realistic humans" block; it replaces `drawPerson`
  (the original `drawPerson` near the top is only a fallback if `ug` throws, logged as `UGERR`).
- `ug` builds a geometry object `F` and calls `ACC.back` (backpack body), `ACC.neck` (necklace, tie + collar,
  backpack straps, knit scarf rolls + fringed tail), `ACC.mask` (bandana or respirator), `ACC.mouth` (full beard /
  goatee / stubble, chevron / handlebar / pencil moustache, cigarette with pulsing ember + smoke), `ACC.hat`
  (fedora with pinched crown + band + brim shadow, top hat with sheen, cap with visor + logo, ribbed beanie ± pompom),
  `ACC.face` (wire / thick / tortoise glasses, aviator / wayfarer / round shades incl. mirrored, brass goggles,
  stitched eyepatch, healed scar, plasters, freckles, hoop earrings, headphones or earbuds) and `ACC.talk`
  (cutscene lip-flap — this is where Vex's talking mouth actually comes from).
- Variants are picked from the look's seed (`R(301..)`), so each person keeps the same style forever.
- Backpacks and freckles were previously listed on looks but never drawn by `ug` — now drawn.

### People look v3 (sharpness, lighting, body/pose, motion) — tuning `PLOOK` (defined just above `ug`)
- Plan phases 1, 2, 3 and 5 done; phase 4 (faces/expressions) and phase 6 (identity) NOT done. Vex: lighting and
  shadow only — his `drawVex` design is untouched.
- Sharpness: the "pixel mosaic / see-through" look came from the `#grain` overlay (a 160px noise image stretched
  full-screen with pixelated scaling). Now a 128px tile repeated 1:1 on device pixels (block "PEOPLE LOOK v3").
  Near people are drawn opaque; distance fog is a colour tint (`OLOOK`/`ILOOK` fog colour), not alpha.
- Glow ordering: `pPre` (one-line hook in the `drawOut` sprite loop, before each sprite's clip) flushes `OGQ`/`OCQ`
  halos and lamp cones that are farther than that sprite, so lamp cones no longer paint over people standing in front.
- Lighting (block "PEOPLE LOOK v3" at the end of the HTML): each near person (on-screen height ≥ `minPx`, at most
  `maxLit` per frame) is drawn into a pooled offscreen canvas (ctx redirect, same trick as `drawPersonDark`), then:
  ambient from the light map (`oLs` street / `iLs` shop) × a lit-side→shadow-side gradient × darker legs, a hard
  coloured rim on the silhouette edge facing the strongest nearby emitter (`oLight().em` neon/windows/rail + street
  lamps `OL`), plus a soft cast shadow on the ground away from that light. Shop: warm bulb key light (`shopKey`).
  Unknown "???" customers still use `drawPersonDark` (not lit). Hook in the shop loop: `pPreIn`.
- Body & pose (`ug`): tapered thigh + shin with a knee and knee crease, pant cuffs, feet planted while the body
  shifts, front-view shoes (5 colours incl. white sneakers) with sole, laces and contact shadow; real hands (palm,
  4 fingers with nails, thumb) or fists; leather gloves (`has('gloves')` or 30% of coats); elbow folds, sleeve cuffs,
  shoulder highlight, armpit drape folds. Idle pose per personality: calm = hands in pockets, smug = arms crossed,
  aggressive = fists on hips, jittery = hand on hip + toe tap, tired = leaning + one hand in pocket,
  shy = holding own arm, nervous = hands clasped.
- Motion (`ug`, `PLOOK.pose`): walk with body rising at the passing step, hip sway, foot lift + depth swing; idle
  breathing (shoulders), slow weight shift; eye contact + slight head turn toward the player within `lookR`;
  talk gestures (hand + nods) while the talk menu is open with that cast member (`TK.id`) or in cutscenes (`a.talk`).
- Performance: offscreen canvases are pooled by size (copying a big canvas for a small person was the main cost);
  close-ups taller than `maxRes` px render smaller and scale up. Headless (CPU) frame time at a talk-distance
  close-up: ~70 ms vs ~40 ms before; not measured on a real phone GPU.
- Known, pre-existing (not changed): in the shop some customers standing behind the back counter row lose their
  legs to the low-wall redraw in `drawFP`.

### Night economy — script block "NIGHT ECONOMY" at the end of the HTML, tuning in `ECON`
- **Energy** `S.en` / `enMax()` (100, +20 per stamina unlock). Serving a customer −6 (`finishSale`), searching trash −8,
  pickpocket attempt −10 (unlocks reduce). At 0 the night ends (`ecEndNight` → `closeDay`). The old 110 s timer no longer
  ends the night (`S.t` capped at 100); you can still close up via the sign. Energy and quota reset in `closeDay`.
  HUD: day chip shows ⚡ number + amber ring; open chip shows "👥 N left".
- **Customers per night** `S.custLeft` = 12 (+3 Neon, +3 Word of Mouth); `spawn` stops at 0.
- **Trash searching** (street only, empty-handed, cans/dumpsters/bag piles): 6 face-down tiles, 3 picks (+1 gloves);
  junk / cash / item / rare (Cold Wallet Drive or Hot Rolex). Each spot once per night (`S.srch`). Full storage → fenced.
- **Pickpocketing** (street pedestrians only, from behind): timing bar, tap in the green. Hit → cash or an item;
  miss → "HEY! THIEF!", heat +3, they run (unless Quiet Feet saves you). 2-minute cooldown per person.
- **Items**: 15 new black-market goods (`NEWI`: weed, bars, burner, fake ID, knuckles, switchblade, oxy, snow, snub
  revolver, Kevlar vest, ghost gun, sawn-off, cloned cards, cold wallet drive, hot Rolex) with SVG art (`ART2`) and 3D
  shapes. Old stock kept for sale: masks, relics, skeleton keys; other old items stay in saves but are no longer sold.
  Supplier pools follow unlocks (`ecPools`); new supplier **Iron Ike** appears with the Hardware unlock.
- **Case File** (design H2): opened from the night card ("📁 Case File — unlocks") or the counter tools. Tabs
  Contraband / Streets / Shop / Hustle; rows of taped polaroids; locked = ??? until the previous one is bought (`CF`, `S.unl`).
  Shop tab reuses the old upgrades (sets `S.ups`). Effects are wired in `ecPools`, `enMax`, `custQuota`, `eCost`, loot.
- Mockups kept in `BlackMarketBlock/mockups/` (A/B/C and hybrids H1–H3; H2 chosen).

### Crime look v2 (shotgun / mop / body bags) — script block "CRIME LOOK" at the end of the HTML
- Held items are real 3D models in camera space (`vmBox`/`vmTube`/`vmFaces`, lit by the room light at your position
  via `vmLight`), with rounded leather gloves (`vmGloves`). Shotgun: tilted so the barrel rises to just under the
  crosshair; vent rib, bead, mag tube, grooved wooden pump, receiver with ejection port + rail, grip.
- **Shotgun cooldown** `CRIME.fireCooldown` (0.95 s): fire is ignored while racking; USE shows PUMP / "Racking the pump…",
  a ring fills round the crosshair; recoil kick, pump slides back at `CRL.pumpAt`, red shell ejects, pump sound,
  muzzle flash + smoke.
- Mop held ready (head above the floor — the floor right at your feet is below the view); swish + dip when mopping.
  Folded body bag with zipper and yellow toe tag. Bag over the shoulder: folds, zipper, strap, glove.
- World props are 3D using the street helpers from the interior camera (`crIn3D`): lying body in the victim's clothes
  (`crBody3D`, look colours sk/c1/pc/hc), zipped body bag with zipper, pull tab, toe tag (`crBag3D`, also outside),
  yellow wringer mop bucket with leaning mop (`crMop3D`), open cardboard box of body bags with label (`crBox3D`).
- Floor props are hidden when a counter/table/rack is between you and them (`crLowBlocked`).

### Bug pass (after the crime systems)
- STASH / PUT BACK button (`#hold2`) was hidden underneath the USE button — now placed just above it every frame
  from USE's position. Hidden while carrying a body (USE already drops / dumps). Keys: **Q** = stash / put back / drop,
  **Esc** = leave the cameras.
- `crInit` self-repairs saves where the carried-body flag and `S.hold` disagree (drops the body at your feet).
- Cameras close automatically when the night ends (so the night card isn't hidden behind the feed).
- Body over the shoulder is smaller and hugs the left edge (no longer covers the joystick).
- Not a bug (original game): the top HUD auto-hides after 3.5 s and flashes back when money / rep / day change.
- Randomised stress test (6+ seeds × 140 mixed actions incl. save/reload): no errors, no negative stock, no NaN.

### Inside look v2 (shop interior, first person) — module "INSIDE LOOK" at the end of the HTML, tuning in `ILOOK`
- `drawFP` now ray-casts every column first, writing wall texels (`wallTI`) into a buffer that `iFloor` already filled
  with a per-pixel ceiling (painted pressed-tin tiles + beams every 3 tiles) and floor (worn varnished planks along x,
  the patterned rug at x 4.55–7.45 / y 5.5–10); `iFlush` draws it once; then shelves/counters/doors/props per column.
- Wall texture `iTex` (3 variants): stained plaster, cracks, water streaks, exposed-brick patches, conduit with brackets,
  outlets, crown moulding, dark panelled wainscot, chair rail, baseboard. `wallDecFP` no longer draws its own wainscot
  lines (posters/cables/tally still drawn).
- Interior lightmap `iLight` (rebuilt when furniture moves): bulbs (`LAMPS4`, flicker), shop window + door glass (cool
  street light), OPEN sign (red when open), register screen (green/orange), neon posters; occluded by walls/shelves;
  AO near walls. `ILK`/`ILKp` replace the old distance-only brightness for shelves, counters, doors, window and 3D props.
- Light cones under the bulbs (`iCones`).

### Street fixes
- Parked cars removed (too small next to people). Hydrants rarer (~8).
- Dumpster tiles `d` are walkable (`WALK` includes 'd'); the dumpster is a prop pushed flat against the wall with box
  collision (`p.box`), and no other props spawn next to one — so the 1-wide alley beside the shop is passable.

### Counter register
- The register/monitor screen faces the shopkeeper's side (back of the counter, `-p.fr`), not the customers.

### Player height (eye level)
- Player is 20% taller: first-person eye height is `EYEH=.6` of a storey (early helper script; was an implicit .5).
  Every first-person projection uses it: `y = hz + (H*.95/d)*(EYEH - z)` (walls, sprites, floor/ceiling casting,
  door/window views, crate, city facades, see-through, rail). 2.5D model `LK.player.h` 1.02 → 1.22.
- The name `EYE` is already taken (an SVG icon string) — don't name a constant `EYE`.

### Intentional quirks — do not "fix"
- `fpItem()` is dead code (never called); first-person items come from `bProps`. Left untouched.
- Standing against a wall/door in first person fills the screen — normal for the raycaster, not clipping.

### Verification
- Headless Chromium (phone 430×860 and desktop 1280×800): no console errors or warnings; all 14 items
  rendered in hand / 2.5D / first-person; 29 characters rendered incl. haggle/pay/carry; 15 s open-shop run.


## Vex look v2 (dedicated renderer)
- Block `VEX LOOK` (right after the CUSTOMERS/`ug` IIFE) wraps `drawPerson`: when `L===LK.vex` it calls `drawVex`, else falls through to `ug`. On error it logs `VEXERR` and falls back.
- Same frame as `ug` (feet at 0,0; hood peak about -43), so all callers (iso SP list, fig2, fp sprite, `tiVex`, comic panel 3) need no changes.
- Design (intentional, keep): deep hood with gold-embroidered rim, fur collar, open black overcoat with gold trim + burgundy lining, burgundy waistcoat with gold buttons + watch chain, gold tie, gold clasp chain, leather gloves + signet ring, gold-headed cane in his left hand (viewer's right), scar through his right eye, pointed goatee, gold tooth, cigar with drifting smoke, glowing amber eyes.
- Animation: `a.talk` drops the jaw (teeth + gold tooth) and moves the cigar from his mouth to his gesturing hand; `a.mv` strides, swings the coat hem and plants the cane.
- Palette lives in `VX` at the top of the block.

## Neon signs v2 (lettered)
- `oSign(text,rgb,vertical)` (just above `wallC`) pre-renders a neon sign canvas once (cached in `SIGNC`); `wallC` samples one 1-px column per screen column via `sg()`.
- `ur` is the left-to-right position along the facade computed from the hit point and wall normal (`hx*ny-hy*nx`), so text is never mirrored whatever way `u` runs on that face.
- Signs are boards with a real world size (`oSign(text,rgb,vert,aw,ah)`), rendered at ~72 px/unit and nearest-sampled so they match the 64 px/storey street textures; text is fitted to fill the board.
- Words live in `SIGNW`: our shop = "PIKE ST. GOODS" (address from the intro) on a 3.2-wide board centred on the entrance (SX0+6), z .89–1.15 so it sits under the upstairs sills; drawn after `seeThrough` so it crosses the window/door tiles; other shops pick a seeded word; vertical blade signs stack letters. Replaces the old random on/off bars that read as flat pink rectangles.

## Items v3 + Underworld (60 new items)
- Block: last `<script>` in BlackMarketBlock.html, "ITEMS v3 + UNDERWORLD". Data table `NEWI3` rows = `[id,name,cost,market,col,icon,rarity,shape,heat,supplier,unlockId]`; icon SVGs in `ART3`.
- Tuning: `ECON3={heat:[0,1,2,4],whaleP:.18,whaleBud:[300,1600]}` — heat added to `S.hot` per completed sale by the item's heat tier (0–3); tier 3 shows a red note.
- High rollers: once any tier-2 underworld unlock (party2/hard2/arm2/dark2/fence2) is owned, ~18% of spawns get a $300–1,600 budget (`c.whale=1`). Intentional: base budgets cap ~$280, so expensive items would never sell otherwise.
- Case File: new tabs DRUGS (PARTY, HARD STUFF) and RACKETS (ARMORY — requires Iron Ike's `hardware`; DARKNET; FENCE). Each row tier1 → tier2 → [tier3].
- New suppliers (appear when their tier-1 node is bought): Doc Rave 🧪 (`doc`, party1), El Primo 🐍 (`primo`, hard1), Ghost_404 👾 (`g404`, dark1). Fence items go to Sal, smuggled goods to the Seamstress, weapons to Ike.
- Wrappers (all in that block): `ecPools`, `cfBuy` (restock on new unlock), `finishSale` (heat), `spawn` (whales), `cfRender` (scrolls active tab into view — the tab strip scrolls horizontally on phones).

## Upgrades only at night + tutorial/menu overlap fixes
- INTENTIONAL: upgrades/unlocks can only be bought on the end-of-night card. `cfNight()` (= `#dayrec.show`) gates `cfOpen`, `cfBuy` and `buyUp`. The Case File button was removed from the counter tools, and the old UPGRADES list was removed from ☰ → Progress & settings (all 5 old upgrades already live in the Case File). Tutorial step 15 text no longer mentions the Case File in the tools.
- Tutorial card placement (`tutPlace` in the tutorial block): every 150 ms it slides the card vertically to the height that covers the least UI. Weights: spotlit element 40, world arrow 25, replies/speech/deal card/counter tools 6, buttons 3, rows/panels 1; slight bias to the top. Elements larger than half the screen are ignored.
- MENU CLEANUP block (last script): while `view==='mg'`, the first-person prompt and the `#uc` USE caption are cleared so they don't sit over menus.
- Removed stale startup messages "Welcome to The Alley" / "Swipe up on the Alley to enter your stall".

## Basement (grow / cook / bag)
- Block: "BASEMENT: grow tent, lab bench, packing table" (`<style>` + `#bsmt`/`#bsCook` markup + script, just before MENU CLEANUP). All tuning in `BASE`; saved state in `S.bsmt` = {pots:[{st,w,miss,q,dead}], wet, dry, raw:{id:n}, fumes, scorch, rep, repD}.
- Entry: trapdoor floor decal at back-room tile (11,1) (`BASE.hatch`), drawn by `bsHatch()` hooked into the first-person floor shader right after the blood decal. USE within 1.5 tiles → `bsOpen()`. Locked until Case File DRUGS → BASEMENT → Basement Lease (`bsmt1`). Line: bsmt1 → Carbon Filter (`bsmt2`, halves smell/fumes heat) → [Hidden Hatch `bsmt3` (raids ×.35), Pro Lab `bsmt4` (8 pots, +5 quality/night, meth, steadier/safer cooks, +1 yield)].
- Grow: plant ($25 seed, 2⚡) → must be watered every day (1⚡) → each watered night advances Seedling→Vegging→Flowering→Ready (3 nights). Missed night = wilting (−20 quality), two in a row = dead. Harvest (3⚡) → wet buds by quality (2–6) → dry overnight → bag into Weed Zip.
- Lab: hold-the-flame minigame (`bsCook`, Space also works), 9 s, quality = time in the green band; red zone for 0.8 s rolls a fire (lose batch, −$120, heat +12, −8⚡, lab scorched until next night). Recipes: coke ($150 → 2–6 Eightballs), crack ($5 + 1 coke → 3–4), meth (Pro Lab, $120 → 2–6). Quality changes yield, not price (intentional: inventory has no per-unit quality).
- Packing: baggies $1 each, product → `S.inv` (respects storage cap). Brick press: 8 loose coke → 1 Pure Uncut Kilo.
- Night (`closeDay` wrapper → `bsNight`): drying, growth/wilt/death, smell (2 per flowering, 3 per ready plant) + today's fumes added to heat (×.5 with filter), raid if heat ≥55: chance (heat−55)/90 (×.35 hatch) → everything seized, fine $200 + $15/item, heat −25. Report line shown on the end-of-night card and in the basement.
- If the night ends while downstairs, the cook is cancelled and the basement closes so the night card is visible. Player movement upstairs is frozen while the basement is open.

## World tags (no action buttons on screen)
- INTENTIONAL: in first person and on the street the only on-screen control is the joystick (+ the top bar and ☰). USE/DOWN/TALK/ENTER button, `#uc` caption, `#prompt`/`#oprompt` chips, `#hold2` STASH button and 🔊 are hidden via `body.wt` (Sound is in Settings). Don't bring them back.
- WORLD TAGS block: each frame it reads `fpTarget()` / `crOutT()` and pins a tappable `#wtag` pill on that object (projection copied from the tutorial arrow; anchor per target kind in `wtWorld`, slid down the object if it would land under the top bar). Tap = `interact()`. Holding gun/mop/bag shows a green `#wtagh` tag on the item in hand → `crHold2()`. Keyboard E/Enter still interact.
- Tutorial steps 2, 3 and 8 now say "tap the tag"; the tutorial card avoids tags.

## Pike Street cast (9 street characters)
- Block `PIKE STREET CAST` in BlackMarketBlock.html, inserted just before MENU CLEANUP. Tuning: `CAST_T`. State: `S.cast` (created lazily by `castS()`). Character list: `CAST` (id, name, role, emoji, spot, look).
- **Schedule (`castHere`)**: Mama Grits, Lil' Dime, Sgt. Kowalski, Gus, Nadia and Doc Stitches are out every night. Twitch is out on odd nights, Rook every 3rd night from night 4 (unless paid off, snitched on, robbed tonight, or tagged out), and Spray every 7th night. Spots are fixed; `cWalk` nudges each one onto a walkable tile.
- **Drawing**: the street sprite pass calls `castSP(SP)` (sprite kind 7) and draws it with `castDraw`. People use `drawPerson` with a `mkLook` base plus overrides; Biscuit is a hand-drawn dog. Delivery patrol cops are kind-7 sprites too.
- **Talking**: `crOutT` wrapper returns `{k:'cast',lbl:'TALK'}` within `CAST_T.reach` (1.7 tiles) while you face them, and the world tag sits over their head. Tapping it opens `#talk`, a bottom sheet with an avatar, a line, and choice buttons with cost and effect. The header shows cash, energy and heat. `moveOut` is frozen and the world tag is hidden while the sheet is open. It closes when you leave the street or the night ends.
- **Deals (`TALK[id]`)**:
  - **Mama Grits** — loans of $500/$1k/$2k at ×1.25, due in 5 nights. Late: each night 20% of your cash and 30⚡, and the debt grows ×1.1.
  - **Lil' Dime** — holds up to 10 units overnight and sells about 70% at `mkt`, keeping 25%. Bust chance is 15%, plus (heat−40)/200, capped at 80%; a bust loses the stash and adds +8 heat.
  - **Sgt. Kowalski**:
    - Bribe of $100 + 2×heat for −15 heat, once a night.
    - Tip-off for $100: `bsRaidChance` is multiplied by 0.5 tonight via `S.cast.tip`.
    - Snitch on Rook: Rook is gone 5 nights and heat −5; there's a 25% chance he finds out, which costs −$100 and 3 customers on his next visit.
    - Two refusals in a row add +10 heat.
  - **Twitch** — $30 rumor. Price spike: `S.dem` ×1.4 after the next `closeDay`. Supplier stock: +2 of the item, added after restock. Raid odds: answered right away. Three of his nights in a row ignored while heat is over 40 → +10 heat.
  - **Gus** — 3 common items (rarity ≤1) for a random rarity ≥2 item costing ≤$320. The Biscuit job: the dog hides at one of `DOGSPOTS`; tap him, then bring him back. Reward is a rarity ≥3 item, and trades become 2-for-1 afterward.
  - **Nadia** — delivery run: `DEL`, `delStart`, `delTick`, `delEnd`. One of `DROPS` more than 8 tiles away, 60 s, pay $80–200 scaled by distance, 6⚡, 2 a night.
    - Two patrol cops pace between you and the drop. Within 1.8 tiles they take the package (+6 heat); the HUD warns at 3.5.
    - A green beacon marks the drop, with an edge arrow when it's off-screen. `#delhud` shows the numeric timer. The GIVE tag appears at the drop.
  - **Rook** — while he's out, a `spawn` wrapper multiplies new customers' `bud` by 0.8. Pay $250 and he's gone 3 nights. Rob costs 15⚡ at 50/50: $150–400 plus 2–4 random drugs, or −25⚡ and +8 heat.
  - **Doc Stitches** — $40 for +30⚡, once a night. $20 patch-up for +20⚡ when `S.bsmt.scorch` is set.
  - **Spray** — mural $300: +2 customers a night for 7 nights, added to `S.custLeft` right away and after each `closeDay`. Tag Rook's turf $150: he skips his next visit.
- **Night card**: the `closeDay` wrapper does Dime, Twitch's snitch check and the loan-late check *before* the inner closeDay, and penalties, rumors, Rook and the mural *after* it (by then the day has rolled over). It writes `S.cast.rep`, which shows as a `.castrep` line on `#dayrec`.
- WORLD TAGS `blocked` list now includes `TK.on`.
- Test: scratchpad `items/cast_t.js` (every dialogue on phone and desktop, a loan default, a Dime bust, Rook robbed and snitched, the mural, rumors, Biscuit, a delivery caught and a delivery completed, the night card).

## Cast dialogue lines
- Block `CAST LINES` (its own `<script>`, just before PIKE STREET CAST) holds every cast line: `CLINES[id][situation]` = list of variants, with `{owe}`, `{due}`, `{item}`, `{n}`, `{heat}`, `{rc}`, `{sup}` placeholders.
- `cl(id,key,vars)` = line shown when a conversation opens. It stays the same while the box is open (keyed on `TK.seed`, which is set in `talkOpen`) and never repeats the previous visit's line. `cr(id,key,vars)` = random reply after a choice, never the same twice in a row.
- Situations per character, for example: Grits greet/friend/burned/give/due/late/paid/paidLate; Dime greet/good/bad/holding/give/back/full; Kowalski greet/hot/bribe/tipBase/tipNone/snitch/refuse/refuse2; Twitch greet/done/spike/sup/heat/raid/noraid.
- Every character has a free **💬 Small talk** choice (added in `talkRender`). It plays their `chat` lines in order (`S.cast.chat[id]` saves where you are), so the street's backstory unfolds over visits.
- Add lines by appending strings to the lists. No logic changes needed.

## Vex texts (one-time tips) — block "VEX TEXTS" (own `<script>`, after PIKE STREET CAST)
- `vtxt(id,msg,day)`: burner-phone text from Vex that slides in under the HUD (`#vtx`), never pauses, fades after `VTX.secs`, tap to close.
  With an `id` it shows once per save (`S.tips`). With a `day` it is dropped if it didn't get shown that night (no stale "Tomorrow" texts).
- Waits while the night card, tutorial card (`S.tut>=0`), ending card or cutscene is up.
- Triggers: first basement visit (`bsOpen` wrap), first street character (`talkOpen` wrap), first Nadia run (`delStart` wrap), first Mama Grits loan (poll).

## Vex's debt (the goal) — block "STORY: VEX'S DEBT", tuning in `STORY`
- You owe Vex `STORY.debt` ($8,000). Story nights count from `S.story.start` (0 on a new game; old saves start from the night they loaded).
- Every 7th story night (7/14/21/28) Vex collects that week's cut at close: `STORY.cuts` = $1,000 / $1,500 / $2,500 / $3,000.
  The plan said a flat $2,000/week; changed to a ramp because early margins are ~$20–25 a sale × 12 customers (~$250–400/night),
  so a flat $2,000 in week 1 would force nearly every new player to miss. Same $8,000 total.
- Early payments: pay box at the top of Vex's stock screen (`vexPay`): $500 / $1,000 (hidden when equal to the cut), "Pay the cut", "Pay all".
  Early money counts toward this week's cut; anything over rolls to the next week (`wkPaid`).
- Short at collection: he takes what you have but leaves `STORY.keep` ($25 rent), the rest + 20% rolls into next week (`carry`),
  his muscle takes 30% of every storage stack and halves ⚡ the next night, `missed`+1. The run never ends early (user's choice: bad ending only).
- Beats (story night → Vex text): 4 Rook, 9 Kowalski (+10 heat), 15 Mama Grits, 22 final week; reminder the night before each collection.
  Nights 15–21 Mama Grits offers a "Cover Vex" $2,000 loan at ×1.5 (her normal loans are ×1.25; same late rules).
- Ending at the first night card after the debt hits $0, or after story night 30: `clean` (paid, no missed weeks), `bruised` (paid, missed),
  `owned` (still owing). Ending card `#vend` shows after the night card closes; then free play, no more collections.
- HUD: desktop gets an "Owe Vex" chip (owed, progress bar, next cut + nights left). Phones (<600px) show it under the cash amount
  ("vex $8k / $1k · 6n"), because the phone HUD is already full. Night card line `.vexrep`.
- Test: scratchpad `story/t.js` (pay early, a paid week, a missed week, Grits' loan, all three endings, tips, phone + desktop) and `story/pb.js` (pay box + HUD).
