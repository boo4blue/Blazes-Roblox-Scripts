// Headless check on a Galaxy Note 10-sized landscape screen: loads the built game, drives it with
// real touch input, saves screenshots and fails on any console error or warning.
// Usage: npm run build && npm run shots   (writes tests/e2e/shots/*.png)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = fileURLToPath(new URL('.', import.meta.url));
const dist = join(here, '../../dist');
const out = join(here, 'shots');
mkdirSync(out, { recursive: true });

const NOTE10_LANDSCAPE = { width: 869, height: 411 }; // CSS px of a 1080x2280 screen at DPR 2.625
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(join(dist, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;

const problems = [];
let growthBefore = '';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: NOTE10_LANDSCAPE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
page.on('console', (m) => {
  // SwiftShader's "GPU stall due to ReadPixels" comes from taking the screenshots themselves.
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`saved ${name}.png`);
};
const tapNearest = async (prefix) => {
  const p = await page.evaluate((pre) => window.__tree.debugScreenPoint(pre), prefix);
  if (!p) throw new Error(`no visible object starting with ${prefix}`);
  await page.touchscreen.tap(p.x, p.y);
  return p;
};

try {
  await page.goto(url);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(2500);
  await shot('1-eye-view');
  // Step 4: a new game announces its first main quest in the popup.
  const firstQuest = await page.evaluate(() => window.__tree.debugQuests());
  if (firstQuest.main !== 'm_water' || firstQuest.popup !== 'new:m_water') problems.push(`first quest not announced: ${JSON.stringify(firstQuest)}`);
  else console.log(`first quest announced: ${firstQuest.popup}; dailies ${firstQuest.dailies.map((d) => d.id).join(', ')}`);
  // Park the main quests during Steps 1-3 so their rewards do not shift the exact Evolution checks.
  await page.evaluate(() => {
    const g = window.__tree;
    g.quests.restore({ mainIndex: 999, mainProgress: 0, dailies: [] });
    g.debugQuestPopupClear();
  });

  // Look drag on the right side of the screen.
  await page.evaluate(async () => {
    const c = document.getElementById('scene');
    const fire = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    fire('pointerdown', 700, 200);
    for (let i = 1; i <= 10; i++) {
      fire('pointermove', 700 - i * 12, 200 + i * 2);
      await new Promise((r) => setTimeout(r, 16));
    }
    fire('pointerup', 580, 220);
  });
  await wait(1200);

  await tapNearest('plant_');
  await wait(1500);
  await shot('2-popup');
  const panelOpen = await page.evaluate(() => document.getElementById('panel').classList.contains('open'));
  if (!panelOpen) problems.push('panel did not open after tapping a plant');
  const scale = await page.evaluate(() => window.__tree.clock.timeScale.getCurrent());
  if (scale > 0.5) problems.push(`world not slowed while selected (time scale ${scale})`);

  // Run the first available action and check that a resource number changed.
  const before = await page.evaluate(() => [...document.querySelectorAll('.res-value')].map((e) => e.textContent).join('|'));
  const action = page.locator('.action:not(.unavailable):not(.locked)', { hasText: 'Absorb' }).first();
  const label = await action.locator('.a-label').textContent();
  const box = await action.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await wait(1600);
  await shot('3-after-action');
  const after = await page.evaluate(() => [...document.querySelectorAll('.res-value')].map((e) => e.textContent).join('|'));
  console.log(`action "${label}": ${before} -> ${after}`);

  // Monster levels + Evolution: bring one hare into root reach, attack it until it dies, absorb it.
  await page.evaluate(() => window.__tree.interaction.deselect());
  const kill = await page.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare');
    const it = g.forest.interactables[i];
    const prop = g.forest.props[i];
    const trunk = g.forest.sapling.trunk;
    prop.root.position.set(trunk[0] + 2.5, prop.root.position.y, trunk[2] + 1.5);
    prop.root.updateMatrixWorld(true);
    g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
    g.interaction.select(it);
    const level = it.getLevel();
    const before = g.evolution.points;
    let hits = 0;
    while (it.id === 'animal_hare' && hits < 20) {
      g.interaction.execute('attack');
      hits++;
    }
    const afterKill = g.evolution.points;
    g.interaction.execute('absorb_nutrients');
    return { level, hits, killGain: afterKill - before, absorbGain: g.evolution.points - afterKill, id: it.id };
  });
  console.log(`hare Lv ${kill.level}: ${kill.hits} hits, kill +${kill.killGain.toFixed(3)}, absorb +${kill.absorbGain.toFixed(3)} (${kill.id})`);
  if (kill.id !== 'remains_hare') problems.push('hare did not die');
  if (Math.abs(kill.killGain - 0.1 * kill.level) > 1e-6) problems.push(`kill paid ${kill.killGain}, expected ${0.1 * kill.level}`);
  if (!(kill.absorbGain > 0)) problems.push('absorbing remains paid no Evolution');
  await wait(1200);
  await shot('3b-killed-hare');
  await page.evaluate(() => window.__tree.interaction.deselect());

  // Night, then the next dawn pays the daily Evolution point.
  await page.evaluate(() => window.__tree.debugAdvanceDay(900 - window.__tree.dayClock.seconds));
  await wait(1500);
  await shot('3c-night');
  const clockText = await page.locator('#clock').innerText();
  if (!/Day 1 · Night 5:00 left|Day 1 · Night 4:5\d left/.test(clockText)) problems.push(`unexpected clock text: ${clockText}`);
  const beforeDawn = await page.evaluate(() => window.__tree.evolution.points);
  await page.evaluate(() => window.__tree.debugAdvanceDay(1230 - window.__tree.dayClock.seconds));
  await wait(800);
  await shot('3d-dawn');
  const dawnGain = (await page.evaluate(() => window.__tree.evolution.points)) - beforeDawn;
  if (Math.abs(dawnGain - 0.1) > 1e-6) problems.push(`dawn paid ${dawnGain}, expected 0.1`);
  else console.log(`dawn paid +${dawnGain.toFixed(2)}; clock: ${(await page.locator('#clock').innerText()).replace(/\n/g, ' | ')}`);
  await page.evaluate(() => window.__tree.debugAdvanceDay(1500 - window.__tree.dayClock.seconds)); // back to midday
  await wait(3500); // let the dawn toast fade

  // Tree status: tap the clock box, buy Deep Roots with a real tap, check points and level.
  // Kill rewards depend on the hare's random level, so top up to a fixed 1.00 for a deterministic purchase.
  await page.evaluate(() => window.__tree.evolution.add(Math.max(0, 1 - window.__tree.evolution.points), 'dawn'));
  await wait(3500);
  const clockBox = await page.locator('#clock').boundingBox();
  await page.touchscreen.tap(clockBox.x + clockBox.width / 2, clockBox.y + clockBox.height / 2);
  await wait(600);
  if (!(await page.evaluate(() => document.getElementById('status').classList.contains('open')))) problems.push('status sheet did not open');
  await shot('3e-status');
  const upTab = await page.locator('#status [data-tab="upgrades"]').boundingBox();
  await page.touchscreen.tap(upTab.x + upTab.width / 2, upTab.y + upTab.height / 2);
  await wait(400);
  const evoBefore = await page.evaluate(() => window.__tree.evolution.points);
  const buy = await page.locator('[data-upgrade="deep_roots"]').boundingBox();
  await page.touchscreen.tap(buy.x + buy.width / 2, buy.y + buy.height / 2);
  await wait(500);
  const bought = await page.evaluate(() => ({ lv: window.__tree.upgrades.level('deep_roots'), pts: window.__tree.evolution.points }));
  if (bought.lv !== 1 || Math.abs(evoBefore - bought.pts - 0.3) > 1e-6) problems.push(`upgrade not bought: ${JSON.stringify(bought)} from ${evoBefore}`);
  else console.log(`bought Deep Roots Lv 1: Evolution ${evoBefore.toFixed(2)} -> ${bought.pts.toFixed(2)}`);
  await shot('3f-status-bought');
  const closeStatus = await page.locator('button[aria-label="Close status"]').boundingBox();
  await page.touchscreen.tap(closeStatus.x + closeStatus.width / 2, closeStatus.y + closeStatus.height / 2);
  await wait(500);

  // ---------------- Step 2: roots & branches
  const G = () => page.evaluate(() => window.__tree.debugGrowth());
  const tapSel = async (sel) => {
    const b = await page.locator(sel).first().boundingBox();
    if (!b) throw new Error(`not visible: ${sel}`);
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  const fill = () => page.evaluate(() => window.__tree.resources.ledger.setValue('NatureEnergy', window.__tree.resources.capacity('NatureEnergy')));
  const hold = (sel, dx, dy, ms) =>
    page.evaluate(
      async ([sel, dx, dy, ms]) => {
        const j = document.querySelector(sel);
        const r = j.getBoundingClientRect();
        const x = r.left + r.width / 2 + dx * r.width * 0.45;
        const y = r.top + r.height / 2 + dy * r.height * 0.45;
        const fire = (type) => j.dispatchEvent(new PointerEvent(type, { pointerId: 11 + sel.length, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        fire('pointerdown');
        await new Promise((res) => setTimeout(res, ms));
        fire('pointerup');
      },
      [sel, dx, dy, ms],
    );
  const holdBoth = (sel, ms) =>
    page.evaluate(
      async ([sel, ms]) => {
        const b = document.querySelector(sel);
        const j = document.getElementById('joystick');
        const r = j.getBoundingClientRect();
        const fire = (el, type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        const br = b.getBoundingClientRect();
        fire(b, 'pointerdown', 31, br.left + 5, br.top + 5);
        fire(j, 'pointerdown', 32, r.left + r.width / 2, r.top + r.height * 0.06);
        await new Promise((res) => setTimeout(res, ms));
        fire(j, 'pointerup', 32, r.left + r.width / 2, r.top + r.height * 0.06);
        fire(b, 'pointerup', 31, br.left + 5, br.top + 5);
      },
      [sel, ms],
    );
  const limb = (g, id) => g.limbs.find((l) => l.id === id);
  await fill();

  // 1. Tap a branch in view: its card opens and the world slows. Roots are under the soil (their
  //    flare is right below the eye-view camera), so a root is picked from the overview list.
  let g0 = await G();
  const root0 = g0.limbs.find((l) => l.kind === 'root');
  let tapped = null;
  for (const b of g0.limbs.filter((l) => l.kind === 'branch')) {
    const p = await page.evaluate((id) => window.__tree.debugLimbScreenPoint(id, 'tip'), b.id);
    if (p && p.x > 260 && p.x < 760 && p.y > 120 && p.y < 380) {
      await page.touchscreen.tap(p.x, p.y);
      await wait(900);
      tapped = b;
      break;
    }
  }
  let gs = await G();
  if (!tapped || !gs.card || gs.selected !== tapped.id) problems.push(`tapping a branch did not open its card (branch on screen: ${!!tapped}, selected ${gs.selected})`);
  else console.log(`tapped ${tapped.name}: card open`);
  const slowed = await page.evaluate(() => window.__tree.clock.timeScale.getCurrent());
  if (slowed > 0.5) problems.push(`world not slowed with a limb card open (${slowed})`);
  await shot('7-branch-card');
  await tapSel('#limbcard button[aria-label="Close"]');
  await wait(400);
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${root0.id}"]`);
  await wait(900);
  gs = await G();
  if (!gs.card || gs.selected !== root0.id) problems.push('picking a root in the overview did not open its card');
  await shot('7-root-card');

  // 2. Control: smooth dive under the soil.
  await tapSel('#limbcard [data-action="control"]');
  await wait(400);
  await shot('7a-dive');
  await wait(2200);
  gs = await G();
  if (gs.mode !== 'control' || gs.controlled !== root0.id) problems.push(`not controlling ${root0.name}: ${gs.mode} ${gs.controlled}`);
  if (gs.blend < 0.9) problems.push(`camera not underground (blend ${gs.blend})`);
  await shot('7b-root-control');

  // 3. Joystick up grows (costs energy), left turns, ▼ digs deeper.
  const e0 = gs.energy;
  const len0 = limb(gs, root0.id).length;
  await hold('#joystick', 0, -1, 2500);
  gs = await G();
  const len1 = limb(gs, root0.id).length;
  if (!(len1 > len0 + 0.3)) problems.push(`joystick did not grow the root: ${len0.toFixed(2)} -> ${len1.toFixed(2)}`);
  if (!(gs.energy < e0)) problems.push(`growing cost no energy: ${e0} -> ${gs.energy}`);
  console.log(`grew ${root0.name} ${len0.toFixed(2)} -> ${len1.toFixed(2)} m, energy ${e0.toFixed(1)} -> ${gs.energy.toFixed(1)}`);
  const tipA = limb(gs, root0.id).tip;
  await hold('#joystick', -0.85, -0.5, 1500);
  const y0 = limb(await G(), root0.id).tip[1];
  await holdBoth('#ctl-down', 1800);
  gs = await G();
  const tipB = limb(gs, root0.id).tip;
  if (!(tipB[1] < y0 - 0.05)) problems.push(`▼ did not dig deeper: ${y0.toFixed(2)} -> ${tipB[1].toFixed(2)}`);
  console.log(`steered tip (${tipA.map((v) => v.toFixed(2))}) -> (${tipB.map((v) => v.toFixed(2))})`);
  await shot('7c-root-steered');

  // 4. Something in reach: contextual Absorb appears, tapping it adds Water.
  await page.evaluate(() => window.__tree.debugBringNear('water'));
  await wait(700);
  const water0 = await page.evaluate(() => window.__tree.resources.get('Water'));
  if ((await page.locator('#control .ctl-action[data-action="absorb"]:visible').count()) === 0) problems.push('no Absorb button next to a water pocket');
  else {
    await tapSel('#control .ctl-action[data-action="absorb"]');
    await wait(500);
    const water1 = await page.evaluate(() => window.__tree.resources.get('Water'));
    if (!(water1 > water0)) problems.push(`absorb added no water: ${water0} -> ${water1}`);
    else console.log(`absorbed water ${water0.toFixed(1)} -> ${water1.toFixed(1)}`);
  }
  await shot('7d-absorb');

  // 5. Grab a buried seed and pull it back to the trunk for Evolution.
  await page.evaluate(() => window.__tree.debugBringNear('seed'));
  await wait(700);
  const evo0 = await page.evaluate(() => window.__tree.evolution.points);
  if ((await page.locator('#control .ctl-action[data-action="grab"]:visible').count()) === 0) problems.push('no Grab button next to a buried seed');
  else {
    await tapSel('#control .ctl-action[data-action="grab"]');
    await wait(400);
    if (!limb(await G(), root0.id).held) problems.push('seed not held after Grab');
    await shot('7e-grab');
    await fill();
    await hold('#joystick', 0, 1, 6000);
    const evo1 = await page.evaluate(() => window.__tree.evolution.points);
    gs = await G();
    if (limb(gs, root0.id).held || !(evo1 > evo0)) problems.push(`seed not delivered: held ${JSON.stringify(limb(gs, root0.id).held)}, Evolution ${evo0} -> ${evo1}`);
    else console.log(`seed delivered: Evolution ${evo0.toFixed(2)} -> ${evo1.toFixed(2)}, root pulled back to ${limb(gs, root0.id).length.toFixed(2)} m`);
  }

  // 6. Out of energy: growth stops, then only creeps at what regeneration pays, with a warning.
  await page.evaluate(() => window.__tree.resources.ledger.setValue('NatureEnergy', 0));
  const lenE = limb(await G(), root0.id).length;
  const holdMs = 1200;
  const t0 = await page.evaluate(() => window.__tree.clock.worldTime);
  await hold('#joystick', 0, -1, holdMs);
  const t1 = await page.evaluate(() => window.__tree.clock.worldTime);
  gs = await G();
  const regen = await page.evaluate(() => window.__tree.resources.regenPerSecond('NatureEnergy'));
  const perMetre = parseFloat((await page.locator('.ctl-line').innerText()).match(/([\d.]+) Energy\/m/)[1]);
  const crept = limb(gs, root0.id).length - lenE;
  const allowed = (regen * (t1 - t0)) / perMetre + 0.06;
  if (crept > allowed) problems.push(`root grew ${crept.toFixed(2)} m without energy (regen pays ${allowed.toFixed(2)} m)`);
  else console.log(`no energy: grew ${crept.toFixed(2)} m in ${(t1 - t0).toFixed(1)} s (regen ${regen.toFixed(2)}/s pays ${allowed.toFixed(2)} m)`);
  const warnText = await page.locator('.ctl-warn').innerText();
  if (!/energy/i.test(warnText)) problems.push(`no out-of-energy warning: "${warnText}"`);
  await shot('7f-no-energy');
  await fill();

  // 7. Grow, then Split into two tips; › switches between them.
  await hold('#joystick', 0, -1, 2200);
  await tapSel('#ctl-split');
  await wait(1800);
  gs = await G();
  const parent = limb(gs, root0.id);
  if (!parent.sealed || gs.controlled === root0.id) problems.push(`split failed: sealed ${parent.sealed}, controlling ${gs.controlled}`);
  await hold('#joystick', 0.6, -0.8, 1500);
  await shot('7g-split');
  const ctl0 = (await G()).controlled;
  await tapSel('#control button[aria-label="Next"]');
  await wait(1800);
  const ctl1 = (await G()).controlled;
  if (ctl0 === ctl1) problems.push('› did not switch limbs');
  console.log(`split ${root0.name}; switched ${ctl0} -> ${ctl1}`);

  // 8. Network overview.
  await tapSel('#ctl-network');
  await wait(900);
  if (!(await G()).overview) problems.push('network overview did not open');
  await shot('8-network');
  await tapSel('#network .s-header button[aria-label="Close"]');
  await wait(400);

  // 9. Exit glides back above ground.
  await tapSel('#ctl-exit');
  await wait(2600);
  gs = await G();
  if (gs.mode !== 'tree' || gs.blend > 0.01) problems.push(`exit failed: ${gs.mode}, blend ${gs.blend}`);
  await shot('8b-exit');

  // 10. Branch: control from the overview, grow it, grab a seed pod.
  const branch = gs.limbs.find((l) => l.kind === 'branch');
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${branch.id}"] .pill`);
  await wait(2600);
  gs = await G();
  if (gs.controlled !== branch.id || gs.blend > 0.01) problems.push(`branch control failed: ${gs.controlled} blend ${gs.blend}`);
  const bl0 = limb(gs, branch.id).length;
  await hold('#joystick', 0, -1, 2200);
  const bl1 = limb(await G(), branch.id).length;
  if (!(bl1 > bl0 + 0.2)) problems.push(`branch did not grow: ${bl0} -> ${bl1}`);
  await shot('9-branch-control');
  const pod = await page.evaluate(() => (window.__tree.debugBringNear('seed_windborne') && 'seed_windborne') || (window.__tree.debugBringNear('mushroom_puffball') && 'mushroom_puffball'));
  if (pod) {
    await wait(700);
    if ((await page.locator('#control .ctl-action[data-action="grab"]:visible').count()) === 0) problems.push('no Grab button next to a seed pod');
    else {
      await tapSel('#control .ctl-action[data-action="grab"]');
      await wait(500);
      if (!limb(await G(), branch.id).held) problems.push(`branch did not grab the ${pod}`);
      await shot('9b-branch-grab');
    }
  } else console.log('no seed pod or puffball available to grab (layout)');
  const res0 = await page.evaluate(() => JSON.stringify(['Water', 'Nutrients', 'Mana', 'NatureEnergy'].map((id) => window.__tree.resources.get(id).toFixed(1))));
  await hold('#joystick', 0, 1, 1500);
  const bl2 = limb(await G(), branch.id).length;
  if (!(bl2 < bl1)) problems.push(`branch did not pull back: ${bl1} -> ${bl2}`);
  console.log(`branch ${branch.name}: ${bl0.toFixed(2)} -> ${bl1.toFixed(2)} -> ${bl2.toFixed(2)} m`);
  if (pod) {
    const held = limb(await G(), branch.id).held;
    const res1 = await page.evaluate(() => JSON.stringify(['Water', 'Nutrients', 'Mana', 'NatureEnergy'].map((id) => window.__tree.resources.get(id).toFixed(1))));
    if (held) problems.push(`${pod} not delivered to the trunk`);
    else console.log(`branch brought the ${pod} to the trunk: ${res0} -> ${res1}`);
  }
  const nextBranch = await page.locator('#control button[aria-label="Next"]').count();
  if (nextBranch) {
    await tapSel('#control button[aria-label="Next"]');
    await wait(1500);
  }
  await tapSel('#ctl-exit');
  await wait(2400);

  // 11. Branch card: Thorn is locked without Thorned Roots, Fruit can be chosen.
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${branch.id}"]`);
  await wait(900);
  await tapSel('#limbcard [data-action="type"]');
  await wait(300);
  if ((await page.locator('#limbcard [data-action="type:thorn"].unavailable').count()) === 0) problems.push('Thorn type not locked without Thorned Roots');
  await shot('9c-branch-types');
  await tapSel('#limbcard [data-action="type:fruit"]');
  await wait(400);
  if (limb(await G(), branch.id).type !== 'fruit') problems.push('branch type not set to Fruit');
  await shot('9d-branch-card');
  await tapSel('#limbcard button[aria-label="Close"]');
  await wait(400);
  growthBefore = (await G()).limbs.map((l) => `${l.id}:${l.length.toFixed(2)}`).join(',');

  // ---------------- Step 3: lifespan, breakthrough, skill choice, active skill
  const R = () => page.evaluate(() => window.__tree.debugRank());
  await page.evaluate(() => window.__tree.debugAdvanceDay(20 * 1200)); // 20 years: past the Tier 0 lifespan, inside the grace years
  await wait(600);
  let rank = await R();
  if (!rank.withered || rank.life.age < rank.life.cap || rank.life.dead) problems.push(`tree not withered (alive) after 20 days: ${JSON.stringify(rank.life)}`);
  const witherText = await page.locator('#clock').innerText();
  if (!/Withering/.test(witherText)) problems.push(`clock does not show withering: ${witherText}`);
  const regenWithered = await page.evaluate(() => window.__tree.upgrades.bonus('EnergyRegen'));
  await page.evaluate(() => window.__tree.evolution.add(Math.max(0, 3.2 - window.__tree.evolution.points), 'dawn'));
  await wait(3500);
  await tapSel('#clock');
  await wait(600);
  await shot('10-status-withered');
  const evoBeforeBt = (await R()).evolution;
  await tapSel('#breakthrough');
  await wait(600);
  rank = await R();
  if (rank.tier !== 1 || !rank.choosing || Math.abs(evoBeforeBt - rank.evolution - 3) > 1e-6) problems.push(`breakthrough failed: ${JSON.stringify(rank)}`);
  if (rank.withered) problems.push('still withered after breakthrough');
  const regenAfter = await page.evaluate(() => window.__tree.upgrades.bonus('EnergyRegen'));
  if (!(regenAfter > regenWithered)) problems.push(`regen bonus did not recover: ${regenWithered} -> ${regenAfter}`);
  console.log(`breakthrough to Tier 1: life ${rank.life.age.toFixed(1)} / ${rank.life.cap}, regen bonus ${regenWithered.toFixed(2)} -> ${regenAfter.toFixed(2)}`);
  await shot('10b-skill-choice');
  await tapSel('#status [data-skill="razor_leaves"] .st-buy');
  await wait(500);
  rank = await R();
  if (rank.choosing || rank.skills.join() !== 'razor_leaves') problems.push(`skill not learned: ${JSON.stringify(rank)}`);
  await shot('10c-skills-learned');
  await tapSel('button[aria-label="Close status"]');
  await wait(600);
  // Razor Leaves on a hare at range (out of root reach), by tapping the skill button.
  const target = await page.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
    if (i < 0) return null;
    const it = g.forest.interactables[i];
    const prop = g.forest.props[i];
    const trunk = g.forest.sapling.trunk;
    prop.root.position.set(trunk[0] + 9, prop.root.position.y, trunk[2] + 6);
    prop.root.updateMatrixWorld(true);
    g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
    g.interaction.select(it);
    return { i, health: it.health, level: it.getLevel() };
  });
  if (!target) problems.push('no live hare for Razor Leaves');
  else {
    await wait(900);
    const energyBefore = await page.evaluate(() => window.__tree.resources.get('NatureEnergy'));
    await tapSel('#skillbar [data-skill="razor_leaves"]');
    await wait(500);
    const res = await page.evaluate((i) => {
      const it = window.__tree.forest.interactables[i];
      return { id: it.id, health: it.health, energy: window.__tree.resources.get('NatureEnergy'), toast: document.getElementById('toast').textContent };
    }, target.i);
    if (!(res.id !== 'animal_hare' || res.health < target.health)) problems.push(`Razor Leaves did no damage: ${JSON.stringify(res)}`);
    if (Math.abs(energyBefore - res.energy - 8) > 0.5) problems.push(`Razor Leaves cost wrong: ${energyBefore} -> ${res.energy}`);
    console.log(`Razor Leaves on hare Lv ${target.level}: ${res.toast}`);
    await shot('10d-razor-leaves');
  }
  await page.evaluate(() => window.__tree.interaction.deselect());
  await wait(400);

  // ---------------- Step 4: quests (popup, Quests tab, daily accept, auto rewards)
  const Q = () => page.evaluate(() => window.__tree.debugQuests());
  await page.evaluate(() => {
    const g = window.__tree;
    g.interaction.deselect();
    g.quests.restore({ mainIndex: 0, mainProgress: 0, dailies: [] });
    g.quests.rollDailies();
    g.debugQuestPopupClear();
  });
  await page.evaluate(() => window.__tree.debugQuestEvent({ type: 'absorb', resource: 'Water', amount: 8 }));
  await wait(500);
  let q = await Q();
  if (q.popup !== 'progress:m_water' || Math.round(q.mainProgress) !== 8) problems.push(`quest progress not shown: ${JSON.stringify(q)}`);
  await shot('11-quest-progress');
  const evoQ = await page.evaluate(() => window.__tree.evolution.points);
  await page.evaluate(() => window.__tree.debugQuestEvent({ type: 'absorb', resource: 'Water', amount: 15 }));
  await wait(500);
  q = await Q();
  const evoQ2 = await page.evaluate(() => window.__tree.evolution.points);
  if (q.popup !== 'complete:m_water' || q.main !== 'm_hunt' || Math.abs(evoQ2 - evoQ - 0.2) > 1e-6) problems.push(`main quest not completed / paid: ${JSON.stringify(q)} evolution ${evoQ} -> ${evoQ2}`);
  else console.log(`main quest 1 complete: Evolution ${evoQ.toFixed(2)} -> ${evoQ2.toFixed(2)}, next ${q.main}`);
  await shot('11b-quest-complete');
  await tapSel('#quest-popup'); // the popup opens the Quests tab
  await wait(600);
  const onQuests = await page.evaluate(() => document.getElementById('status').classList.contains('open') && document.querySelector('#status [data-tab="quests"]').classList.contains('on'));
  if (!onQuests) problems.push('tapping the quest popup did not open the Quests tab');
  await shot('11c-quests-tab');
  const daily = q.dailies[0];
  await tapSel(`#status .quest-card[data-quest="${daily.id}"] .st-buy`);
  await wait(400);
  q = await Q();
  if (!q.dailies[0].accepted) problems.push(`daily not accepted: ${JSON.stringify(q.dailies)}`);
  await shot('11d-daily-accepted');
  // Finish the accepted daily with matching events; it pays without a claim step.
  const dailyDone = await page.evaluate((id) => {
    const g = window.__tree;
    const def = g.quests.t.Daily.find((d) => d.Id === id);
    const o = def.Objective;
    const before = g.evolution.points;
    for (let i = 0; i < o.Count; i++) {
      const e =
        o.Type === 'kill' ? { type: 'kill', target: o.Target } : o.Type === 'absorb' ? { type: 'absorb', resource: o.Target, amount: 1 } : o.Type === 'grow' ? { type: 'grow', kind: o.Target, metres: 1 } : { type: o.Type };
      g.debugQuestEvent(e);
    }
    return { gained: g.evolution.points - before, reward: def.Reward.Evolution, done: g.quests.dailyViews().find((d) => d.def.Id === id).done };
  }, daily.id);
  // A dawn / absorb daily can also move the main quest; the daily's own reward must be in the gain.
  if (!dailyDone.done || dailyDone.gained + 1e-6 < dailyDone.reward) problems.push(`daily not completed / paid: ${JSON.stringify(dailyDone)}`);
  else console.log(`daily ${daily.id} done: Evolution +${dailyDone.gained.toFixed(2)}`);
  await wait(300);
  await shot('11e-daily-done');
  await tapSel('button[aria-label="Close status"]');
  await wait(500);

  // Close the popup, switch to canopy view.
  await page.evaluate(() => window.__tree.interaction.deselect());
  const view = await page.locator('button[aria-label="Toggle canopy view"]').boundingBox();
  await page.touchscreen.tap(view.x + view.width / 2, view.y + view.height / 2);
  await wait(2500);
  await shot('4-canopy-view');

  const gear = await page.locator('button[aria-label="Settings"]').boundingBox();
  await page.touchscreen.tap(gear.x + gear.width / 2, gear.y + gear.height / 2);
  await wait(600);
  await shot('5-settings');

  // Save round trip: the saved file exists and parses.
  await page.evaluate(() => window.__tree.saveNow());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null'));
  if (!saved || !saved.objects) problems.push('no save written');
  else if (!(saved.evolution > 0) || !(saved.daySeconds > 1200)) problems.push(`evolution/day not saved: ${saved.evolution} ${saved.daySeconds}`);
  else if (saved.rank?.tier !== 1 || saved.rank?.skills?.[0] !== 'razor_leaves') problems.push(`rank not saved: ${JSON.stringify(saved.rank)}`);
  else if (saved.upgrades?.deep_roots !== 1) problems.push(`upgrade not saved: ${JSON.stringify(saved.upgrades)}`);
  else console.log(`save: ${Object.keys(saved.objects).length} objects, resources ${JSON.stringify(saved.resources)}`);

  // Reload: progress comes back from the phone's storage.
  const reloaded = await context.newPage();
  await reloaded.goto(url);
  await reloaded.getByText('Tap to start').waitFor({ timeout: 60000 });
  const restored = await reloaded.evaluate(() => window.__tree.resources.get('Nutrients'));
  const restoredEvo = await reloaded.evaluate(() => window.__tree.evolution.points);
  const growthAfter = await reloaded.evaluate(() => window.__tree.debugGrowth().limbs.map((l) => `${l.id}:${l.length.toFixed(2)}`).join(','));
  if (!saved.growth || growthAfter !== growthBefore) problems.push(`roots / branches not restored:\n  ${growthBefore}\n  ${growthAfter}`);
  else console.log(`reload restored ${saved.growth.limbs.length} roots / branches`);
  if (Math.abs(restoredEvo - saved.evolution) > 1e-6) problems.push(`evolution not restored: ${restoredEvo} vs ${saved.evolution}`);
  if (Math.abs(restored - saved.resources.Nutrients) > 0.5) problems.push(`save not restored: Nutrients ${restored} vs ${saved.resources.Nutrients}`);
  else console.log(`reload restored Nutrients = ${restored.toFixed(1)}`);
  const rankAfter = await reloaded.evaluate(() => window.__tree.debugRank());
  if (rankAfter.tier !== 1 || rankAfter.skills.join() !== 'razor_leaves') problems.push(`rank not restored: ${JSON.stringify(rankAfter)}`);
  else console.log(`reload restored Tier ${rankAfter.tier} + ${rankAfter.skills.join()}`);
  await reloaded.close();

  // ---------------- Step 4: rebirth by choice (Tier 1) and forced by death
  const rb = await context.newPage();
  rb.on('console', (m) => {
    if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`rebirth page console ${m.type()}: ${m.text()}`);
  });
  const rbTap = async (sel) => {
    const b = await rb.locator(sel).first().boundingBox();
    if (!b) throw new Error(`not visible: ${sel}`);
    await rb.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  const rbShot = async (name) => {
    await rb.screenshot({ path: join(out, `${name}.png`) });
    console.log(`saved ${name}.png`);
  };
  const rbStart = async () => {
    await rb.getByText('Tap to start').waitFor({ timeout: 60000 });
    await rb.touchscreen.tap(400, 300);
    await rb.waitForTimeout(1500);
  };
  await rb.goto(url);
  await rbStart();
  await rb.evaluate(() => window.__tree.debugQuestPopupClear());
  await rbTap('#clock');
  await rb.waitForTimeout(500);
  await rbTap('#rebirth-open');
  await rb.waitForTimeout(500);
  await rbShot('12-rebirth-choose');
  await rbTap('#rebirth [data-option="0"] .st-buy'); // Legacy
  await rb.waitForTimeout(400);
  await rbShot('12b-rebirth-confirm');
  await Promise.all([rb.waitForEvent('load'), rbTap('#rebirth-confirm')]);
  await rbStart();
  let rbs = await rb.evaluate(() => ({ r: window.__tree.debugRebirth(), k: window.__tree.debugRank(), regen: window.__tree.upgrades.bonus('EnergyRegen'), toast: document.getElementById('toast').textContent }));
  if (rbs.r.count !== 1 || rbs.r.legacy !== 1 || rbs.k.tier !== 0 || rbs.k.skills.length || rbs.k.evolution > 1e-6 || rbs.k.life.age > 1 || Math.abs(rbs.regen - 0.1) > 1e-6)
    problems.push(`voluntary rebirth wrong: ${JSON.stringify(rbs)}`);
  else console.log(`reborn with Legacy 1: age ${rbs.k.life.age.toFixed(1)}, regen bonus ${rbs.regen.toFixed(2)}, toast "${rbs.toast}"`);
  await rbShot('12c-reborn');
  // Let the life run out: 20 yrs + 3 grace years -> death opens the rebirth dialog with no Cancel.
  await rb.evaluate(() => window.__tree.debugAdvanceDay(24 * 1200));
  await rb.waitForTimeout(800);
  rbs = await rb.evaluate(() => ({ r: window.__tree.debugRebirth(), cancel: getComputedStyle(document.querySelector('button[aria-label="Cancel rebirth"]')).visibility }));
  if (!rbs.r.dead || !rbs.r.dialog || rbs.cancel !== 'hidden') problems.push(`death did not force rebirth: ${JSON.stringify(rbs)}`);
  await rbShot('12d-death');
  const evDead = await rb.evaluate(() => window.__tree.evolution.points);
  await rbTap('#rebirth [data-option="1"] .st-buy'); // Seed Memory
  await rb.waitForTimeout(300);
  await Promise.all([rb.waitForEvent('load'), rbTap('#rebirth-confirm')]);
  await rbStart();
  rbs = await rb.evaluate(() => ({ r: window.__tree.debugRebirth(), evo: window.__tree.evolution.points }));
  if (rbs.r.count !== 2 || rbs.r.legacy !== 1 || Math.abs(rbs.evo - evDead * 0.25) > 1e-6) problems.push(`forced rebirth wrong: ${JSON.stringify(rbs)} from ${evDead}`);
  else console.log(`forced rebirth kept ${rbs.evo.toFixed(2)} of ${evDead.toFixed(2)} Evolution (life 3)`);
  await rb.close();

  // Portrait: the rotate-your-phone overlay (fresh page; the first one went fullscreen).
  const portrait = await context.newPage();
  await portrait.setViewportSize({ width: 411, height: 869 });
  await portrait.goto(url);
  await portrait.waitForTimeout(1500);
  await portrait.screenshot({ path: join(out, '6-portrait-overlay.png') });
  console.log('saved 6-portrait-overlay.png');
} catch (e) {
  problems.push(`script: ${e.message}`);
  await shot('error').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('\nno console errors or warnings');
