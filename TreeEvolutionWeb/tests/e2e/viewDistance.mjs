// Headless check of Graphics → "View distance" (npm run build first): Medium starts at 560 m (camera far 840 m);
// 60% → 336 m, 150% → 840 m for the fog, terrain reach and far plane, live; the value is saved and used after a
// reload. Writes tests/e2e/shots/vd*.png.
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
const view = () => page.evaluate(() => { const g = window.__tree; return { far: Math.round(g.camera.far), fog: Math.round(g.scene.fog.far), terrain: g.forest.terrain.view }; });
const domTap = (sel) => page.locator(sel).first().evaluate((b) => {
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
});
const setView = async (v) => {
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await domTap('#settings .st-tabs button[data-tab="graphics"]');
  await wait(400);
  await page.locator('#gfx-view').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const text = await page.locator('#gfx-view + .s-value').innerText();
  await domTap('#settings button[aria-label="Close settings"]');
  await wait(2500);
  return text;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => { const r = window.__tree.rig; r.restore({ yaw: r.state.yaw, pitch: 5, mode: 'canopy' }); });
  await wait(2000);
  const v1 = await view();
  console.log('100%', JSON.stringify(v1));
  if (v1.fog !== 560 || v1.far !== 840 || v1.terrain !== 560) problems.push(`medium default view: ${JSON.stringify(v1)}`);
  await shot('vd-100');
  for (const [v, want] of [[0.6, 336], [1.5, 840]]) {
    const t = await setView(v);
    const r = await view();
    console.log(t, JSON.stringify(r));
    if (t !== `${Math.round(v * 100)}%` || r.fog !== want || r.terrain !== want || r.far !== Math.round(want * 1.5)) problems.push(`${t}: ${JSON.stringify(r)} want ${want}`);
    await shot(`vd-${Math.round(v * 100)}`);
  }
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics?.viewDistance);
  if (saved !== 1.5) problems.push(`viewDistance saved as ${saved}`);
  // Reload: the saved distance is used from the start.
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(5000);
  const v2 = await view();
  console.log('after reload', JSON.stringify(v2));
  if (v2.fog !== 840 || v2.terrain !== 840) problems.push(`after reload: ${JSON.stringify(v2)}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('view distance e2e OK');
