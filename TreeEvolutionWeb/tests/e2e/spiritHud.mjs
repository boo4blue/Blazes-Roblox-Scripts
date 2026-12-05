// Headless check of the spirit's own HUD and look-to-fly (npm run build first): her panel replaces the
// tree's resources while steering her (Health, XP, her storage value / cap; a held body's bars); flying
// where the camera looks climbs high, holds level, dives and lands; Return brings the tree's panel back.
// Writes tests/e2e/shots/sh*.png; exits 1 on any problem.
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

const problems = [];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 869, height: 411 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
page.on('console', (m) => {
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`saved ${name}.png`);
};
const tapSel = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
const S = () => page.evaluate(() => window.__tree.debugSpirit());
const act = (id) => page.evaluate((i) => window.__tree.spiritLink.act(i), id);
// The control view reads the keyboard / joystick every frame: hold W to go forward.
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));

const hudText = () => page.locator('#spirit-hud').innerText();
const visible = (sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, sel);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) o.setLevel(1);
    g.beast.grant('spirit_servant');
  });
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);

  // 1. Her panel swaps in for the tree's resources; her storage shows value / cap.
  if (await visible('#spirit-hud')) problems.push('her panel shows before control');
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.setMode('guard');
    const tr = g.forest.sapling.trunk;
    g.spirit.x = tr[0] + 20; // away from the trunk: there her storage empties into the tree
    g.spirit.z = tr[2];
    g.spirit.heading = 0; // facing away from the trunk
    g.spirit.goal = null;
    g.spirit.store.add('Water', 12);
    g.spirit.store.add('NatureEnergy', 7.5);
    g.possession.startSpirit();
  });
  await wait(2500);
  if (!(await visible('#spirit-hud'))) problems.push('her panel is not shown');
  if (await visible('#resources')) problems.push('the tree resource panel still shows');
  let t = await hudText();
  for (const re of [/HP\s*[\d.]+ \/ [\d.]+/, /XP\s*[\d.]+ \/ 100/, /12 \/ 30/, /7\.5 \/ 30/, /HER STORAGE/i])
    if (!re.test(t)) problems.push(`hud missing ${re}: ${t}`);
  const dropBtn = () => page.locator('.ctl-action[data-action="spirit:dropoff"]:visible');
  if ((await dropBtn().count()) !== 1) problems.push('no Drop off button while carrying');
  else if (!/19\.5 carried · \d+\u00a0m to the tree/.test(await dropBtn().innerText())) problems.push(`drop off detail: ${await dropBtn().innerText()}`);
  if (/ALT/.test(t)) problems.push(`height bar shows on the ground: ${t}`);
  await shot('sh1-own-body');

  // A full storage bar turns amber (number + track outline); the others stay plain.
  const fullKeys = () => page.evaluate(() => [...document.querySelectorAll('#spirit-hud .sh-cell.full')].map((c) => c.dataset.key));
  if ((await fullKeys()).length) problems.push(`full mark with nothing full: ${await fullKeys()}`);
  await page.evaluate(() => window.__tree.spirit.store.add('Water', 100));
  await wait(400);
  const fk = await fullKeys();
  if (fk.join() !== 'store:Water') problems.push(`full mark: ${fk}`);
  if (!/30 \/ 30/.test(await hudText())) problems.push(`full Water value: ${await hudText()}`);
  const fullColor = await page.evaluate(() => getComputedStyle(document.querySelector('#spirit-hud .sh-cell.full .sh-value')).color);
  if (fullColor !== 'rgb(255, 199, 115)') problems.push(`full value colour: ${fullColor}`);
  await shot('sh1b-storage-full');
  await page.evaluate(() => {
    const st = window.__tree.spirit.store;
    st.clear();
    st.add('Water', 12);
    st.add('NatureEnergy', 7.5);
  });
  await wait(400);
  if ((await fullKeys()).length) problems.push(`full mark stayed after emptying: ${await fullKeys()}`);

  // Low Health (<= Hud.LowHealthFraction of max) turns her HP number amber; it clears once healed.
  const lowKeys = () => page.evaluate(() => [...document.querySelectorAll('#spirit-hud .sh-cell.low')].map((c) => c.dataset.key));
  if ((await lowKeys()).length) problems.push(`low mark at full Health: ${await lowKeys()}`);
  const healthBefore = await page.evaluate(() => {
    const s = window.__tree.spirit;
    const was = s.health;
    s.health = s.stats().maxHealth * 0.15;
    return was;
  });
  await wait(400);
  if ((await lowKeys()).join() !== 'health') problems.push(`low mark: ${await lowKeys()}`);
  await shot('sh1c-low-health');
  await page.evaluate((v) => (window.__tree.spirit.health = v), healthBefore);
  await wait(400);
  if ((await lowKeys()).length) problems.push(`low mark stayed after healing: ${await lowKeys()}`);

  // 2. Fly, look up: she climbs high; level: she holds; look down: she dives and lands at the bottom.
  let r = await act('spirit:fly');
  if (r) problems.push(`fly: ${r}`);
  await wait(2500);
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = 50));
  await move(true);
  await wait(4500);
  const climbing = (await S()).pose?.tilt ?? 0;
  if (!(climbing > 0.3)) problems.push(`no climb tilt: ${climbing}`);
  await shot('sh2b-climbing');
  await move(false);
  st = await S();
  const high = st.flight.height;
  if (!(high > 12)) problems.push(`look-up climb too low: ${JSON.stringify(st.flight)}`);
  t = await hudText();
  const alt = /ALT\s*([\d.]+) \/ 40\u00a0m/.exec(t);
  if (!alt) problems.push(`no height bar while flying: ${t}`);
  else if (Math.abs(Number(alt[1]) - high) > 0.2) problems.push(`height bar ${alt[1]} vs flight ${high}`);
  await shot('sh2-high');
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = 0));
  await move(true);
  await wait(1500);
  await move(false);
  st = await S();
  if (Math.abs(st.flight.height - high) > 0.05) problems.push(`level flight changed height: ${high} -> ${st.flight.height}`);
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = -50));
  await move(true);
  await wait(1500);
  st = await S();
  if (!(st.flight.height < high - 3)) problems.push(`dive: ${high} -> ${st.flight.height}`);
  if (!((st.pose?.tilt ?? 0) < -0.3)) problems.push(`no dive tilt: ${st.pose?.tilt}`);
  await shot('sh3-dive');
  const landed = await (async () => {
    for (let i = 0; i < 60; i++) {
      if ((await S()).flight.phase !== 'air') return true;
      await wait(250);
    }
    return false;
  })();
  await move(false);
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = 0));
  if (!landed) problems.push(`diving to the ground did not land her: ${JSON.stringify((await S()).flight)}`);
  await wait(1500);

  // 3. In a body: the body's Health, Stamina, Mana and servant progress.
  await page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    g.placeSpawn('animal_hare', 1, s.x + Math.cos(s.heading) * 2, s.z + Math.sin(s.heading) * 2);
  });
  await wait(300);
  r = await act('spirit:possess');
  if (r) problems.push(`possess: ${r}`);
  await wait(2500);
  t = await hudText();
  for (const re of [/In the Hare/i, /ST\s*[\d.]+ \/ [\d.]+/, /MP\s*[\d.]+ \/ [\d.]+/, /\d+% · /, /12 \/ 30/])
    if (!re.test(t)) problems.push(`body hud missing ${re}: ${t}`);
  if (/ALT/.test(t)) problems.push(`height bar shows in a body: ${t}`);
  await shot('sh4-in-body');

  // Low Stamina (<= Hud.LowEnergyFraction of max) marks the body's ST number amber; Mana stays plain.
  // (The body's HP mark follows its own Health and is not checked here.)
  const lowNow = () => page.evaluate(() => [...document.querySelectorAll('#spirit-hud .sh-cell.low')].map((c) => c.dataset.key).filter((k) => k !== 'b:health').join());
  if (await lowNow()) problems.push(`low mark on a fresh body: ${await lowNow()}`);
  const spent = await page.evaluate(() => {
    const g = window.__tree;
    const h = g.spirit.hostIt();
    return g.energy.spend(h, g.energy.maxStamina(h) * 0.9, 0);
  });
  if (!spent) problems.push('could not spend the body stamina');
  await wait(400);
  if ((await lowNow()) !== 'b:stamina') problems.push(`low stamina mark: ${await lowNow()}`);
  await shot('sh4a-low-stamina');
  await act('spirit:release');
  await wait(500);

  // 3b. Drop off: she takes her storage to the trunk by herself and it goes into the tree.
  await page.evaluate(() => {
    const g = window.__tree;
    const tr = g.forest.sapling.trunk;
    g.spirit.x = tr[0] + 25;
    g.spirit.z = tr[2];
    g.spirit.store.add('Mana', 4);
  });
  await wait(400);
  const before = await page.evaluate(() => window.__tree.spirit.store.total);
  await tapSel('.ctl-action[data-action="spirit:dropoff"]:visible');
  await wait(1500);
  if (!(await page.evaluate(() => window.__tree.spiritAuto.active))) problems.push('Drop off did not start a trip');
  if (!/on the way/.test(await dropBtn().innerText().catch(() => ''))) problems.push('Drop off button does not say on the way');
  await shot('sh4b-dropping-off');
  let emptied = false;
  for (let i = 0; i < 60 && !emptied; i++) {
    await wait(500);
    emptied = await page.evaluate(() => window.__tree.spirit.store.total === 0);
  }
  if (!emptied) problems.push(`drop off trip did not empty her storage (was ${before}): ${JSON.stringify(await page.evaluate(() => ({ s: window.__tree.spirit.store.total, auto: window.__tree.spiritAuto.text() })))}`);
  if ((await dropBtn().count()) !== 0) problems.push('Drop off button still shows with empty storage');
  await shot('sh4c-dropped-off');
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.x = g.forest.sapling.trunk[0] + 20; // away from the trunk, or it goes straight in
    g.spirit.store.add('Water', 12);
  });

  // 4. Return: the tree's panel comes back; her storage survives a save round trip.
  await page.evaluate(() => window.__tree.possession.exit());
  await wait(1500);
  if (await visible('#spirit-hud')) problems.push('her panel still shows after Return');
  if (!(await visible('#resources'))) problems.push('tree panel did not come back');
  const kept = await page.evaluate(() => {
    const g = window.__tree;
    const save = g.spirit.toSave();
    g.spirit.store.clear();
    g.spirit.restore(save);
    return g.spirit.store.amount('Water');
  });
  if (kept !== 12) problems.push(`storage after save/restore: ${kept}`);
  await shot('sh5-back-to-tree');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit HUD e2e OK');
