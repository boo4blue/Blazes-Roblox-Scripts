// Headless check of Graphics → "Fireflies & glow" (npm run build first): in Old Jaw Mire every glow-mote field
// follows the slider (100 / 50 / 0 %) and the value is saved. Writes tests/e2e/shots/gl*.png.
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
const domTap = (sel) => page.locator(sel).first().evaluate((b) => {
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
});
const glow = () => page.evaluate(() => {
  const mats = [];
  window.__tree.scene.traverse((o) => { if (o.isPoints && o.material.uniforms?.uAmount) mats.push(o.material.uniforms.uAmount.value); });
  return mats;
});
const setGlow = async (v) => {
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await domTap('#settings .st-tabs button[data-tab="graphics"]');
  await wait(400);
  await page.locator('#gfx-glow').evaluate((e, v) => { e.value = String(v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  const text = await page.locator('#gfx-glow + .s-value').innerText();
  await domTap('#settings button[aria-label="Close settings"]');
  await wait(1500);
  return text;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const mire = await page.evaluate(() => window.__tree.forest.areas.find((a) => /Mire/.test(a.t.Name)).t.Centre);
  await putSpirit(mire[0], mire[1]);
  await wait(6000);
  const g1 = await glow();
  console.log('100%', JSON.stringify(g1));
  if (g1.length < 3 || g1.some((v) => v !== 1)) problems.push(`glow fields at 100%: ${JSON.stringify(g1)}`);
  await shot('gl-100');
  const t5 = await setGlow(0.5);
  const g5 = await glow();
  console.log(t5, JSON.stringify(g5));
  if (t5 !== '50%' || g5.some((v) => v !== 0.5)) problems.push(`50%: ${t5} ${JSON.stringify(g5)}`);
  await shot('gl-50');
  const t0 = await setGlow(0);
  const g0 = await glow();
  console.log(t0, JSON.stringify(g0));
  if (t0 !== '0%' || g0.some((v) => v !== 0)) problems.push(`0%: ${t0} ${JSON.stringify(g0)}`);
  await shot('gl-0');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics?.glowMotes);
  if (saved !== 0) problems.push(`glowMotes saved as ${saved}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('glow motes e2e OK');
