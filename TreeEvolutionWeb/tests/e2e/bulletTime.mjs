// Fight slow-mo (user 2026-12-12; game/bulletTime.ts): a blow on a creature slows the world to 25%, the creature fighting
// you moves at 25% x its speed / yours, the readout shows the numbers, and it ends 3 s after the last blow. npm run build
// first. Writes tests/e2e/shots/bt-*.png; exits 1 on any problem.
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
// Waits until the game's own real-time clock moved `s` seconds (a slow test browser caps each frame).
const waitGame = async (s) => {
  const t0 = await page.evaluate(() => window.__tree.clock.realTime);
  for (let k = 0; k < 400; k++) {
    await wait(100);
    if ((await page.evaluate(() => window.__tree.clock.realTime)) - t0 >= s) return;
  }
};
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  // Steer a root (you = the tree: your speed is its growth speed), then a blow on the nearest living creature.
  const foe = await page.evaluate(() => {
    const t = window.__tree;
    t.limbs.control(t.limbs.network.ofKind('root')[0]);
    const c = t.forest.interactables.find((x) => x.isAvailable() && x.isCreatureForm());
    return c ? { index: c.index, name: c.id, speed: c.stats()?.speed ?? 1 } : null;
  });
  if (!foe) throw new Error('no creature to fight');
  await wait(1000);
  const w0 = await page.evaluate(() => window.__tree.clock.worldTime);
  const r0 = await page.evaluate(() => window.__tree.clock.realTime);
  await page.evaluate((i) => window.__tree.bullet.blow(i), foe.index);
  await waitGame(1.5);
  const mid = await page.evaluate((i) => {
    const t = window.__tree;
    const s = t.clock.timeScale.getCurrent();
    const it = t.forest.interactables.find((x) => x.index === i);
    return { active: t.bullet.active, scale: s, foeReal: t.bullet.creatureFactor(i, it.stats()?.speed ?? 1, s) * s, you: t.bullet.playerFactor(s) * s, badge: document.querySelector('#bullet-time')?.textContent ?? '', shown: getComputedStyle(document.querySelector('#bullet-time')).display };
  }, foe.index);
  const w1 = await page.evaluate(() => window.__tree.clock.worldTime);
  const r1 = await page.evaluate(() => window.__tree.clock.realTime);
  console.log(`foe ${foe.name} (speed ${foe.speed}) · ${JSON.stringify(mid)} · world ${(w1 - w0).toFixed(2)} s in ${(r1 - r0).toFixed(2)} s real`);
  if (!mid.active) problems.push('no slow-mo after a blow');
  if (Math.abs(mid.scale - 0.25) > 0.02) problems.push(`world scale ${mid.scale}`);
  if (Math.abs(mid.you - 1) > 0.02) problems.push(`you not at full speed: ${mid.you}`);
  if (!(mid.foeReal >= 0.01 && mid.foeReal <= 1)) problems.push(`foe speed out of range: ${mid.foeReal}`);
  if (mid.shown === 'none' || !/Fight slow-mo · world 25%/.test(mid.badge)) problems.push(`readout: ${mid.shown} "${mid.badge}"`);
  if (!((w1 - w0) / (r1 - r0) < 0.45)) problems.push(`world ran too fast in slow-mo: ${(w1 - w0).toFixed(2)} s in ${(r1 - r0).toFixed(2)} s`);
  await shot('bt1-fight-slowmo');
  await waitGame(3.3);
  const end = await page.evaluate(() => ({ active: window.__tree.bullet.active, target: window.__tree.clock.timeScale.getTarget(), shown: getComputedStyle(document.querySelector('#bullet-time')).display }));
  console.log(`after: ${JSON.stringify(end)}`);
  if (end.active || end.target !== 1 || end.shown !== 'none') problems.push(`slow-mo did not end: ${JSON.stringify(end)}`);
  await shot('bt2-after');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('bullet time OK');
