// Headless check of Phase C (npm run build first): the glowing road gate at the forest edge takes the
// human to the mini world map (fast walking there), a gate not open yet only says so, and the forest gate
// on the map brings them back. Writes tests/e2e/shots/wm*.png; exits 1 on any problem.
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


const D = () => page.evaluate(() => window.__tree.debugScene());
const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');
const until = async (f, ms = 20000) => {
  for (let t = 0; t < ms; t += 250) {
    const v = await f();
    if (v) return v;
    await wait(250);
  }
  return null;
};
// Puts the human `back` m before (x, z), facing it.
const standBefore = (x, z, back, fromAngle) =>
  page.evaluate(
    ([x, z, back, a]) => {
      const p = window.__tree.player;
      p.x = x + Math.cos(a) * back;
      p.z = z + Math.sin(a) * back;
      p.heading = a + Math.PI;
      window.__tree.possession.cam.resetLook(a + Math.PI); // look (and walk with W) at the spot
    },
    [x, z, back, fromAngle],
  );

try {
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await tapSel('#main-menu [data-choice="male"]');
  await wait(1500);
  const p = await pollLoaded();
  if (!p.steering || !p.loaded) problems.push(`not playing as a man: ${JSON.stringify(p)}`);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const c of g.forest.interactables) if (c.isCreatureForm() && c.isAvailable()) g.debugStun(c, 900);
  });
  let d = await D();
  if (d.scene !== 'forest') problems.push(`should start in the forest: ${JSON.stringify(d)}`);

  // 1. The road gate, seen from 7 m; then walk into it with W.
  const g = d.forestGate;
  const fromTrunk = Math.atan2(g.z - 0, g.x - 0) + Math.PI; // the trunk side
  const tr = await page.evaluate(() => window.__tree.forest.sapling.trunk);
  const side = Math.atan2(tr[2] - g.z, tr[0] - g.x);
  await standBefore(g.x, g.z, 7, side);
  await wait(1500);
  await shot('wm1-forest-gate');
  await page.keyboard.down('w');
  d = await until(async () => {
    const v = await D();
    return v.scene === 'map' ? v : null;
  });
  await page.keyboard.up('w');
  if (!d) problems.push(`walking into the gate did not go to the map: ${JSON.stringify(await D())}`);
  else {
    const t = await toastText();
    if (!/World Map · ×4 speed/.test(t)) problems.push(`map banner: "${t}"`);
    if (!d.viewingMap) problems.push('not viewing the map');
    await wait(1200);
    await shot('wm2-map-arrival');
  }

  // 2. Fast on the map: walk 2 s (towards the map centre).
  await page.evaluate(() => { const p = window.__tree.player; window.__tree.possession.cam.resetLook(Math.atan2(0 - p.z, 6000 - p.x)); });
  await wait(300);
  const a = await D();
  await page.keyboard.down('w');
  await wait(2000);
  await page.keyboard.up('w');
  const b = await D();
  const fast = Math.hypot(b.x - a.x, b.z - a.z);
  console.log(`map walk 2 s: ${fast.toFixed(1)} m`);
  if (!(fast > 8)) problems.push(`not fast on the map: ${fast.toFixed(2)} m in 2 s`);
  await shot('wm3-map-walking');

  // 3. New Hope City's gate is not open yet.
  const cg = d?.gates?.new_hope ?? b.gates.new_hope;
  await standBefore(cg.x, cg.z, 9, Math.atan2(0 - cg.z, 6000 - cg.x));
  await wait(800);
  await shot('wm4-city-gate');
  await page.evaluate(([x, z]) => { const p = window.__tree.player; p.x = x; p.z = z; }, [cg.x, cg.z]);
  const shut = await until(async () => (/New Hope City · Opens soon/.test(await toastText()) ? true : null), 8000);
  if (!shut) problems.push(`no "opens soon" toast: "${await toastText()}"`);
  if ((await D()).scene !== 'map') problems.push('a shut gate moved the human');

  // 4. Back through the forest gate on the map.
  const fgm = (await D()).gates.forest;
  await standBefore(fgm.x, fgm.z, 10, Math.atan2(0 - fgm.z, 6000 - fgm.x));
  await wait(800);
  await shot('wm5-map-forest-gate');
  await page.evaluate(([x, z]) => { const p = window.__tree.player; p.x = x; p.z = z; }, [fgm.x, fgm.z]);
  d = await until(async () => {
    const v = await D();
    return v.scene === 'forest' ? v : null;
  }, 8000);
  if (!d) problems.push(`map forest gate did not go back: ${JSON.stringify(await D())}`);
  else {
    const t = await toastText();
    if (!/Whispering Forest/.test(t)) problems.push(`forest banner: "${t}"`);
    if (Math.hypot(d.x - tr[0], d.z - tr[2]) > 30) problems.push(`not back by the tree: ${JSON.stringify(d)}`);
    await wait(1500);
    await shot('wm6-back-in-forest');
  }
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('wm-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('worldMap e2e OK');
