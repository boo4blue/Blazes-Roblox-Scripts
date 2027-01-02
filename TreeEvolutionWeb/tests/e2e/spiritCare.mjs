// Headless check: tapping the Spirit Servant as the tree opens her card with the tree's care buttons.
// Writes tests/e2e/shots/sc*.png; exits 1 on any problem.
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



const cardOpen = () => page.evaluate(() => document.getElementById('spirit').classList.contains('open'));
const care = (id) => tapSel(`#spirit [data-care="${id}"]`);
const careText = (id) => page.evaluate((i) => document.querySelector(`#spirit [data-care="${i}"]`)?.textContent ?? '', id);
// Her body's screen point (the camera's focus height on her).
const herScreen = () => page.evaluate(() => {
  const g = window.__tree;
  const v = g.spiritBody.focus(new g.camera.position.constructor());
  v.project(g.camera);
  return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight, onScreen: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 };
});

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
  if (!st.loaded) throw new Error(`model did not load: ${JSON.stringify(st)}`);
  // Stand her in front of the tree's camera, a few metres out, and keep her there.
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.setMode('manage');
    const cam = g.camera;
    const dir = new cam.position.constructor();
    cam.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    g.spirit.x = cam.position.x + dir.x * 7;
    g.spirit.z = cam.position.z + dir.z * 7;
    g.spirit.goal = null;
    g.spirit.health = g.spirit.maxHealth() * 0.3;
    g.essence.amount = 5;
    g.fruit.store.add(false, 2);
    g.fruit.store.add(true, 1);
  });
  await wait(1500);
  const p = await herScreen();
  console.log(`her screen point: ${JSON.stringify(p)}`);
  if (!p.onScreen) throw new Error('she is not on screen');
  await shot('sc1-before-tap');

  // 1. Tap her: her card opens with the tree's care buttons.
  await page.touchscreen.tap(p.x, p.y);
  await wait(700);
  if (!(await cardOpen())) throw new Error('tapping her did not open her card');
  for (const id of ['heal', 'fruit', 'spiritFruit', 'callBack']) if (!(await careText(id))) problems.push(`no ${id} button`);
  if (!/1\.0 Life Essence · \+[\d.]+ HP/.test(await careText('heal'))) problems.push(`heal text: ${await careText('heal')}`);
  await shot('sc2-card');

  // 2. Heal: Life Essence 5 -> 4, health up by half her max.
  const h0 = await page.evaluate(() => window.__tree.spirit.health);
  await care('heal');
  await wait(300);
  const after = await page.evaluate(() => ({ h: window.__tree.spirit.health, max: window.__tree.spirit.maxHealth(), e: window.__tree.essence.amount }));
  if (Math.abs(after.e - 4) > 0.05 || Math.abs(after.h - Math.min(after.max, h0 + after.max * 0.5)) > 0.5) problems.push(`heal: ${h0} -> ${JSON.stringify(after)}`);

  // 3. Fruit and spirit fruit come out of the stock and give XP.
  const xp0 = await page.evaluate(() => window.__tree.spirit.level * 100 + window.__tree.spirit.xp);
  await care('fruit');
  await wait(300);
  await care('spiritFruit');
  await wait(300);
  const xp1 = await page.evaluate(() => window.__tree.spirit.level * 100 + window.__tree.spirit.xp);
  const stock = await page.evaluate(() => window.__tree.fruit.store.stock);
  if (stock.normal !== 1 || stock.spirit !== 0) problems.push(`stock: ${JSON.stringify(stock)}`);
  if (!(xp1 - xp0 >= 109)) problems.push(`xp gain: ${xp1 - xp0}`);
  if (!/No spirit fruit/.test(await careText('spiritFruit'))) problems.push(`spirit fruit text: ${await careText('spiritFruit')}`);
  await shot('sc3-cared');

  // 4. Call back: Guard, and she walks to the trunk.
  await care('callBack');
  await wait(300);
  const s4 = await page.evaluate(() => {
    const g = window.__tree;
    const tr = g.forest.sapling.trunk;
    return { mode: g.spirit.mode, goal: g.spirit.goal, d: Math.hypot(g.spirit.x - tr[0], g.spirit.z - tr[2]) };
  });
  if (s4.mode !== 'guard' || !s4.goal) problems.push(`call back: ${JSON.stringify(s4)}`);
  await tapSel('#spirit .s-header .round');
  await wait(3000);
  const d5 = await page.evaluate(() => {
    const g = window.__tree;
    const tr = g.forest.sapling.trunk;
    return Math.hypot(g.spirit.x - tr[0], g.spirit.z - tr[2]);
  });
  console.log(`distance to the trunk: ${s4.d.toFixed(1)} -> ${d5.toFixed(1)} m`);
  if (!(d5 < s4.d)) problems.push(`she did not head back: ${s4.d} -> ${d5}`);

  // 5. A tap beside her (empty ground) does not open her card.
  await page.touchscreen.tap(60, 780 / 2 + 150);
  await wait(500);
  if (await cardOpen()) problems.push('card opened from a tap away from her');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('sc-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit care e2e OK');
