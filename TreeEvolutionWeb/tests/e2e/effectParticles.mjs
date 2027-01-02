// Headless check of Graphics → "Effect particles" (npm run build first): the largest effect recipe spawns a quarter of
// its particles at 25%, and the value is saved. Writes tests/e2e/shots/fxp*.png.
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
const domTap = (sel) => page.locator(sel).first().evaluate((b) => {
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
});
const burst = () => page.evaluate(() => {
  const g = window.__tree;
  const names = Object.keys(g.particles.t.Recipes);
  const name = names.reduce((m, n) => (g.particles.t.Recipes[n].Count > g.particles.t.Recipes[m].Count ? n : m), names[0]);
  const p = g.rig.focus ?? { x: 0, y: 1, z: 0 };
  return { name, n: g.particles.emit(name, p.x ?? 0, (p.y ?? 0) + 1.5, p.z ?? 0) };
});
const setFx = async (v) => {
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await domTap('#settings .st-tabs button[data-tab="graphics"]');
  await wait(400);
  await page.locator('#gfx-effects').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const text = await page.locator('#gfx-effects + .s-value').innerText();
  await domTap('#settings button[aria-label="Close settings"]');
  await wait(1500);
  return text;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await wait(3000); // let earlier bursts die so the pool has room
  const b1 = await burst();
  console.log('100%', JSON.stringify(b1));
  await wait(150);
  await shot('fxp-100');
  await wait(4000);
  const t = await setFx(0.25);
  await wait(3000);
  const b2 = await burst();
  console.log(t, JSON.stringify(b2));
  await wait(150);
  await shot('fxp-25');
  if (!(b1.n >= 8)) problems.push(`100% burst too small to compare: ${JSON.stringify(b1)}`);
  if (t !== '25%' || Math.abs(b2.n - Math.round(b1.n * 0.25)) > 1) problems.push(`25%: ${t} ${JSON.stringify(b2)} vs ${JSON.stringify(b1)}`);
  const lo = await page.evaluate(() => { const s = document.querySelector('#gfx-effects'); return s ? s.min : null; });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics?.effects);
  if (saved !== 0.25) problems.push(`effects saved as ${saved}`);
  console.log('slider min', lo);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('effect particles e2e OK');
