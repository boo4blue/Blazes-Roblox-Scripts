// Main menu + playing as a human (phase A): the start screen's Play-as buttons, becoming a man, walking with the
// control view, Return = back to the tree, Settings "Play as" switching to a woman, and the choice surviving a
// reload ("Tap to start" keeps it). npm run build first. Writes tests/e2e/shots/mm*.png; exits 1 on any problem.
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

const P = () => page.evaluate(() => window.__tree.debugPlayer());
const pollLoaded = async () => {
  for (let i = 0; i < 120; i++) {
    const p = await P();
    if (p.loaded) return p;
    await wait(500);
  }
  return P();
};

try {
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  const btns = await page.locator('#main-menu .mm-btn').count();
  const on = await page.locator('#main-menu .mm-btn.on').getAttribute('data-choice');
  console.log(`menu buttons ${btns}, selected ${on}`);
  if (btns !== 3 || on !== 'tree') problems.push(`menu: ${btns} buttons, selected ${on}`);
  await shot('mm1-start');

  // Human · Man starts at once as a man in the control view.
  await tapSel('#main-menu [data-choice="male"]');
  await wait(1500);
  let p = await P();
  console.log(`after Man: ${JSON.stringify(p)}`);
  if (p.role !== 'human' || p.gender !== 'male' || !p.steering || !p.present) problems.push(`not playing as a man: ${JSON.stringify(p)}`);
  if (await page.locator('#main-menu').count()) problems.push('menu still on screen');
  p = await pollLoaded();
  if (!p.loaded || p.look !== 'villager_m') problems.push(`man model not loaded: ${JSON.stringify(p)}`);
  await wait(500);
  await shot('mm2-man');

  // Walk forward 2 s.
  const before = await P();
  await page.keyboard.down('w');
  await wait(2000);
  await shot('mm3-man-walking');
  await page.keyboard.up('w');
  const after = await P();
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  console.log(`walked ${moved.toFixed(2)} m`);
  if (!(moved > 1)) problems.push(`did not walk (${moved.toFixed(2)} m)`);

  // Return = back to the tree.
  await tapSel('#pos-return');
  await wait(1200);
  p = await P();
  if (p.role !== 'tree' || p.steering) problems.push(`Return did not switch to the tree: ${JSON.stringify(p)}`);
  await shot('mm4-tree');

  // Settings: Play as Woman.
  await tapSel('[aria-label="Settings"]');
  await wait(500);
  await shot('mm5-settings');
  await tapSel('#settings-role [data-role="female"]');
  await wait(1500);
  p = await pollLoaded();
  console.log(`after Woman: ${JSON.stringify(p)}`);
  if (p.role !== 'human' || p.gender !== 'female' || !p.steering || p.look !== 'villager') problems.push(`not playing as a woman: ${JSON.stringify(p)}`);
  await wait(500);
  await shot('mm6-woman');

  // Reload: the menu shows Woman; "Tap to start" keeps it.
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  const on2 = await page.locator('#main-menu .mm-btn.on').getAttribute('data-choice');
  if (on2 !== 'female') problems.push(`after reload the menu shows ${on2}`);
  await page.touchscreen.tap(400, 300);
  await wait(2000);
  p = await P();
  console.log(`after reload + tap: ${JSON.stringify(p)}`);
  if (p.role !== 'human' || p.gender !== 'female' || !p.steering) problems.push(`reload did not keep the woman: ${JSON.stringify(p)}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('mainMenu OK');
