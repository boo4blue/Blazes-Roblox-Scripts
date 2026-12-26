# Tree Evolution — browser build (Steps 1–5)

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
(reach), Thorned Roots (attack), Broad Leaves (energy regen), Heartwood (storage), Wild Boughs (more
branch tips, faster branches, thorn / Razor Leaves hits paralyse), Hungry Roots (more root tips, stronger
Wrap / Impale that also give Mana), Taproot (tap **Make Taproot** on a root's card: tougher, absorbs more the
deeper it goes), Regrowth (limbs heal faster; withered ones recover where they are), Ironbark (limbs take
less damage) and Verdant Aura (a glowing ring around the trunk: wild creatures inside are slowed, friendly ones
heal, Mana and Nature Energy regrow faster). With **Seed Nurture**, buried seeds your roots bring home are kept;
control a branch and tap **Plant Seed** to drop one: it grows into a helper tree over 3 days, and each grown
helper raises Mana and Nature Energy regen. Helper trees survive rebirth. **No upgrade has a level cap**: each level costs 1.6× the last and gives its full effect.
The list is in `src/data/upgradeTuning.json`. Quick check: `npm run build && node tests/e2e/upgrades.mjs`.

### Roots & branches (Step 2)
Tap a branch, or **Roots & Branches** under the clock, to open a limb's card (the world slows). **Control**
dives the camera to its tip:

| Control | Result |
|---|---|
| Left joystick up / down | Grow toward where you look, up and down included (costs Nature Energy per metre) / pull back (heals) |
| Left joystick left / right | Turn the view (the tip follows while growing) |
| Split | Split the tip into two thinner tips |
| Stop | Stop pulling back |
| ‹ › | Previous / next root or branch |
| Drag on the right | Look around; look down and grow to dig, look up to climb |
| Buttons above the joystick | Actions for what is in reach: Absorb, Connect, Grab, Impale, Wrap, Break, Sense, Strike, Pick Fruit, Send Mana… |
| X | Back to the tree view |
| Tap something | Card with what this limb can do with it (distance, metres to grow, Energy); pick one and the limb grows there by itself and does it. Any joystick input stops it |
| Skill bar (above the joystick) | Skills fire from the tip: Razor Leaves at the last tapped creature (grows into range first), Drowse Spores around the tip |

Under the clearing are water pockets, mineral veins, mana crystals, buried seeds (bring them to the
trunk for Evolution), bones, dead roots, rocks (cracked ones can be broken) and grubs / beetles that bite
roots. Branches grow leaves (more energy regen) and can become Thorn (needs Thorned Roots), Fruit, Mana or
Sensory branches. Desktop: WASD / arrows + R / F.

### Rank, lifespan and skills (Step 3)
The status sheet has four tabs: **Status**, **Upgrades**, **Skills** and **Quests**.
- Your tree ages 1 year per in-game day. At Tier 0 it lives 20 years, and past that it **withers** (much less Nature Energy regen) until you **Break through** on the Status tab (3.00 Evolution).
- Tier 1 lives 200 years, is stronger, and lets you **choose one skill**. The skill buttons sit at the bottom left:

| Skill | Effect |
|---|---|
| Razor Leaves | Hit the selected creature from up to 30 m (8 Energy, 6 s cooldown) |
| Morning Mist | For 30 s, creatures you hurt do not flee (5 Mana) |
| Drowse Spores | For 20 s, creatures within 12 m of the trunk move slowly (10 Energy) |

Skills are **hidden until revealed**: Razor Leaves shows from the start, Morning Mist after the tree has hit creatures 5 times, Drowse Spores at Tier 1 (beast powers after the first friendly creature). A revealed skill can be the free breakthrough pick or bought in Tree Status › Skills › **Ready to learn** for Evolution (2.00 / 2.00 / 2.50).

Monsters have a Tier by level (Lv 1–4 = Tier 0, 5–8 = Tier 1, 9+ = Tier 2). Hitting one above your own Tier does half damage. Numbers live in `src/data/rankTuning.json`.

