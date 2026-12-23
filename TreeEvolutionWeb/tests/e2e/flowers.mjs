// Headless check of Graphics → "Flowers & plants" (npm run build first): in the open world 50% shows about half the
// ground flowers and small plants (grass untouched), 0% none, and the value is saved. Writes tests/e2e/shots/fl*.png.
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
const counts = () => page.evaluate(() => window.__tree.forest.cover.counts);
const domTap = (sel) => page.locator(sel).first().evaluate((b) => {
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
});
const setFlowers = async (v) => {
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await domTap('#settings .st-tabs button[data-tab="graphics"]');
  await wait(400);
  await page.locator('#gfx-flowers').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const text = await page.locator('#gfx-flowers + .s-value').innerText();
  await domTap('#settings button[aria-label="Close settings"]');
  await wait(2000);
  return text;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  // A sunny meadow-ish spot of each area in turn until one has flowers or plants near the camera.
  const centres = await page.evaluate(() => window.__tree.forest.areas.map((a) => a.t.Centre));
  let c1 = await counts();
  for (const [x, z] of [...centres, [300, 300]]) {
    await putSpirit(x, z);
    for (let i = 0; i < 20; i++) {
      await wait(500);
      c1 = await counts();
      if (c1.Flowers + c1.Plants > 20) break;
    }
    if (c1.Flowers + c1.Plants > 20) break;
  }
  await wait(1500);
  c1 = await counts();
  console.log('100%', JSON.stringify(c1));
  if (!(c1.Flowers + c1.Plants > 0)) problems.push(`no flowers or plants at 100%: ${JSON.stringify(c1)}`);
  await shot('fl-100');
  const t5 = await setFlowers(0.5);
  const c5 = await counts();
  console.log('50%', t5, JSON.stringify(c5));
  const all1 = c1.Flowers + c1.Plants, all5 = c5.Flowers + c5.Plants;
  if (t5 !== '50%' || !(all5 < all1 * 0.7 && all5 > all1 * 0.3) || c5.Grass !== c1.Grass) problems.push(`50%: ${t5} ${JSON.stringify(c5)} vs ${JSON.stringify(c1)}`);
  await shot('fl-50');
  const t0 = await setFlowers(0);
  const c0 = await counts();
  console.log('0%', t0, JSON.stringify(c0));
  if (t0 !== '0%' || c0.Flowers + c0.Plants !== 0) problems.push(`0%: ${t0} ${JSON.stringify(c0)}`);
  await shot('fl-0');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics?.flowers);
  if (saved !== 0) problems.push(`flowers saved as ${saved}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('flowers e2e OK');
