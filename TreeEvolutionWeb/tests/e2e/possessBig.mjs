// Headless check: the possession camera pulls back for big bodies (user 2026-12-06: a possessed boss filled
// the screen). Possesses a tamed area boss and a hare; the boss camera must sit about radius / SizeReference
// times farther back. Writes tests/e2e/shots/pc*.png; exits 1 on any problem.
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
  await page.locator(sel).first().scrollIntoViewIfNeeded();
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};

const possess = (pick) =>
  page.evaluate((pick) => {
    const g = window.__tree;
    const it = pick === 'boss' ? g.areaBosses.reigning('mire').it : g.forest.interactables.find((x) => x.id === 'animal_hare' && x.isAvailable());
    g.bonds.befriendNow(it);
    g.areaBosses.update(0);
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    // A boss's start cost is above an early tree's Mana: the test only checks the camera.
    if (pick === 'boss') {
      g.possession.link.h.mana = () => 1e6;
      g.possession.link.h.spendMana = () => true;
    }
    const why = g.possession.start('possess', it);
    return { why, index: g.forest.interactables.indexOf(it), radius: it.selectRadius, name: it.definition.DisplayName };
  }, pick);
const camBack = (index) =>
  page.evaluate((i) => {
    const g = window.__tree;
    const [x, y, z] = g.forest.interactables[i].origin();
    const c = g.camera.position;
    return { back: Math.hypot(c.x - x, c.z - z), up: c.y - y };
  }, index);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    g.beast.noteFriendly();
    g.beast.grant('possession');
    // Wild ones stay Lv 1 so nothing knocks the hare out of possession before the camera is measured.
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel(1);
      o.heal();
    }
  });
  const hare = await possess('hare');
  if (hare.why) throw new Error(`hare: ${hare.why}`);
  await wait(1500);
  await shot('pc1-hare');
  const h = await camBack(hare.index);
  console.log('hare', JSON.stringify(hare), JSON.stringify(h));
  await page.evaluate(() => window.__tree.possession.exit());
  await wait(1500);
  const boss = await possess('boss');
  if (boss.why) throw new Error(`boss: ${boss.why}`);
  await wait(2500);
  const b = await camBack(boss.index);
  console.log('boss', JSON.stringify(boss), JSON.stringify(b));
  await shot('pc2-boss');
  const want = Math.min(boss.radius / 0.45, 10);
  const ratio = b.back / h.back;
  if (!(ratio > want * 0.8 && ratio < want * 1.25)) problems.push(`boss camera ${b.back.toFixed(2)} m back vs hare ${h.back.toFixed(2)} m: ×${ratio.toFixed(2)}, want ≈×${want.toFixed(2)}`);
  if (!(b.up > h.up * 2)) problems.push(`boss camera not higher: ${b.up.toFixed(2)} vs ${h.up.toFixed(2)}`);
  await page.evaluate(() => window.__tree.possession.exit());
  await wait(800);
} catch (e) {
  problems.push(`exception: ${e.message}`);
} finally {
  await browser.close();
  server.close();
}
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log('possessBig e2e OK');