### Quests and rebirth (Step 4)
- **Main quests** run one after another and are always active. **Daily quests** arrive at every sunrise. Tap **Accept** to start one.
- Rewards are paid the moment a quest is done; there is nothing to claim.
- A popup on the right of the screen shows new quests, progress and completions. Tap it to open the Quests tab.
- **Rebirth**: from Tier 1 you can start a new life (Status tab → Rebirth…). If you wither for 3 years, the tree dies and rebirth is forced.
- When you are reborn, you keep **one** thing:
  - **Legacy**: a permanent bonus that stacks with every rebirth.
  - **Seed Memory**: 25% of your Evolution.
  - **Old Instinct**: one skill you learned.

Numbers live in `src/data/questTuning.json` and the `Rebirth` block of `rankTuning.json`.

### Life Essence and spirit fruit (Step 5)
- **Life Essence** has its own row under Roots & Branches ("Life Essence 2.4 / 10"). It fills by itself (+1 a day, up to 10). Tap the row to open the Essence card.
- **Brew**: 15 Nature Energy + 10 Mana + 10 Water → +1 essence.
- **Heal the tree** (1 essence): repairs every hurt or withered root and branch and adds 1 year of life (at most +5 years per life).
- **Feed Essence** (on a creature's card, inside root reach, 1 essence): heals it fully. After 3 feedings it is **Friendly**: it no longer flees from you, your own attacks cannot hurt it and Attack is gone from its card (other creatures can still hurt it: see Mortal friends). Feeding a friendly creature makes it evolve (+1 level, up to Lv 15).
- **Spirit fruit**: pour 2 essence into a Fruit branch (from its card) and its fruit becomes a gold spirit fruit. From Tier 1 a **Spirit** branch grows one by itself (about one a day). Eating a ripe one gives a random permanent bonus for this life (+5% Nature Energy regen, +0.05 attack or +5 storage) and +1 year of life (at most +20 per life).
- Creatures smell ripe spirit fruit from 30 m away. A wild creature that reaches it eats it and gains 2 levels. Friendly creatures leave it alone. Fruit close to the trunk is safer: hares will not come within 1.5 m of it.
- **Fruit**: tap a ripe fruit on a branch for its card: **Eat** (+12 Nutrients, +8 Nature Energy; a spirit fruit gives its gift), **Take** (into the fruit stock, shown on the Life Essence card) or **Drop** (it falls to the ground).
- Hares reach fruit hanging at most 0.5 m above the ground; glowmoths reach fruit at any height. Wild creatures come for fallen fruit within 14 m. Eating heals them and builds trust (fruit +1, spirit fruit +2 and 2 levels); 3 trust = Friendly. Friendly creatures leave your fruit alone; use **Give Fruit** on their card (inside root reach) instead.
- Fallen fruit rots after 1 in-game day; spirit fruit never does. Tap a spirit fruit on the ground and **Plant** it: after 2 days it is a **Spirit Bloom** that fills with Life Essence (+2 a day, up to 5). Control a root to it: **Absorb Bloom** takes its essence, **Connect Bloom** drinks it slowly.
- While controlling a branch, **Drop Fruit** / **Drop Spirit Fruit** lets a stocked fruit fall from its tip.
- Rebirth resets essence, its gifts and the fruit stock; friendships, fallen fruit and Spirit Blooms carry on.
- **Essence pond**: grow a branch until its tip hangs over a pond, tap the branch and tap **Drip Essence** (1 essence each, no limit to how much the pond holds). The pond glows gold, brighter with more essence.
- Creatures that drink from it heal and level up (no level cap). More essence = faster; stronger creatures level slower (never zero). Each drinker uses 0.01 essence per second.
- Wild creatures wander over now and then. Your friendly ones only drink when you tap **Drink** (they keep drinking until **Stop drinking**) or when **Self-drink** is On.
- **Commanding creatures** (Step 6a): learn **Beast Command** (Tree Status › Skills › Beast powers, once you have a friendly creature; also a breakthrough pick or the quest *A Friend in the Clearing*). Then tap a friendly creature › **Command**: Stay, Go here, Go to, Gather, Attack, Guard, Auto Hunt (keeps hunting wild creatures at or below its level), Adventure or Free. Orders that need a target show a banner: tap the ground or the object.
- **Possession / Shared Sight** (Step 6b): two more beast powers. Tap a friendly creature › **Possess** to move it with the joystick (Eat, Drink, Attack buttons) or **Shared Sight** to look through its eyes while it carries on. Both cost Mana every second, more for stronger creatures and the farther they are from the trunk; **Eyes / Behind** switches the camera and **Return** goes back. You snap back when the Mana runs out or a possessed creature is badly hurt (it then flees).
- **Mortal friends**: creatures fight back, and wild creatures attack friends of a lower level that come within 6 m. A friend that fights and drops below 30% health goes back to the tree to rest until 70%. A friend that dies leaves its body for 3 in-game days: its card has **Revive** (2 Life Essence, in root reach). It comes back a quarter of its levels lower (at least 1) and **Weakened** for 2 days (−20% health and attack). The tree cannot absorb a fallen friend's body.
- **Creature abilities** (Step 6c): every creature has its own **Stamina** and **Mana** (shown on its card), which grow with its level and refill over time (Mana faster while it drinks at a pond). Hares learn **Kick** (Lv 1), **Dash** (Lv 5) and **Burrow** (Lv 10: hides underground; a friendly hare digs up Nutrients and sometimes a seed). Glowmoths learn **Glow Dust** (Lv 1: slows foes), **Soar** (Lv 5: flies out of reach) and **Lure Light** (Lv 10: draws creatures of the other side). Creatures, wild ones included, use them on their own; you can also tap a friend's ability on its card (inside root reach; a long-range ability reaches further) or while possessing it. A possessed friend uses its own Mana first, then the tree's.
- **Friend skill tree**: each level a friend gains gives a skill point. Tap **Skill Tree** on its card to open its own menu: put points into Health, Attack, Defense, Speed, Stamina or Mana, rank its abilities up (stronger, longer, cheaper), unlock an ability before its level, or learn two branch skills per ability (Stunning Kick, Sleep Dust, Healing Wind…). Turn **Auto** on to let it spend by its species' plan; **Reset** refunds everything for 1 Life Essence. Wild creatures spend their points at random.
- **The open world** (step A): the clearing now sits in a hollow inside a 2 km forest. Canyon walls rise east and west, hills roll out to the Greenwood (conifers and broadleaf trees with open glades), and a ring of snow-capped mountains closes the world about 1 km out. Far land fades into haze. Possess a friend to walk it out of the clearing (up to 880 m; steep slopes stop it). Possession Mana cost grows with distance from the trunk. **The named areas** (step B): Mistveil Ridge to the north (a misty ridge; the mist closes in as you climb it), Old Jaw Mire to the north-east (a sunken swamp of dead trees and reeds), Glowdeep to the east (a cave mouth ringed with glowing crystals), Monkey Crown and Hawk Cliffs to the south (the highest peak and a sheer table rock), Silkhollow to the west (a winding ravine strung with silk and huge webs) and the Elder Grove to the south-west (giant mossy trees). Water, the underground river and each area's creatures come in later steps.
- **Advanced Tree Evolution** (part 1): the Tier 1 breakthrough lets you choose an evolution path: Spiritleaf (Mana and aura), Thornfang (attack and drain), Worldroot (reach, root tips, storage) or Lifebloom (healing). Each species has benefits and a drawback, and stacks with your upgrades. Tier 2 opens the advanced form, or the Spiritfang hybrid once the Predator or Spirit path is revealed too. Paths reveal themselves from how you play (Mana absorbed, kills, root grown, friends made). Hidden paths cost double. Species cost Evolution plus rare materials: Ancient Seeds, Spirit Cores, Beast Cores, Elemental Shards and Abyssal Fragments. Everything is on the new Evolution tab of Tree Status. Abyssal and Elemental come later; rebirth lets the next life choose again. Each species also brings a skill on the bottom-left bar (part 2): Spirit Pulse heals friends, Thorn Barrage hits every wild creature nearby, Rootquake hits and stuns, Life Blossom heals friends and your roots and branches; advanced forms make it stronger. Thornfang trees get an extra Beast Core per Tier 1+ kill; Lifebloom trees win trust faster, their aura heals friends faster and their fruit ripens sooner. **Mutations** (part 3): 24 mutations across Root, Trunk, Branch, Leaf, Heart and Sensory, each with benefits and a drawback. They are discovered through play (grow roots, absorb water, use skills, make friends…), then bought with Evolution and rare materials on the Evolution tab's Mutations view. Some exclude each other, rare ones need a matching path, and each one you own makes the next cost 25% more. They last for this life. **Your tree changes shape** (part 4): each Tier makes it bigger (×1.6, then ×2.4) and stores more (+10, then +20); the species sets its build and colour and adds thorns, glowing motes, root buttresses or blossoms; some mutations show too (stone plates, a thicker pillar trunk, more branches or roots, silver leaves, fruit, a glowing heart). When it changes, the tree grows into its new form while the camera circles it (Skip ends it); your roots and branches move to the bigger trunk and the camera pulls back to fit the tree. **Evolution screen** (part 5): Tree Status › Evolution shows a summary and **Open Evolution**, a full screen with a 3D preview of your tree (drag to turn, pinch or scroll to zoom; it spins slowly on its own) next to the species and mutation lists. Tap any species or mutation to try it on: the preview shows how your tree would look, with the numbers before → after; **Current tree** goes back. Evolve / Take still buy; Evolve closes the screen so you see the transformation. A breakthrough with a species pick opens the screen.
- **Effects**: creature abilities now have particles and body motion (Kick sparks and a shock ring with a lunge, Dash wind and a dust trail, Burrow dirt sprays and a pop out of the ground, Glow Dust sparkles, Soar gusts, Lure Light glowing motes). Hits flash the creature red and show a red number; heals flash green with a green number. Stunned creatures get circling stars, sleeping ones float z's. On **High** quality bright effects glow (bloom). The tree's own powers have effects too: Razor Leaves fly from the canopy (or the controlled tip) to the target, Morning Mist rolls fog around the trunk, Drowse Spores fill their cloud with drifting spores; root and branch actions show thorns (Impale), vines (Wrap, and around a held creature), shards (Break), rings and motes (Connect, Sense, Grab, Absorb), thorn bursts (Strike) and a thorn-and-leaf guard (Barrier); a root drinking from water or a crystal has a glow running up it. Card actions and big moments too: Analyze sends out a scan ring, Protect bursts leaves and keeps a green leaf bubble around the creature, a creature levelling up gets gold stars and a "Lv N" word, befriending pops hearts, reviving a fallen friend raises a column of light, brewing essence swirls motes, and spending skill points sparkles.

Numbers live in `src/data/essenceTuning.json`.

Progress saves on the phone every 5 s and when the app goes to the background.

## Develop
Needs Node 18+ and Python 3 (for zig, installed automatically into `.tools/` on first wasm build).

```
npm install
npm run build:wasm   # only after changing ../TreeEvolution/Source/TreeEvolution/Core/*.cpp
npm run dev          # local server
npm test             # unit tests (core ports, WASM geometry, data parity, actions, growth)
npm run build        # typecheck + dist/
npm run shots        # headless phone run + screenshots in tests/e2e/shots/
```

`src/wasm/tree_core.wasm` is committed so the web build works without a C++ toolchain.
Gameplay numbers live only in `src/data/tuning.json` (identical to the Unreal tuning file; a test
enforces it). Browser-only numbers live in `src/config/webTuning.ts`; Step 2 (roots / branches / underground) numbers
in `src/data/growthTuning.json`.
