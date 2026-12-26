// Headless check: the Spirit Servant's own menu: from her card and from her status panel while steered;
// skill points + Auto, evolving (aura), a quest claim, an upgrade; all kept through a reload.
// Writes tests/e2e/shots/sm*.png; exits 1 on any problem.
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
  const place = () =>
    page.evaluate(() => {
      const g = window.__tree;
      g.spirit.setMode('manage');
      const cam = g.camera;
      const dir = new cam.position.constructor();
      cam.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      g.spirit.x = cam.position.x + dir.x * 6;
      g.spirit.z = cam.position.z + dir.z * 6;
      g.spirit.goal = null;
    });
  await place();
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.level = 12;
    g.spirit.progress.essence.add(200);
  });
  await wait(1200);
  const P = () =>
    page.evaluate(() => {
      const s = window.__tree.spirit;
      const p = s.progress;
      return { free: p.points.free(s.level), health: p.points.points('health'), auto: p.points.auto, form: p.forms.index, essence: p.essence.amount, max: s.maxHealth(), storage: p.upgrades.level('storage'), flyDone: p.quests.completed('fly') };
    });
  // A change of `want` plus at most a few Spirit Essence from her own kills meanwhile.
  const near = (got, want) => got >= want - 0.01 && got <= want + 5;
  const menuOpen = () => page.evaluate(() => document.getElementById('spirit-menu').classList.contains('open'));
  const txt = (sel) => page.evaluate((q) => document.querySelector(q)?.textContent ?? '', sel);

  // 1. Tap her → her card (form + Spirit Essence line, Spirit menu button) → her menu.
  const p = await herScreen();
  if (!p.onScreen) throw new Error('she is not on screen');
  await page.touchscreen.tap(p.x, p.y);
  await wait(600);
  if (!(await cardOpen())) throw new Error('tapping her did not open her card');
  const prog = await txt('#spirit-progress');
  if (!/^Spirit · \d+\.\d Spirit Essence · \d+ free skill points$/.test(prog)) problems.push(`card progress line: ${prog}`);
  await shot('sm0-card');
  await tapSel('#spirit-menu-open');
  await wait(500);
  if (!(await menuOpen()) || (await cardOpen())) throw new Error('Spirit menu did not open from her card');
  await shot('sm1-skills');

  // 2. Skills: a point into Health raises her max health; Auto spends the rest.
  const a = await P();
  await tapSel('#spirit-menu [data-stat="health"]');
  await wait(300);
  const b = await P();
  if (b.health !== 1 || b.free !== a.free - 1 || !(b.max > a.max)) problems.push(`health point: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
  await tapSel('#sm-auto');
  await wait(300);
  const c = await P();
  if (!c.auto || c.free !== 0) problems.push(`auto: ${JSON.stringify(c)}`);
  if (!/Free points: 0/.test(await txt('#spirit-menu .sm-free'))) problems.push(`free line: ${await txt('#spirit-menu .sm-free')}`);
  await shot('sm1b-skills-auto');

  // 3. Evolve: Bright Spirit for 30 Spirit Essence; her aura shows.
  await tapSel('#spirit-menu [data-tab="evolve"]');
  await wait(300);
  await shot('sm2a-evolve');
  await tapSel('#sm-evolve');
  await wait(400);
  const d = await P();
  if (d.form !== 1 || !near(d.essence - c.essence, -30)) problems.push(`evolve: ${JSON.stringify(d)}`);
  await shot('sm2b-evolved');

  // 4. Quests: fly 300 m (counted in), claim +8 Spirit Essence.
  await page.evaluate(() => window.__tree.spirit.progress.onFly(400));
  await tapSel('#spirit-menu [data-tab="quests"]');
  await wait(300);
  await shot('sm3a-quests');
  await tapSel('#spirit-menu [data-quest="fly"]');
  await wait(300);
  const e = await P();
  if (e.flyDone !== 1 || !near(e.essence - d.essence, 8)) problems.push(`quest claim: ${JSON.stringify(e)}`);
  await shot('sm3b-claimed');

  // 5. Upgrades: Storage level 1 for 15.
  await tapSel('#spirit-menu [data-tab="upgrades"]');
  await wait(300);
  await tapSel('#spirit-menu [data-upgrade="storage"]');
  await wait(300);
  const f = await P();
  if (f.storage !== 1 || !near(f.essence - e.essence, -15)) problems.push(`upgrade: ${JSON.stringify(f)}`);
  await shot('sm4-upgrades');
  await tapSel('#spirit-menu .s-header .round');
  await wait(500);
  if (await menuOpen()) problems.push('menu did not close');

  // 6. Her new look in the world.
  await place();
  await wait(1200);
  const aura = await page.evaluate(() => window.__tree.spiritBody.auraState);
  if (!aura.visible || aura.color !== '#8fe3ff') problems.push(`aura: ${JSON.stringify(aura)}`);
  await shot('sm5-aura');

  // 7. Steering her: tapping her status panel opens the menu.
  await page.evaluate(() => window.__tree.possession.startSpirit());
  await wait(1500);
  const cls = await page.evaluate(() => document.getElementById('pos-status').className);
  if (!/sm-open/.test(cls)) problems.push(`status panel: ${cls}`);
  await shot('sm6-steer-hud');
  await tapSel('#pos-status');
  await wait(500);
  if (!(await menuOpen())) problems.push('tapping her status panel did not open her menu');
  await shot('sm7-menu-from-hud');
  await tapSel('#spirit-menu .s-header .round');
  await wait(300);
  await tapSel('#pos-return');
  await wait(1500);

  // 8. Saved: a reload keeps her form, points, upgrades and Spirit Essence.
  const before = await P();
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(5000);
  const after = await P();
  for (const k of ['form', 'health', 'auto', 'storage', 'flyDone']) if (after[k] !== before[k]) problems.push(`after reload ${k}: ${before[k]} -> ${after[k]}`);
  if (Math.abs(after.essence - before.essence) > 0.5) problems.push(`essence after reload: ${before.essence} -> ${after.essence}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('sm-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit menu e2e OK');
