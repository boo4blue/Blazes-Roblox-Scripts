// Headless check of Graphics → "Falling leaves" (npm run build first): in Old Jaw Mire the area's falling
// spores show at 100%, more at 200%, none at 0%, and the value is saved. Writes tests/e2e/shots/lf*.png.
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
const fall = () => page.evaluate(() => { const f = window.__tree.areaFall; return { visible: f.points.visible, show: f.u.uShow.value, scale: f.amountScale }; });
const domTap = (sel) => page.locator(sel).first().evaluate((b) => {
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
});
const setFall = async (v) => {
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await domTap('#settings .st-tabs button[data-tab="graphics"]');
  await wait(400);
  await page.locator('#gfx-leaffall').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const text = await page.locator('#gfx-leaffall + .s-value').innerText();
  await domTap('#settings button[aria-label="Close settings"]');
  await wait(1500);
  return text;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const mire = await page.evaluate(() => window.__tree.forest.areas.find((a) => a.t.Id === 'mire').t.Centre);
  await putSpirit(mire[0], mire[1]);
  let f1 = await fall();
  for (let i = 0; i < 60 && !f1.visible; i++) {
    await wait(500);
    f1 = await fall();
  }
  await wait(2000);
  f1 = await fall();
  console.log('100%', JSON.stringify(f1));
  if (!f1.visible || !(f1.show > 0)) problems.push(`no fall in the mire at 100%: ${JSON.stringify(f1)}`);
  await shot('lf-100');
  const t2 = await setFall(2);
  const f2 = await fall();
  console.log('200%', t2, JSON.stringify(f2));
  if (t2 !== '200%' || !(f2.show > f1.show) || f2.scale !== 2) problems.push(`200%: ${t2} ${JSON.stringify(f2)}`);
  await shot('lf-200');
  const t0 = await setFall(0);
  const f0 = await fall();
  console.log('0%', t0, JSON.stringify(f0));
  if (t0 !== '0%' || f0.visible) problems.push(`0%: ${t0} ${JSON.stringify(f0)}`);
  await shot('lf-0');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics?.leafFall);
  if (saved !== 0) problems.push(`leafFall saved as ${saved}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('leaf fall e2e OK');
