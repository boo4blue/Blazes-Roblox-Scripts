// Map tour: the spirit stands in each area (plus the clearing) and a screenshot is taken there, for judging how
// each area looks. npm run build first. Writes tests/e2e/shots/mt*.png; exits 1 on console errors.
// the mire within Banner.RepeatSeconds shows none. Writes tests/e2e/shots/ab*.png; exits 1 on any problem.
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
// Puts her (own body) at (x, z) of the open world and hands control to the player.
const putSpirit = (x, z) => page.evaluate(({ x, z }) => {
  const g = window.__tree;
  const s = g.spirit;
  if (!s.summoned) g.beast.grant('spirit_servant');
  s.x = x;
  s.z = z;
  s.goal = null;
  if (!g.possession.steeringSpirit) g.possession.startSpirit();
  return g.forest.areaAt(x, z);
}, { x, z });

const only = process.argv[2] ? process.argv[2].split(',') : null;

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await shot('mt0-clearing');
  const areas = await page.evaluate(() => window.__tree.forest.areas.map((a) => ({ id: a.t.Id, c: a.t.Centre })));
  let i = 1;
  for (const a of areas) {
    if (only && !only.includes(a.id)) continue;
    // A bit off-centre (looking in), so the area's middle is in view.
    const at = await putSpirit(a.c[0] + 25, a.c[1] + 25);
    await wait(2500);
    await page.evaluate(() => window.__tree.rig?.restore?.({ yaw: 225, pitch: -12, mode: window.__tree.rig.state.mode }));
    await wait(3500);
    if (at !== a.id) problems.push(`${a.id}: spot reads as ${at}`);
    await shot(`mt${i++}-${a.id}`);
  }
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('map tour OK');
