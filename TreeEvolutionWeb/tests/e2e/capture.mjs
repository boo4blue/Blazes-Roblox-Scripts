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
  // The Upgrades tab is a drawn tree: open the Roots part first (user 2026-12-06).
  const rootsBtn = await page.locator('#status .tp-part-btn[data-part="roots"]').boundingBox();
  await page.touchscreen.tap(rootsBtn.x + rootsBtn.width / 2, rootsBtn.y + rootsBtn.height / 2);
  await wait(400);
  const evoBefore = await page.evaluate(() => window.__tree.evolution.points);
  const buy =await page.locator('[data-upgrade="deep_roots"]').boundingBox();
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
  // Look drag on the scene (right side): in control mode it turns the view the limb grows toward.
  const dragLook = (dx, dy) =>
    page.evaluate(
      async ([dx, dy]) => {
        const c = document.getElementById('scene');
        const fire = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        fire('pointerdown', 700, 160);
        for (let i = 1; i <= 10; i++) {
          fire('pointermove', 700 + (dx * i) / 10, 160 + (dy * i) / 10);
          await new Promise((r) => setTimeout(r, 16));
        }
        fire('pointerup', 700 + dx, 160 + dy);
      },
      [dx, dy],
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
  await tapSel('#status button[aria-label="Close status"]');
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

  // 3. Joystick up grows (costs energy), left turns the view (the tip follows), looking down and
  //    growing digs deeper. There are no ▲ / ▼ buttons any more.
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
  if (await page.locator('#ctl-up, #ctl-down').count()) problems.push('the ▲ / ▼ buttons are still there');
  const y0 = limb(await G(), root0.id).tip[1];
  const aim0 = await page.evaluate(() => window.__tree.limbs.controlCamera.aim);
  await dragLook(0, 140); // finger down = look down while steering a limb (DragLook, user 2026-12-12)
  await wait(300);
  const aim1 = await page.evaluate(() => window.__tree.limbs.controlCamera.aim);
  if (!(aim1.pitch < aim0.pitch - 10)) problems.push(`look drag did not tilt the view down: ${aim0.pitch.toFixed(1)} -> ${aim1.pitch.toFixed(1)}`);
  await shot('7c0-looking-down');
  await hold('#joystick', 0, -1, 1800);
  gs = await G();
  const tipB = limb(gs, root0.id).tip;
  const pitchB = await page.evaluate((id) => window.__tree.limbs.network.byId(id)?.pitch, root0.id);
  if (!(tipB[1] < y0 - 0.05)) problems.push(`growing while looking down did not dig deeper: ${y0.toFixed(2)} -> ${tipB[1].toFixed(2)}`);
  console.log(`look down: view pitch ${aim0.pitch.toFixed(0)} -> ${aim1.pitch.toFixed(0)}, root pitch now ${pitchB?.toFixed(0)}`);
  console.log(`steered tip (${tipA.map((v) => v.toFixed(2))}) -> (${tipB.map((v) => v.toFixed(2))})`);
  await shot('7c-root-steered');

  // 3b. Tap-to-act: face a water pocket the root can reach, tap it, pick Absorb on the card: the root
  //     grows there by itself (energy as normal) and absorbs. Joystick input cancels; a pocket beyond
  //     the root's max length is refused on the card.
  const facePocket = (minNeed) =>
    page.evaluate(
      ([id, minNeed]) => {
        const g = window.__tree;
        const L = g.limbs;
        const l = L.network.byId(id);
        g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
        const left = L.network.maxLength(l, L.ctx.rootReachBonus) - l.length;
        const tip = l.tip();
        const list = L.field.objects
          .filter((o) => o.kind === 'water' && !o.gone && o.amount > 1)
          .map((o) => ({ o, d: L.field.surfaceDistance(o, tip) }))
          .filter((e) => (minNeed < 0 ? e.d > left + 1 : e.d > minNeed && e.d < left - 0.3))
          .sort((a, b) => a.d - b.d);
        const e = list[0];
        if (!e) return null;
        const dir = e.o.pos.clone().sub(tip);
        L.controlCamera.setView((Math.atan2(dir.z, dir.x) * 180) / Math.PI, (Math.asin(dir.y / dir.length()) * 180) / Math.PI);
        return { id: e.o.id, d: e.d, left };
      },
      [root0.id, minNeed],
    );
  const pocketOnScreen = (oid) =>
    page.evaluate((oid) => {
      const g = window.__tree;
      const o = g.limbs.field.byId(oid);
      g.camera.updateMatrixWorld();
      const p = o.pos.clone().project(g.camera);
      const r = document.getElementById('scene').getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, z: p.z };
    }, oid);
  const tapAuto = () => page.evaluate(() => ({ active: window.__tree.limbs.tapAct.autoGrow.active, card: document.getElementById('tapcard').classList.contains('open') }));
  const pk = await facePocket(0.6);
  if (!pk) problems.push('tap-to-act: no water pocket within the root length');
  else {
    await wait(1500);
    const sp = await pocketOnScreen(pk.id);
    await page.touchscreen.tap(sp.x, sp.y);
    await wait(500);
    let st = await tapAuto();
    const cardTitle = await page.evaluate(() => document.querySelector('#tapcard .tc-title')?.textContent);
    if (!st.card || !/water/i.test(cardTitle ?? '')) problems.push(`tap-to-act: tapping the pocket did not open its card (${JSON.stringify(st)}, "${cardTitle}", at ${sp.x.toFixed(0)},${sp.y.toFixed(0)} z ${sp.z.toFixed(2)})`);
    else console.log(`tap-to-act card: ${await page.evaluate(() => document.getElementById('tapcard').innerText.replace(/\n+/g, ' | '))}`);
    await shot('7c1-tap-card');
    const waterT0 = await page.evaluate(() => window.__tree.resources.get('Water'));
    const eT0 = (await G()).energy;
    await tapSel('#tapcard [data-tap="absorb"]');
    await wait(700);
    st = await tapAuto();
    if (!st.active) problems.push(`tap-to-act: Absorb did not start auto-grow (${JSON.stringify(st)}, pocket ${pk.d.toFixed(2)} m)`);
    await shot('7c2-auto-growing');
    let waterT1 = waterT0;
    for (let i = 0; i < 40 && waterT1 <= waterT0; i++) {
      await wait(400);
      waterT1 = await page.evaluate(() => window.__tree.resources.get('Water'));
    }
    const eT1 = (await G()).energy;
    if (!(waterT1 > waterT0)) problems.push(`tap-to-act: grew but never absorbed (${JSON.stringify(await tapAuto())}, toast "${await page.evaluate(() => document.getElementById('toast').textContent)}")`);
    else console.log(`tap-to-act: grew ${pk.d.toFixed(2)} m to the pocket, water ${waterT0.toFixed(1)} -> ${waterT1.toFixed(1)}, energy ${eT0.toFixed(1)} -> ${eT1.toFixed(1)}`);
    await shot('7c3-auto-absorbed');
  }
  // Joystick cancels.
  // Far enough that the auto-grow is still running when the joystick moves (a close one is reached and lunged at at once).
  // The first pocket now sits at the tip (the Absorb lunge went all the way to it) and can cover the next one on screen.
  if (pk) await page.evaluate((oid) => { const f = window.__tree.limbs.field; f.remove(f.byId(oid)); }, pk.id);
  const pk2 = (await facePocket(2.5)) ?? (await facePocket(1.2));
  if (pk2) {
    await wait(1200);
    const sp = await pocketOnScreen(pk2.id);
    await page.touchscreen.tap(sp.x, sp.y);
    await wait(500);
    const plan = await page.evaluate(() => [...document.querySelectorAll('#tapcard [data-tap]')].find((b) => b.style.display !== 'none' && !b.classList.contains('unavailable'))?.dataset.tap);
    if (!plan) problems.push('tap-to-act: second pocket card had no usable action');
    else {
      const pressed = await page.evaluate((plan) => {
        const b = document.querySelector(`#tapcard [data-tap="${plan}"]`);
        if (!b) return false;
        for (const type of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
        return true;
      }, plan);
      await wait(400);
      const before = await tapAuto();
      console.log(`cancel check: pocket ${JSON.stringify(pk2)}, plan ${plan} pressed ${pressed}, ${JSON.stringify(before)}, toast "${await page.evaluate(() => document.getElementById('toast').textContent)}"`);
      await hold('#joystick', 0.9, 0, 300);
      await wait(200);
      const after = await tapAuto();
      const toast = await page.evaluate(() => document.getElementById('toast').textContent);
      if (!before.active || after.active || !/Stopped growing/.test(toast)) problems.push(`tap-to-act: joystick did not cancel (${before.active} -> ${after.active}, "${toast}")`);
      else console.log(`tap-to-act cancel: "${toast}"`);
    }
  } else console.log('tap-to-act cancel: no second pocket in range, skipped');
  // Out of reach: the card shows why and refuses.
  const far = await page.evaluate((id) => {
    const L = window.__tree.limbs;
    const l = L.network.byId(id);
    const left = L.network.maxLength(l, L.ctx.rootReachBonus) - l.length;
    const o = L.field.objects.filter((o) => o.kind === 'water' && !o.gone && L.field.surfaceDistance(o, l.tip()) > left + 2)[0];
    if (!o) return null;
    L.tapAct.target = { kind: 'buried', obj: o };
    L.tapAct.limb = l;
    L.tapAct.card.open(o.label, '', [], '');
    L.tapAct.refresh();
    return o.id;
  }, root0.id);
  if (far === null) console.log('tap-to-act too far: no pocket beyond reach, skipped');
  else {
    await wait(300);
    const detail = await page.evaluate(() => document.querySelector('#tapcard [data-tap="absorb"]')?.innerText ?? '');
    const unavailable = await page.evaluate(() => document.querySelector('#tapcard [data-tap="absorb"]')?.classList.contains('unavailable'));
    if (!unavailable || !/Too far/.test(detail)) problems.push(`tap-to-act: far pocket not refused ("${detail}")`);
    else console.log(`tap-to-act too far: "${detail.replace(/\n/g, ' ')}"`);
    await shot('7c4-too-far');
    await tapSel('#tapcard button[aria-label="Close actions"]');
    await wait(300);
  }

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
    // The Grab lunge (and earlier lunges) leave the root longer: pull back until the seed reaches the trunk.
    for (let k = 0; k < 8 && limb(await G(), root0.id).held; k++) await hold('#joystick', 0, 1, 2000);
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
  // The warning shows while growth is starved; once the stick is let go, regen refills energy past
  // the warning line within a fraction of a second, so read it during the hold.
  const holding = hold('#joystick', 0, -1, holdMs);
  await wait(holdMs - 350);
  const warnText = await page.locator('.ctl-warn').innerText();
  await holding;
  const t1 = await page.evaluate(() => window.__tree.clock.worldTime);
  gs = await G();
  const regen = await page.evaluate(() => window.__tree.resources.regenPerSecond('NatureEnergy'));
  const perMetre = parseFloat((await page.locator('.ctl-line').innerText()).match(/([\d.]+) Energy\/m/)[1]);
  const crept = limb(gs, root0.id).length - lenE;
  const allowed = (regen * (t1 - t0)) / perMetre + 0.06;
  if (crept > allowed) problems.push(`root grew ${crept.toFixed(2)} m without energy (regen pays ${allowed.toFixed(2)} m)`);
  else console.log(`no energy: grew ${crept.toFixed(2)} m in ${(t1 - t0).toFixed(1)} s (regen ${regen.toFixed(2)}/s pays ${allowed.toFixed(2)} m)`);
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
  for (let k = 0; k < 6 && pod && limb(await G(), branch.id).held; k++) await hold('#joystick', 0, 1, 2000); // lunge length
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
  await tapSel('#status button[aria-label="Close status"]');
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
  // The open species pick comes first (the evolution screen); the skill choice waits on the Skills tab.
  if (!(await page.locator('#evo-screen.open').count())) problems.push('Tier 1 breakthrough did not open the evolution screen for the species pick');
  await tapSel('button[aria-label="Close evolution"]');
  await wait(500);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="skills"]');
  await wait(500);
  await shot('10b-skill-choice');
  const offered = await page.evaluate(() => [...document.querySelectorAll('#status [data-skill]')].map((e) => e.dataset.skill));
  const hitsAtChoice = await page.evaluate(() => window.__tree.reveal.count('hit'));
  if (!offered.includes('drowse_spores') || (hitsAtChoice < 5 && offered.includes('morning_mist'))) problems.push(`breakthrough offered hidden / missed revealed skills: ${offered} (hits ${hitsAtChoice})`);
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

  // Skills while controlling a branch: the skill bar sits above the joystick; Razor Leaves fires from
  // the tip at the tapped creature, growing the branch into range first.
  const skillCtl = await page.evaluate(() => {
    const g = window.__tree;
    const b = g.limbs.network.limbs.find((l) => l.kind === 'branch' && !l.sealed);
    g.limbs.control(b);
    return b.id;
  });
  await wait(2500);
  const bars = await page.evaluate(() => {
    const r = (id) => document.getElementById(id)?.getBoundingClientRect();
    const sb = document.getElementById('skillbar');
    return { visible: sb.style.display !== 'none', bar: r('skillbar'), btn: document.querySelector('#skillbar .skill-btn')?.getBoundingClientRect(), joy: r('joystick') };
  });
  if (!bars.visible || !bars.btn || !(bars.btn.bottom <= bars.joy.top + 1)) problems.push(`skill bar not shown above the joystick in control mode: ${JSON.stringify(bars)}`);
  const victim = await page.evaluate((bid) => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.isCreatureForm() && it.isAvailable() && !it.guard?.());
    if (i < 0) return null;
    const it = g.forest.interactables[i];
    const prop = g.forest.props[i];
    const tip = g.limbs.network.byId(bid).tip();
    const range = g.skills.def('razor_leaves').RangeMetres;
    // Just outside Razor Leaves' range from the tip, toward the trunk's outside.
    const dx = tip.x - g.forest.sapling.trunk[0];
    const dz = tip.z - g.forest.sapling.trunk[2];
    const n = Math.hypot(dx, dz) || 1;
    prop.root.position.set(tip.x + (dx / n) * (range + 0.4), prop.root.position.y, tip.z + (dz / n) * (range + 0.4));
    prop.root.updateMatrixWorld(true);
    g.skills.readyAt.clear();
    g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
    g.limbs.tapAct.target = { kind: 'surface', it, pos: prop.root.position, creature: true };
    return { i, name: it.definition?.DisplayName, health: it.health };
  }, skillCtl);
  await shot('10d2-skills-in-control');
  if (!victim) problems.push('no creature for Razor Leaves from the tip');
  else {
    // The hare is alive and may walk into range on its own before the tap; then no growth is needed.
    const before = await page.evaluate(({ bid, i }) => {
      const g = window.__tree;
      const tip = g.limbs.network.byId(bid).tip();
      const p = g.forest.props[i].root.position;
      return { d: Math.hypot(p.x - tip.x, p.z - tip.z), range: g.skills.def('razor_leaves').RangeMetres };
    }, { bid: skillCtl, i: victim.i });
    await tapSel('#skillbar [data-skill="razor_leaves"]');
    let started = { active: false, toast: '' };
    for (let k = 0; k < 8 && !started.active; k++) {
      await wait(50);
      started = await page.evaluate(() => ({ active: window.__tree.limbs.tapAct.autoGrow.active, toast: document.getElementById('toast').textContent }));
    }
    if (!started.active && before.d <= before.range) {
      console.log(`Razor Leaves from the tip: the ${victim.name} walked into range (${before.d.toFixed(1)} m) before the tap, no growth needed`);
      started.active = true;
    }
    let hp = victim.health;
    for (let i = 0; i < 30 && hp >= victim.health; i++) {
      await wait(300);
      hp = await page.evaluate((i) => {
        const it = window.__tree.forest.interactables[i];
        return it.isCreatureForm() ? it.health : -1;
      }, victim.i);
    }
    const toast = await page.evaluate(() => document.getElementById('toast').textContent);
    if (!started.active || !(hp < victim.health)) problems.push(`Razor Leaves from the tip: grow ${started.active} ("${started.toast}"), hp ${victim.health} -> ${hp}, "${toast}"`);
    else console.log(`Razor Leaves from the tip: grew into range of the ${victim.name}, hp ${victim.health} -> ${hp}: ${toast}`);
    await shot('10d3-razor-from-tip');
  }
  await page.evaluate(() => window.__tree.limbs.exitControl());
  await wait(2000);
  growthBefore = (await G()).limbs.map((l) => `${l.id}:${l.length.toFixed(2)}`).join(','); // the branch grew above

  // Skill reveal: Morning Mist is hidden until the tree has hit creatures 5 times. The earlier steps
  // already hit plenty, so the count is reset here to watch the reveal happen.
  const hitsSoFar = await page.evaluate(() => window.__tree.reveal.count('hit'));
  await page.evaluate(() => window.__tree.reveal.restore({ counts: { hit: 3 }, seen: ['razor_leaves', 'drowse_spores'] }));
  const mistHidden = await page.evaluate(() => !window.__tree.reveal.isRevealed('morning_mist') && !window.__tree.rank.learnable().includes('morning_mist'));
  if (!mistHidden) problems.push('Morning Mist visible after 3 hits');
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) window.__tree.debugQuestEvent({ type: 'hit' });
  });
  let revealToast = '';
  for (let i = 0; i < 30 && !/New skill revealed: Morning Mist/.test(revealToast); i++) {
    await wait(250);
    revealToast = await page.evaluate(() => document.getElementById('toast').textContent);
  }
  if (mistHidden && !/New skill revealed: Morning Mist/.test(revealToast)) problems.push(`no reveal toast: "${revealToast}"`);
  else console.log(`skill reveal at 5 hits (${hitsSoFar} real hits before the reset): "${revealToast}"`);
  await shot('10e-skill-revealed');
  await page.evaluate(() => {
    const g = window.__tree;
    g.evolution.restore(g.evolution.points + 3);
    g.openStatus('skills');
  });
  await wait(700);
  const ready = await page.evaluate(() => document.querySelector('#status [data-skill="morning_mist"] .st-buy')?.textContent ?? '');
  if (!/Learn 2/.test(ready)) problems.push(`Morning Mist not in Ready to learn: "${ready}"`);
  await shot('10f-ready-to-learn');
  await tapSel('#status [data-skill="morning_mist"] .st-buy');
  await wait(400);
  rank = await R();
  if (!rank.skills.includes('morning_mist')) problems.push(`Morning Mist not learned for Evolution: ${JSON.stringify(rank)}`);
  await tapSel('button[aria-label="Close status"]');
  await wait(600);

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
  // Save and read the limbs in one step: a frame in between could grow a root past a rounding step.
  growthBefore = await page.evaluate(() => {
    window.__tree.saveNow();
    return window.__tree.debugGrowth().limbs.map((l) => `${l.id}:${l.length.toFixed(2)}`).join(','); // what was just saved
  });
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
  const revealAfter = await reloaded.evaluate(() => window.__tree.reveal.toSave());
  if (rankAfter.tier !== 1 || rankAfter.skills.join() !== 'razor_leaves,morning_mist' || !revealAfter.seen.includes('morning_mist') || (revealAfter.counts.hit ?? 0) < 5) problems.push(`rank / reveals not restored: ${JSON.stringify(rankAfter)} ${JSON.stringify(revealAfter)}`);
  else console.log(`reload restored Tier ${rankAfter.tier} + ${rankAfter.skills.join()}`);
  await reloaded.close();

  // The main page is done; close it so its 5 s autosave cannot overwrite the saves the pages below write
  // (they share the same localStorage).
  await page.close();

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

  // ---------------- Step 5: Life Essence, creature bonds, spirit fruit (fresh game in its own context)
  const esCtx = await browser.newContext({ viewport: NOTE10_LANDSCAPE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const es = await esCtx.newPage();
  es.on('console', (m) => {
    if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`essence page console ${m.type()}: ${m.text()}`);
  });
  es.on('pageerror', (e) => problems.push(`essence pageerror: ${e.message}`));
  const esTap = async (sel) => {
    const b = await es.locator(sel).first().boundingBox();
    if (!b) throw new Error(`not visible: ${sel}`);
    await es.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  const esShot = async (name) => {
    await es.screenshot({ path: join(out, `${name}.png`) });
    console.log(`saved ${name}.png`);
  };
  const ES = () => es.evaluate(() => window.__tree.debugEssence());
  const esWait = (ms) => es.waitForTimeout(ms);
  await es.goto(url);
  await es.getByText('Tap to start').waitFor({ timeout: 60000 });
  await es.touchscreen.tap(400, 300);
  await esWait(1500);
  await es.evaluate(() => {
    const g = window.__tree;
    g.quests.restore({ mainIndex: 999, mainProgress: 0, dailies: [] });
    g.debugQuestPopupClear();
  });
  await esWait(300);
  const row = await es.locator('#essence-open').textContent();
  if (!/Life Essence\s*1\.0 \/ 10/.test(row)) problems.push(`essence row wrong: "${row}"`);
  await esShot('13-essence-row');

  // Brew: costs Nature Energy + Mana + Water, +1 essence.
  await es.evaluate(() => {
    const r = window.__tree.resources;
    for (const id of ['NatureEnergy', 'Mana', 'Water']) r.ledger.setValue(id, r.capacity(id));
  });
  await esTap('#essence-open');
  await esWait(500);
  await esShot('13b-essence-card');
  await esTap('#essence-brew');
  await esWait(300);
  let e = await ES();
  if (Math.abs(e.amount - 2) > 0.05) problems.push(`brew did not add essence: ${JSON.stringify(e)}`);
  // Heal: a hurt limb is repaired and the life gains a year.
  const hurt = await es.evaluate(() => {
    const l = window.__tree.limbs.network.limbs[0];
    l.health = l.maxHealth * 0.3;
    return l.id;
  });
  await esWait(200);
  await esShot('13c-essence-brewed');
  await esTap('#essence-heal');
  await esWait(300);
  e = await ES();
  const healed = await es.evaluate((id) => {
    const l = window.__tree.limbs.network.limbs.find((x) => x.id === id);
    return l.health / l.maxHealth;
  }, hurt);
  if (e.healedYears !== 1 || healed < 0.999 || Math.abs(e.amount - 1) > 0.05) problems.push(`heal wrong: ${JSON.stringify(e)} limb ${healed}`);
  else console.log(`brew + heal: essence ${e.amount.toFixed(1)}, life +${e.bonusYears} yr`);
  await esShot('13d-essence-healed');
  await esTap('button[aria-label="Close essence"]');
  await esWait(400);

  // Feed a hare 3x: friendly (Attack hidden, tag), then evolve.
  const hareI = await es.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
    if (i < 0) return -1;
    const prop = g.forest.props[i];
    const trunk = g.forest.sapling.trunk;
    prop.root.position.set(trunk[0] + 2.5, prop.root.position.y, trunk[2] + 1.5);
    prop.root.updateMatrixWorld(true);
    g.essence.amount = 10;
    g.interaction.select(g.forest.interactables[i]);
    return i;
  });
  if (hareI < 0) problems.push('no live hare to feed');
  else {
    await esWait(800);
    if ((await es.locator('#panel .a-label', { hasText: 'Feed Essence' }).count()) === 0) problems.push('no Feed Essence on the hare card');
    await esShot('13e-hare-feed');
    const lv0 = await es.evaluate((i) => window.__tree.forest.interactables[i].getLevel(), hareI);
    for (let k = 0; k < 3; k++) {
      await es.getByText('Feed Essence', { exact: true }).first().tap();
      await esWait(350);
    }
    e = await ES();
    const panelText = await es.evaluate(() => document.querySelector('#panel')?.textContent ?? '');
    const labels = await es.evaluate(() => [...document.querySelectorAll('#panel .a-label')].filter((x) => x.parentElement.parentElement.style.display !== 'none').map((x) => x.textContent));
    if (e.friendly !== 1 || labels.includes('Attack') || !panelText.includes('Friendly')) problems.push(`befriend wrong: ${JSON.stringify(e)} actions ${JSON.stringify(labels)}`);
    await esShot('13f-hare-friendly');
    await es.getByText('Feed Essence', { exact: true }).first().tap();
    await esWait(350);
    const lv1 = await es.evaluate((i) => window.__tree.forest.interactables[i].getLevel(), hareI);
    if (lv1 !== lv0 + 1) problems.push(`friendly hare did not evolve: Lv ${lv0} -> ${lv1}`);
    else console.log(`hare befriended and evolved: Lv ${lv0} -> ${lv1}`);
    await esShot('13g-hare-evolved');
    // Mortal friends: wild creatures attack lower-level friends, and the friend is needed again at the ponds
    // (step 5c) and for orders (6a). Lower the wild ones now, not only there, so it is not killed in between.
    await es.evaluate(() => {
      const g = window.__tree;
      for (const it of g.forest.interactables) if (it.isCreatureForm() && !g.bonds.isFriendly(it)) it.setLevel(1);
    });
    await es.evaluate(() => window.__tree.interaction.deselect());
    await esWait(400);
  }

  // Spirit fruit: Spirit is locked at Tier 0; a Fruit branch takes Pour Essence and grows a gold fruit.
  const br = await es.evaluate(() => window.__tree.debugGrowth().limbs.find((l) => l.kind === 'branch').id);
  await esTap('#net-open');
  await esWait(800);
  await esTap(`#network .net-row[data-limb="${br}"]`);
  await esWait(900);
  await esTap('#limbcard [data-action="type"]');
  await esWait(300);
  if ((await es.locator('#limbcard [data-action="type:spirit"].unavailable').count()) === 0) problems.push('Spirit type not locked at Tier 0');
  await esShot('14-spirit-locked');
  await esTap('#limbcard [data-action="type:fruit"]');
  await esWait(400);
  await es.evaluate(() => (window.__tree.essence.amount = 10));
  // Pour / Eat are branch actions in the control HUD (like Pick Fruit).
  await esTap('#limbcard [data-action="control"]');
  await esWait(2600);
  await esTap('#control .ctl-action[data-action="pour_essence"]');
  await esWait(400);
  const spirit = await es.evaluate((id) => window.__tree.limbs.network.limbs.find((l) => l.id === id).spirit, br);
  if (!spirit) problems.push('Pour Essence did not make a spirit fruit');
  // Every creature is made friendly for a moment so none steals this one (tested separately below).
  const bondsBefore = await es.evaluate((id) => {
    const g = window.__tree;
    const keep = g.bonds.toSave();
    g.bonds.restore(Object.fromEntries(g.forest.interactables.map((it) => [it.index, { trust: 3, friendly: true }])));
    g.limbs.network.limbs.find((l) => l.id === id).fruit = 1;
    return keep;
  }, br);
  await esWait(800);
  await esShot('14b-spirit-ripe');
  await esTap('#control .ctl-action[data-action="eat_spirit"]');
  await esWait(400);
  e = await ES();
  const giftSum = Object.values(e.gifts).reduce((a, b) => a + b, 0);
  if (e.spiritYears !== 1 || !(giftSum > 0)) problems.push(`eating the spirit fruit gave nothing: ${JSON.stringify(e)}`);
  else console.log(`spirit fruit eaten: ${JSON.stringify(e.gifts)}, +${e.spiritYears} yr`);
  await esShot('14c-spirit-eaten');
  await es.evaluate((keep) => window.__tree.bonds.restore(keep), bondsBefore);
  await esTap('#ctl-exit');
  await esWait(2400);

  // A wild hare that reaches a ripe spirit fruit eats it and jumps two levels (hares reach fruit hanging low).
  const theft = await es.evaluate((id) => {
    const g = window.__tree;
    const l = g.limbs.network.limbs.find((x) => x.id === id);
    l.spirit = true;
    l.fruit = 1;
    const t0 = l.tip();
    t0.y = g.forest.ground(t0.x, t0.z) + 0.3;
    l.changed();
    const i = g.forest.interactables.findIndex((it, k) => it.id === 'animal_hare' && it.isAvailable() && !g.bonds.isFriendly(it));
    if (i < 0) return null;
    const it = g.forest.interactables[i];
    const prop = g.forest.props[i];
    const tip = l.tip();
    prop.root.position.set(tip.x + 0.2, prop.root.position.y, tip.z);
    prop.root.updateMatrixWorld(true);
    return { i, lv: it.getLevel() };
  }, br);
  if (!theft) problems.push('no wild hare for the spirit fruit theft');
  else {
    const stolen = ([i, id]) => ({ lv: window.__tree.forest.interactables[i].getLevel(), fruit: window.__tree.limbs.network.limbs.find((l) => l.id === id).fruit, toast: document.getElementById('toast').textContent });
    let after = await es.evaluate(stolen, [theft.i, br]);
    for (let k = 0; k < 20 && after.fruit > 0.01; k++) {
      await esWait(400);
      after = await es.evaluate(stolen, [theft.i, br]);
    }
    // A glowmoth (reaches any height) may get there before the hare: any wild eater counts.
    if (after.fruit > 0.01 || !/ate the spirit fruit/.test(after.toast)) problems.push(`spirit fruit theft wrong: ${JSON.stringify(theft)} -> ${JSON.stringify(after)}`);
    else console.log(`a wild creature ate the spirit fruit: ${after.toast}`);
    await esShot('14d-spirit-stolen');
  }
  // Spirit type unlocks at Tier 1.
  await es.evaluate(() => window.__tree.rank.restore({ tier: 1, skills: [], choosing: false }));
  await esTap('#net-open');
  await esWait(800);
  await esTap(`#network .net-row[data-limb="${br}"]`);
  await esWait(900);
  await esTap('#limbcard [data-action="type"]');
  await esWait(300);
  if ((await es.locator('#limbcard [data-action="type:spirit"].unavailable').count()) > 0) problems.push('Spirit type still locked at Tier 1');
  await esShot('14e-spirit-unlocked');
  await esTap('#status button[aria-label="Close status"]');
  await esWait(400);

  // ---------------- Fruit: the fruit card (Eat / Take / Drop), the stock, ground fruit, Spirit Bloom, Give Fruit
  {
    const onScreen = (pt) =>
      es.evaluate((pt) => {
        const g = window.__tree;
        g.camera.updateMatrixWorld();
        const p = new g.camera.position.constructor(pt.x, pt.y, pt.z).project(g.camera);
        const r = document.getElementById('scene').getBoundingClientRect();
        return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, z: p.z };
      }, pt);
    let lastTap = null;
    const tapWorld = async (pt) => {
      await es.evaluate(() => {
        window.__tree.interaction.deselect();
        window.__tree.limbs.deselect();
      });
      await esWait(300);
      const sp = await onScreen(pt);
      lastTap = sp;
      if (sp.z >= 1 || sp.x < 0 || sp.y < 0 || sp.x > NOTE10_LANDSCAPE.width || sp.y > NOTE10_LANDSCAPE.height) return false;
      await es.touchscreen.tap(sp.x, sp.y);
      await esWait(400);
      return true;
    };
    const fruitCardOpen = () => es.evaluate(() => document.getElementById('fruitcard').classList.contains('open'));
    const tapInfo = () => es.evaluate(() => ({ object: window.__tree.interaction.selection?.id ?? null, limb: window.__tree.limbs.selected?.name ?? null, modal: window.__tree.limbs.modalOpen, ground: window.__tree.fruit.store.ground.length }));
    // Hide wild creatures' interest for a moment: everything friendly, so fruit stays where it is, and no
    // lure, so moths do not hover in front of the fruit and take the tap.
    const keepBonds = await es.evaluate(() => {
      const g = window.__tree;
      window.__keepLure = g.forest.creatureWorld.lure;
      g.forest.creatureWorld.lure = () => null;
      const keep = g.bonds.toSave();
      g.bonds.restore(Object.fromEntries(g.forest.interactables.map((it) => [it.index, { trust: 3, friendly: true }])));
      g.interaction.deselect();
      return keep;
    });
    // A ripe fruit in front of the camera: make the branch a Fruit branch and put its tip in view.
    const fruitBranch = await es.evaluate(() => window.__tree.limbs.network.limbs.find((x) => x.kind === 'branch' && !x.sealed && !x.withered).id);
    await es.evaluate(() => {
      window.__tree.interaction.deselect();
      window.__tree.limbs.deselect();
    });
    await esWait(2000); // the camera settles; moths drift back home
    const front = await es.evaluate((id) => {
      const g = window.__tree;
      const l = g.limbs.network.limbs.find((x) => x.id === id);
      l.type = 'fruit';
      l.spirit = false;
      l.fruit = 1;
      // Along the view's centre line, out to where it is 0.9 m above the ground (at most 4 m away).
      const dir = new g.camera.position.constructor();
      g.camera.getWorldDirection(dir);
      const c = g.camera.position;
      let d = 1;
      while (d < 4 && c.y + dir.y * d > g.forest.ground(c.x + dir.x * d, c.z + dir.z * d) + 0.9) d += 0.05;
      const t = l.tip();
      t.set(c.x + dir.x * d, c.y + dir.y * d + 0.07 * 1.6, c.z + dir.z * d);
      l.changed();
      return { x: t.x, y: t.y - 0.07 * 1.6, z: t.z };
    }, fruitBranch);
    await esWait(300);
    const branchInfo = () =>
      es.evaluate((id) => {
        const g = window.__tree;
        const l = g.limbs.network.limbs.find((x) => x.id === id);
        return { name: l.name, type: l.type, fruit: l.fruit, sealed: l.sealed, withered: l.withered, tip: l.tip().toArray().map((v) => +v.toFixed(2)), alive: g.fruit.actions.alive({ kind: 'branch', limb: l }) };
      }, fruitBranch);
    if (!(await tapWorld(front)) || !(await fruitCardOpen())) problems.push(`tapping a ripe fruit did not open the fruit card: ${JSON.stringify(await tapInfo())} ${JSON.stringify(await branchInfo())} front ${JSON.stringify(front)} screen ${JSON.stringify(lastTap)}`);
    else {
      const labels = await es.evaluate(() => [...document.querySelectorAll('#fruitcard .a-label')].filter((x) => x.parentElement.parentElement.style.display !== 'none').map((x) => x.textContent));
      if (labels.join() !== 'Eat,Take,Drop') problems.push(`fruit card actions wrong: ${labels}`);
      await esShot('17-fruit-card');
      await esTap('#fruitcard [data-tap="take"]');
      await esWait(300);
    }
    let stock = await es.evaluate(() => window.__tree.fruit.store.stock);
    if (stock.normal !== 1) problems.push(`Take did not store the fruit: ${JSON.stringify(stock)}`);
    await esTap('#essence-open');
    await esWait(500);
    const stockText = await es.locator('#fruit-stock').textContent();
    if (!/1 fruit · 0 spirit/.test(stockText)) problems.push(`essence card stock wrong: "${stockText}"`);
    await esShot('17a-fruit-stock');
    await esTap('button[aria-label="Close essence"]');
    await esWait(400);
    // Drop: ripe again, tap, Drop -> it falls to the ground.
    await es.evaluate((id) => (window.__tree.limbs.network.limbs.find((x) => x.id === id).fruit = 1), fruitBranch);
    await esWait(300);
    if (await tapWorld(front)) await esTap('#fruitcard [data-tap="drop"]');
    await esWait(1500);
    const ground = await es.evaluate(() => window.__tree.fruit.store.ground.map((g) => ({ landed: g.landed, spirit: g.spirit })));
    if (ground.length !== 1 || !ground[0].landed) problems.push(`Drop did not land a fruit: ${JSON.stringify(ground)}`);
    await esShot('17b-fruit-dropped');
    // A spirit fruit on the ground next to the trunk: tap it, Plant, grow the bloom.
    const sp = await es.evaluate(() => {
      const g = window.__tree;
      // Where the view's centre line meets the ground (at most 8 m away).
      const dir = new g.camera.position.constructor();
      g.camera.getWorldDirection(dir);
      const c = g.camera.position;
      let d = 1;
      while (d < 8 && c.y + dir.y * d > g.forest.ground(c.x + dir.x * d, c.z + dir.z * d) + 0.11) d += 0.05;
      // 0.8 m to the right of the centre, away from the fruit dropped above.
      const h = Math.hypot(dir.x, dir.z) || 1;
      const x = c.x + dir.x * d - (dir.z / h) * 0.8;
      const z = c.z + dir.z * d + (dir.x / h) * 0.8;
      const f = g.fruit.store.drop(x, g.forest.ground(x, z) + 0.12, z, true);
      g.fruit.store.tick(1);
      return { x: f.x, y: f.y, z: f.z };
    });
    if (!(await tapWorld(sp)) || !(await fruitCardOpen())) problems.push(`tapping a spirit fruit on the ground did not open its card: ${JSON.stringify(await tapInfo())}`);
    else {
      await esShot('17c-spirit-on-ground');
      await esTap('#fruitcard [data-tap="plant"]');
      await esWait(300);
    }
    const blooms = await es.evaluate(() => {
      const st = window.__tree.fruit.store;
      for (const b of st.blooms) {
        b.growth = st.growSeconds();
        b.essence = 4;
      }
      return st.blooms.length;
    });
    if (blooms !== 1) problems.push(`Plant made ${blooms} blooms`);
    await esWait(500);
    await tapWorld({ ...sp, y: sp.y + 0.45 });
    await esShot('17d-spirit-bloom');
    await es.evaluate(() => window.__tree.fruit.close());
    // Give Fruit from a creature's card: a wild hare in reach gets +1 trust.
    await es.evaluate((keep) => {
      window.__tree.bonds.restore(keep);
      window.__tree.forest.creatureWorld.lure = window.__keepLure;
    }, keepBonds);
    const giveI = await es.evaluate(() => {
      const g = window.__tree;
      g.fruit.store.add(false, 1);
      const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable() && !g.bonds.isFriendly(it));
      if (i < 0) return -1;
      const prop = g.forest.props[i];
      const trunk = g.forest.sapling.trunk;
      prop.root.position.set(trunk[0] + 2, prop.root.position.y, trunk[2] - 1.5);
      prop.root.updateMatrixWorld(true);
      g.interaction.select(g.forest.interactables[i]);
      return i;
    });
    if (giveI < 0) problems.push('no wild hare to give fruit to');
    else {
      await esWait(800);
      const t0 = await es.evaluate((i) => window.__tree.bonds.get(window.__tree.forest.interactables[i]).trust, giveI);
      const s0 = (await es.evaluate(() => window.__tree.fruit.store.stock)).normal;
      if ((await es.locator('#panel .a-label', { hasText: 'Give Fruit' }).count()) === 0) problems.push('no Give Fruit on the hare card');
      else {
        await esShot('17e-give-fruit');
        await es.getByText('Give Fruit', { exact: true }).first().tap();
        await esWait(400);
        const t1 = await es.evaluate((i) => window.__tree.bonds.get(window.__tree.forest.interactables[i]).trust, giveI);
        stock = await es.evaluate(() => window.__tree.fruit.store.stock);
        if (t1 !== t0 + 1 || stock.normal !== s0 - 1) problems.push(`Give Fruit wrong: trust ${t0} -> ${t1}, stock ${JSON.stringify(stock)}`);
        else console.log(`gave a fruit: trust ${t0} -> ${t1}`);
      }
      await es.evaluate(() => window.__tree.interaction.deselect());
    }
    await es.evaluate(() => window.__tree.saveNow());
    const fSave = await es.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null')?.fruit);
    if (!fSave || fSave.blooms.length !== 1 || !fSave.stock) problems.push(`fruit not saved: ${JSON.stringify(fSave)}`);
    await esWait(300);
  }

  // ---------------- Step 5b: essence pond (drip from a branch above it; creatures drink, heal, level)
  const PD = () => es.evaluate(() => window.__tree.debugPonds());
  // Lay the branch out straight so its tip hangs 0.8 m inside the Still Pond's edge.
  await es.evaluate((id) => {
    const g = window.__tree;
    const l = g.limbs.network.limbs.find((x) => x.id === id);
    const pond = g.ponds.ponds[0];
    const base = l.points[0].clone();
    const dx = pond.x - base.x;
    const dz = pond.z - base.z;
    const d = Math.hypot(dx, dz);
    const reach = d - pond.radius + 0.8;
    const n = Math.max(l.points.length, 12);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      pts.push(base.clone().set(base.x + (dx / d) * reach * k, base.y + 1.2 * Math.sin((k * Math.PI) / 2), base.z + (dz / d) * reach * k));
    }
    l.points.length = 0;
    l.points.push(...pts);
    l.changed();
    g.essence.amount = 10;
  }, br);
  await esTap('#net-open');
  await esWait(800);
  await esTap(`#network .net-row[data-limb="${br}"]`);
  await esWait(900);
  if ((await es.locator('#limbcard [data-action="drip_essence"]').count()) === 0) problems.push('no Drip Essence on a branch over the pond');
  await esShot('15-drip-card');
  for (let k = 0; k < 3; k++) {
    await esTap('#limbcard [data-action="drip_essence"]');
    await esWait(250);
  }
  let pd = await PD();
  if (Math.abs(pd.ponds[0].essence - 3) > 1e-6) problems.push(`drip did not fill the pond: ${JSON.stringify(pd.ponds[0])}`);
  await esTap('#status button[aria-label="Close status"]');
  await esWait(400);
  // The pond card: one essence number, and the glow on the water.
  await es.evaluate(() => {
    const g = window.__tree;
    g.interaction.select(g.forest.interactables.find((it) => it.id === 'water_pond'));
  });
  await esWait(1500);
  const pondNote = await es.evaluate(() => document.querySelector('#panel')?.textContent ?? '');
  if (!/Essence 3\.00/.test(pondNote)) problems.push(`pond card has no essence line: "${pondNote.slice(0, 160)}"`);
  await esShot('15b-pond-glow');
  await es.evaluate(() => window.__tree.interaction.deselect());
  await esWait(300);
  // Command the friendly hare to drink; send a wild one on a visit too.
  const friend = await es.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.isAvailable() && g.bonds.isFriendly(it));
    if (i < 0) return null;
    // Mortal friends: wild creatures attack lower-level friends (tested in mortal.mjs). Keep them at or
    // below the friend's level here so this script's drinking / command checks are not turned into fights.
    // Lv 1 (not just "at most the friend's level"): a hurt friend in any fight goes to rest instead of drinking.
    const friendIt = g.forest.interactables[i];
    for (const it of g.forest.interactables) if (it.isCreatureForm() && !g.bonds.isFriendly(it)) it.setLevel(1);
    friendIt.heal();
    g.combat.forget(friendIt);
    g.interaction.select(g.forest.interactables[i]);
    return { i, lv: g.forest.interactables[i].getLevel() };
  });
  if (!friend) {
    const bonded = await es.evaluate(() => window.__tree.forest.interactables.filter((it) => window.__tree.bonds.isFriendly(it)).map((it) => ({ id: it.id, available: it.isAvailable(), hp: it.health })));
    problems.push(`no friendly creature to command: ${JSON.stringify(bonded)}`);
  }
  else {
    await esWait(700);
    await es.getByText('Drink', { exact: true }).first().tap();
    await esWait(400);
    await esShot('15c-drink-command');
    const wild = await es.evaluate(() => {
      const g = window.__tree;
      g.interaction.deselect();
      const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable() && !g.bonds.isFriendly(it));
      if (i < 0) return -1;
      const pond = g.ponds.ponds[0];
      const prop = g.forest.props[i];
      const ang = Math.atan2(-pond.z, -pond.x) + 0.6;
      prop.root.position.set(pond.x + Math.cos(ang) * (pond.radius + 3), prop.root.position.y, pond.z + Math.sin(ang) * (pond.radius + 3));
      prop.root.updateMatrixWorld(true);
      g.drinking.visitNow(g.forest.interactables[i]);
      return i;
    });
    let drinking = null;
    for (let k = 0; k < 40; k++) {
      await esWait(500);
      drinking = await es.evaluate(([f, w]) => {
        const g = window.__tree;
        const it = g.forest.interactables;
        return { friend: g.drinking.isDrinking(it[f]), wild: w >= 0 && g.drinking.isDrinking(it[w]) };
      }, [friend.i, wild]);
      if (drinking.friend && drinking.wild) break;
    }
    pd = await PD();
    if (!drinking.friend || !drinking.wild || pd.ponds[0].drinkers < 2) {
      const why = await es.evaluate((f) => {
        const g = window.__tree;
        const it = g.forest.interactables[f];
        return { hp: it.getHealth(), max: it.maxHealth(), combat: g.combat.describe(it), abilities: g.abilities.status(it), order: g.orders.get(it) };
      }, friend.i);
      problems.push(`creatures not drinking: ${JSON.stringify(drinking)} ponds ${JSON.stringify(pd.ponds[0])} friend ${JSON.stringify(why)}`);
    }
    else console.log(`2 creatures drinking at the Still Pond; essence ${pd.ponds[0].essence.toFixed(3)}`);
    // Look at them drinking (select the pond: the camera turns to it).
    await es.evaluate(() => {
      const g = window.__tree;
      g.interaction.select(g.forest.interactables.find((it) => it.id === 'water_pond'));
    });
    await esWait(1200);
    await esShot('15d-pond-drinkers');
    await es.evaluate(() => window.__tree.interaction.deselect());
    // Drinking for a few world seconds: XP rises, the pond drains slowly.
    const xp0 = await es.evaluate((f) => window.__tree.drinking.xpOf(window.__tree.forest.interactables[f]), friend.i);
    const e0 = pd.ponds[0].essence;
    await esWait(3000);
    const after = await es.evaluate((f) => {
      const g = window.__tree;
      const it = g.forest.interactables[f];
      return { xp: g.drinking.xpOf(it), lv: it.getLevel(), essence: g.ponds.ponds[0].essence };
    }, friend.i);
    if (!(after.lv > friend.lv || after.xp > xp0) || !(after.essence < e0) || e0 - after.essence > 0.2) problems.push(`drinking did nothing sensible: ${JSON.stringify({ xp0, e0, after })}`);
    else console.log(`friendly drinker: Lv ${friend.lv} -> ${after.lv}, XP ${xp0.toFixed(1)} -> ${after.xp.toFixed(1)}; pond ${e0.toFixed(3)} -> ${after.essence.toFixed(3)}`);
    // Its card: XP line, Stop drinking, Self-drink.
    await es.evaluate((f) => window.__tree.interaction.select(window.__tree.forest.interactables[f]), friend.i);
    await esWait(900);
    await esShot('15e-drinker-card');
    await es.getByText('Stop drinking', { exact: true }).first().tap();
    await esWait(300);
    await es.getByText('Self-drink: Off', { exact: true }).first().tap();
    await esWait(300);
    const ord = await es.evaluate(() => window.__tree.debugPonds().orders);
    if (!Object.values(ord).includes('auto') || Object.values(ord).includes('command')) problems.push(`drink orders wrong: ${JSON.stringify(ord)}`);
    await es.evaluate(() => window.__tree.interaction.deselect());
    await esWait(300);
  }
  await es.evaluate(() => window.__tree.saveNow());
  const pSave = await es.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null'));
  if (!(pSave?.ponds?.[0] > 0) || !pSave?.drinking) problems.push(`ponds not saved: ${JSON.stringify({ ponds: pSave?.ponds, drinking: pSave?.drinking })}`);

  // ---------------- Step 6a: beast powers and orders for friendly creatures
  const BB = () => es.evaluate(() => window.__tree.debugBeast());
  const pet = await es.evaluate(() => {
    const g = window.__tree;
    return g.forest.interactables.findIndex((it) => it.isAvailable() && it.isCreatureForm() && g.bonds.isFriendly(it));
  });
  const selectPet = async () => {
    await es.evaluate((f) => window.__tree.interaction.select(window.__tree.forest.interactables[f]), pet);
    await esWait(900);
  };
  const openCmd = async () => {
    await selectPet();
    await es.locator('#panel').getByText('Command', { exact: true }).first().tap();
    await esWait(500);
  };
  if (pet < 0) problems.push('Step 6a: no friendly creature');
  else {
    let bb = await BB();
    if (!bb.unlocked || bb.learned.length) problems.push(`beast powers should be unlocked, none learned: ${JSON.stringify(bb)}`);
    await selectPet();
    const locked = await es.evaluate(() => document.querySelector('#panel')?.textContent ?? '');
    if (!/Needs the Beast Command power/.test(locked)) problems.push(`Command not shown locked: "${locked.slice(0, 200)}"`);
    await esShot('16-command-locked');
    await es.evaluate(() => window.__tree.interaction.deselect());
    // Learn it in Tree Status › Skills.
    await es.evaluate(() => {
      const g = window.__tree;
      g.evolution.restore(2);
      g.openStatus('skills');
    });
    await esWait(700);
    await esShot('16b-beast-power');
    await esTap('#status [data-power="beast_command"] .st-buy');
    await esWait(400);
    bb = await BB();
    const evoLeft = await es.evaluate(() => window.__tree.evolution.points);
    if (!bb.learned.includes('beast_command') || Math.abs(evoLeft - 1) > 1e-6) problems.push(`Beast Command not bought: ${JSON.stringify(bb)} evolution ${evoLeft}`);
    await esShot('16c-beast-learned');
    await esTap('button[aria-label="Close status"]');
    await esWait(500);
    // The command sheet.
    await openCmd();
    bb = await BB();
    if (!bb.menu) problems.push('command sheet did not open');
    await esShot('16d-command-menu');
    // Gather: pick a plant that holds something (sent through the targeting step), next to the creature.
    await esTap('#command [data-cmd="gather"]');
    await esWait(400);
    bb = await BB();
    if (!bb.targeting || !(await es.locator('#cmd-banner.open').count())) problems.push('no target banner for Gather');
    await esShot('16e-target-banner');
    const plant = await es.evaluate((f) => {
      const g = window.__tree;
      const it = g.forest.interactables;
      const p = it.findIndex((x) => x.id === 'plant_sunpetal' && x.isAvailable() && x.amount('NatureEnergy') >= 3);
      if (p < 0) return -1;
      const o = it[p].origin();
      const prop = g.forest.props[f];
      prop.root.position.set(o[0] + 0.9, prop.root.position.y, o[2]);
      prop.root.updateMatrixWorld(true);
      g.commands.tap(() => it[p], () => null);
      return p;
    }, pet);
    bb = await BB();
    if (plant < 0 || bb.orders[pet]?.k !== 'gather' || bb.targeting) problems.push(`gather order not given: ${JSON.stringify(bb.orders)}`);
    else {
      const a0 = await es.evaluate((p) => window.__tree.forest.interactables[p].amount('NatureEnergy'), plant);
      let a1 = a0;
      for (let k = 0; k < 30 && a1 > a0 - 2.5; k++) {
        await esWait(500);
        a1 = await es.evaluate((p) => window.__tree.forest.interactables[p].amount('NatureEnergy'), plant);
      }
      if (!(a1 < a0 - 2.5)) problems.push(`gatherer took nothing: ${a0} -> ${a1}`);
      else console.log(`gather: Sunpetal ${a0.toFixed(1)} -> ${a1.toFixed(1)} Nature Energy; ${await es.evaluate((f) => window.__tree.orders.describe(window.__tree.forest.interactables[f]), pet)}`);
      await selectPet();
      await esShot('16f-gathering-card');
    }
    // Go here: a real tap on the ground.
    await openCmd();
    await esTap('#command [data-cmd="move"]');
    await esWait(400);
    await es.touchscreen.tap(560, 330);
    await esWait(400);
    bb = await BB();
    if (bb.orders[pet]?.k !== 'move' || bb.targeting) problems.push(`Go here not given by a ground tap: ${JSON.stringify(bb.orders[pet])} targeting ${bb.targeting}`);
    else console.log(`go here: spot (${bb.orders[pet].x.toFixed(1)}, ${bb.orders[pet].z.toFixed(1)})`);
    await esShot('16g-go-here');
    // Attack a wild hare (Evolution on the kill comes from the order system; here: it takes damage).
    const prey = await es.evaluate((f) => {
      const g = window.__tree;
      const it = g.forest.interactables;
      const w = it.findIndex((x) => x.id === 'animal_hare' && x.isAvailable() && x.isCreatureForm() && !g.bonds.isFriendly(x));
      if (w < 0) return null;
      const pp = g.forest.props[f].root.position;
      const wp = g.forest.props[w].root.position;
      wp.set(pp.x + 1.2, wp.y, pp.z);
      g.forest.props[w].root.updateMatrixWorld(true);
      g.commands.openFor(it[f]);
      g.commands.pick('attack');
      g.commands.tap(() => it[w], () => null);
      return { w, hp: it[w].getHealth() };
    }, pet);
    if (!prey) problems.push('no wild hare to attack');
    else {
      let hp = prey.hp;
      for (let k = 0; k < 20 && hp >= prey.hp; k++) {
        await esWait(500);
        hp = await es.evaluate((w) => window.__tree.forest.interactables[w].getHealth(), prey.w);
      }
      if (!(hp < prey.hp)) problems.push(`attack order did no damage: ${prey.hp} -> ${hp}`);
      else console.log(`attack: wild hare health ${prey.hp.toFixed(1)} -> ${hp.toFixed(1)}`);
    }
    // Adventure: walk to the edge, vanish, come back with loot. The attacked hare may have hurt the pet:
    // heal it and end its fights, or it rests at the tree instead of leaving.
    await es.evaluate((f) => {
      const g = window.__tree;
      const it = g.forest.interactables[f];
      it.heal();
      g.combat.forget(it);
      for (const o of g.forest.interactables) if (o !== it && o.isCreatureForm()) g.combat.forget(o);
    }, pet);
    await openCmd();
    await esTap('#command [data-cmd="adventure"]');
    await esWait(300);
    await es.evaluate((f) => {
      const g = window.__tree;
      const o = g.orders.task(g.forest.interactables[f], 0, 0); // where it leaves from
      const prop = g.forest.props[f];
      prop.root.position.set(o.x, prop.root.position.y, o.z);
      prop.root.updateMatrixWorld(true);
    }, pet);
    let away = false;
    for (let k = 0; k < 30 && !away; k++) {
      await esWait(400);
      away = await es.evaluate((f) => window.__tree.forest.interactables[f].away, pet);
    }
    if (!away) {
      const why = await es.evaluate((f) => {
        const g = window.__tree;
        const it = g.forest.interactables[f];
        const p = g.forest.props[f].root.position;
        const t = g.orders.task(it, p.x, p.z);
        return { combat: g.combat.describe(it), abilities: g.abilities.status(it), order: g.orders.get(it), task: t && { x: t.x, z: t.z, reach: t.reach }, pos: [p.x, p.z], state: g.forest.props[f].state, hp: it.getHealth(), avail: it.isAvailable(), menu: g.debugBeast().menu, toast: document.getElementById('toast').textContent };
      }, pet);
      problems.push(`adventurer never left: ${JSON.stringify(why)}`);
    }
    else {
      await es.evaluate(() => {
        const g = window.__tree;
        const s = g.orders.toSave();
        for (const v of Object.values(s)) if (v.p === 'away') v.u = 1;
        g.orders.restore(s);
      });
      let back = '';
      for (let k = 0; k < 12 && !/back from its adventure/.test(back); k++) {
        await esWait(400);
        back = await es.evaluate(() => document.querySelector('#toast')?.textContent ?? '');
      }
      const still = await es.evaluate((f) => window.__tree.forest.interactables[f].away, pet);
      if (still || !/back from its adventure/.test(back)) problems.push(`adventure did not end: away ${still}, toast "${back}"`);
      else console.log(`adventure: ${back}`);
      await esShot('16h-adventure-back');
    }
    await es.evaluate(() => window.__tree.saveNow());
    const bSave = await es.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null'));
    if (!bSave?.beast?.learned?.includes('beast_command') || !bSave?.orders) problems.push(`beast / orders not saved: ${JSON.stringify({ beast: bSave?.beast, orders: bSave?.orders })}`);
  }

  // Saved: essence, gifts and bonds round-trip.
  await es.evaluate(() => window.__tree.saveNow());
  const esSave = await es.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null'));
  if (!esSave?.essence || esSave.essence.spiritYears !== 1 || !Object.values(esSave.bonds ?? {}).some((b) => b.friendly)) problems.push(`essence / bonds not saved: ${JSON.stringify({ essence: esSave?.essence, bonds: esSave?.bonds })}`);
  await esCtx.close();

  // Portrait: the rotate-your-phone overlay (fresh page; the first one went fullscreen).
  const portrait = await context.newPage();
  await portrait.setViewportSize({ width: 411, height: 869 });
  await portrait.goto(url);
  await portrait.waitForTimeout(1500);
  await portrait.screenshot({ path: join(out, '6-portrait-overlay.png') });
  console.log('saved 6-portrait-overlay.png');
} catch (e) {
  problems.push(`script: ${e.message}`);
  if (!page.isClosed()) await shot('error').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('\nno console errors or warnings');
