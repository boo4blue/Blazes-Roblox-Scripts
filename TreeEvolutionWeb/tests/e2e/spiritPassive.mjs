// Headless check of the Spirit Passive switch (npm run build first): her card switch, she leaves a
// wild monster next to her alone while passive and bolts it when not, the control HUD button.
// Writes tests/e2e/shots/pp*.png; exits 1 on any problem.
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

const passive = () => page.evaluate(() => window.__tree.spirit.passive);
// A strong wild monster held still 2 m from her; returns its health after `ms` of play.
const monsterHealthAfter = (ms) =>
  page.evaluate(async (ms) => {
    const g = window.__tree;
    const s = g.spirit;
    const m = g.__ppMonster;
    const [mx, , mz] = m.origin();
    s.x = mx + 2;
    s.z = mz;
    s.goal = null;
    const before = m.getHealth();
    await new Promise((r) => setTimeout(r, ms));
    return { before, after: m.getHealth() };
  }, ms);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    g.evolution.restore(12);
    let pick = null;
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel(1);
      o.heal();
      g.debugStun(o, 600);
      if (!pick && o.isAvailable() && !g.bonds.isFriendly(o)) pick = o;
    }
    pick.setLevel(30); // far too strong to take: she could only fight it
    pick.heal();
    g.__ppMonster = pick;
    g.statusPanel.open('skills');
  });
  await wait(900);
  if (await passive()) problems.push('passive should start off');
  // Passive before she is summoned: her first think would otherwise bolt the nearest monster.
  await page.evaluate(() => window.__tree.spirit.setPassive(true));
  await page.locator('[data-power="spirit_servant"] .st-buy').tap();
  await wait(600);
  await page.evaluate(() => window.__tree.statusPanel.close());
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.summoned || !st.loaded) problems.push(`spirit not ready: ${JSON.stringify(st)}`);

  // 1. Passive (on since she was summoned): the monster next to her keeps its health. Off: she bolts it.
  const on = await monsterHealthAfter(12000);
  if (on.after < on.before) problems.push(`passive but she hurt the monster: ${JSON.stringify(on)}`);
  await shot('pp2-passive-near-monster');

  // 2. Her card: the switch under the modes (off, then on again).
  await tapSel('#spirit-open');
  await wait(800);
  await page.locator('#spirit-passive').scrollIntoViewIfNeeded();
  await tapSel('#spirit-passive');
  await wait(500);
  if (await passive()) problems.push('card switch did not turn passive off');
  if (!/Passive · off/.test(await page.locator('#spirit-passive').innerText())) problems.push('card switch text not off');
  await shot('pp0-card-off');
  await tapSel('#spirit-passive');
  await wait(500);
  if (!(await passive())) problems.push('card switch did not turn passive on');
  const txt = await page.locator('#spirit .panel').innerText();
  if (!/Passive · on/.test(txt) || !/Only fights back/.test(txt)) problems.push(`card text: ${txt.slice(0, 400)}`);
  await shot('pp1-card-on');
  await tapSel('#spirit-close').catch(async () => page.evaluate(() => window.__tree.spiritCard.close()));
  await wait(600);

  await page.evaluate(() => window.__tree.spirit.setPassive(false));
  const off = await monsterHealthAfter(12000);
  if (!(off.after < off.before)) problems.push(`passive off but she never bolted it: ${JSON.stringify(off)}`);
  console.log(`monster health · passive ${on.before}→${on.after} · off ${off.before}→${off.after}`);
  await page.evaluate(() => {
    const s = window.__tree.spirit;
    s.setPassive(true);
    s.setMode('guard'); // stays by the tree, takes no body, for the HUD pictures
    if (s.host >= 0) s.release();
  });
  await wait(1500);

  // 3. Control HUD button.
  await tapSel('#spirit-open');
  await wait(800);
  await tapSel('#spirit-control');
  await wait(1500);
  st = await S();
  if (!st.steering) problems.push(`control did not start: ${JSON.stringify(st)}`);
  const btn = page.locator('#pos-actions [data-action="spirit:passive"]');
  if (!/Passive · on/.test(await btn.innerText())) problems.push(`HUD button: ${await btn.innerText()}`);
  await shot('pp3-hud-on');
  await tapSel('#pos-actions [data-action="spirit:passive"]');
  await wait(800);
  if (await passive()) problems.push('HUD button did not turn passive off');
  if (!/Passive · off/.test(await btn.innerText())) problems.push(`HUD button after tap: ${await btn.innerText()}`);
  await shot('pp4-hud-off');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('pp-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spiritPassive e2e OK');
