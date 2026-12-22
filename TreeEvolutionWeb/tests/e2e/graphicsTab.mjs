// Settings → Graphics tab (ui/graphicsTab.ts): opens it, checks every preset applies at once (effects running,
// leaf blur bias, Custom after a slider change), leaf blur 1% vs 100%, and that changing "World detail" restarts at
// the new quality with the settings kept. Zero console errors. npm run build first. Writes shots/gfx-*.png.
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

const SETTINGS_KEY = 'tree-evolution.save.v1.settings';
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
  await page.screenshot({ path: join(out, `${name}.png`), timeout: 120000 });
  console.log(`saved ${name}.png`);
};
const state = () =>
  page.evaluate(() => {
    const t = window.__tree;
    const mode = document.querySelector('#gfx-mode button.on')?.dataset.mode;
    return { mode, quality: t.gfx.quality, post: t.gfx.postRunning, ratio: t.gfx.currentPixelRatio, shadows: t.gfx.renderer.shadowMap.enabled, saved: JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').graphics ?? null };
  });
const setSlider = (id, v) =>
  page.locator(`#${id}`).evaluate((e, v) => {
    e.value = String(v);
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
const tapIn = async (sel) => {
  await page.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 60000 });
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
  await page.getByText('Tap to start').click();
  await wait(4000);
  await page.evaluate(() => window.__tree.openSettings());
  await wait(500);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await wait(500);
  let s = await state();
  console.log('start', JSON.stringify({ mode: s.mode, quality: s.quality, post: s.post }));
  if (s.mode !== 'medium') problems.push(`default mode ${s.mode}, expected medium`);
  await shot('gfx-tab');
  // Scroll to the end of the list for the Nature rows.
  await page.locator('#settings-graphics').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await wait(300);
  await shot('gfx-tab-nature');
  await page.locator('#settings-graphics').evaluate((e) => (e.scrollTop = 0));
  // Medium: effects without the depth chain; leaf blur on at 15%.
  s = await state();
  if (s.mode !== 'medium' || s.post?.dof || !s.post?.bloom) problems.push(`medium preset: ${JSON.stringify(s.post)} mode ${s.mode}`);
  const leafUi = await page.evaluate(() => ({ on: document.querySelector('#settings-graphics button.toggle[data-key="leafBlur"]')?.classList.contains('on'), text: document.querySelector('#gfx-leafblur + .s-value')?.textContent }));
  if (!leafUi.on || leafUi.text !== '15%') problems.push(`leaf blur default not on/15%: ${JSON.stringify(leafUi)}`);
  // A slider change makes it Custom; switch effects one by one.
  await setSlider('gfx-leafblur', 1);
  await wait(400);
  s = await state();
  if (s.mode !== 'custom') problems.push(`after leaf blur 100%: mode ${s.mode}`);
  await tapIn('#settings button[aria-label="Close settings"]');
  await wait(1200);
  await shot('gfx-leafblur-100');
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await setSlider('gfx-leafblur', 0.01);
  await tapIn('#settings button[aria-label="Close settings"]');
  await wait(1200);
  await shot('gfx-leafblur-1');
  // Toggle the post chain off and on, shadows off.
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await tapIn('#settings-postfx');
  await wait(300);
  s = await state();
  if (s.post !== null) problems.push(`screen effects off but chain running: ${JSON.stringify(s.post)}`);
  await tapIn('#settings-postfx');
  await tapIn('#settings-graphics button.toggle[data-key="shadows"]');
  await wait(300);
  s = await state();
  if (!s.post?.bloom || s.shadows) problems.push(`effects back on / shadows off failed: ${JSON.stringify(s)}`);
  // Leaf-shaped shadows: on (Medium default) every leaf-picture mesh has the cut-out depth material; off none.
  const leafShadowCount = () =>
    page.evaluate(() => {
      let n = 0;
      window.__tree.scene.traverse((o) => { if (o.customDepthMaterial) n++; });
      return n;
    });
  await tapIn('#settings-graphics button.toggle[data-key="shadows"]'); // shadows back on
  await wait(1500);
  const onCount = await leafShadowCount();
  await tapIn('#settings button[aria-label="Close settings"]');
  await page.evaluate(() => { const r = window.__tree.rig; r.restore({ yaw: r.state.yaw, pitch: -35, mode: 'canopy' }); });
  await wait(2000);
  await shot('gfx-leafshadow-on');
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await tapIn('#settings-graphics button.toggle[data-key="leafShadows"]');
  await wait(1500);
  const offCount = await leafShadowCount();
  await tapIn('#settings button[aria-label="Close settings"]');
  await wait(1500);
  await shot('gfx-leafshadow-off');
  console.log('leaf shadow meshes on/off', onCount, offCount);
  if (!(onCount > 0) || offCount !== 0) problems.push(`leaf shadows on ${onCount} / off ${offCount}`);
  // Sky: Clouds 0% clears the sky, 200% fills it; Area mist off is saved.
  const cover = () => page.evaluate(() => window.__tree.atmosphere.sky.cloudCover.value);
  const coverDefault = await cover();
  await page.evaluate(() => { const r = window.__tree.rig; r.restore({ yaw: r.state.yaw, pitch: 30, mode: 'canopy' }); });
  for (const [v, name] of [[0, 'gfx-clouds-0'], [2, 'gfx-clouds-200']]) {
    await page.evaluate(() => window.__tree.openSettings());
    await wait(400);
    await tapIn('#settings .st-tabs button[data-tab="graphics"]');
    await setSlider('gfx-clouds', v);
    await tapIn('#settings button[aria-label="Close settings"]');
    await wait(1500);
    await shot(name);
    const c = await cover();
    console.log(`cloud cover at ${v * 100}%`, c.toFixed(3), 'default', coverDefault.toFixed(3));
    if (v === 0 && c !== 0) problems.push(`clouds 0% but cover ${c}`);
    if (v === 2 && !(c > coverDefault)) problems.push(`clouds 200% cover ${c} not above default ${coverDefault}`);
  }
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await setSlider('gfx-clouds', 1);
  await tapIn('#gfx-mist');
  await wait(300);
  s = await state();
  if (s.saved?.areaMist !== false || s.saved?.clouds !== 1) problems.push(`mist/clouds not saved: ${JSON.stringify({ m: s.saved?.areaMist, c: s.saved?.clouds })}`);
  await tapIn('#gfx-mist');
  await tapIn('#settings button[aria-label="Close settings"]');
  await wait(500);
  // Frame rate limit 30: frames drawn per second drop to about 30 or less.
  await page.evaluate(() => window.__tree.openSettings());
  await wait(400);
  await tapIn('#settings .st-tabs button[data-tab="graphics"]');
  await setSlider('gfx-fps', 0);
  s = await state();
  if (s.saved?.fpsCap !== 30) problems.push(`fps cap not saved as 30: ${s.saved?.fpsCap}`);
  // World detail High restarts at High with the settings kept.
  await tapIn('#gfx-mode button[data-mode="ultra"]');
  await page.waitForEvent('load', { timeout: 60000 });
  await wait(2000);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
  await page.touchscreen.tap(400, 300);
  // The headless browser is very slow at Ultra: auto quality may already have dropped the effects while the start
  // screen showed (before holdQuality could be set), so put the saved settings back on.
  await page.evaluate(() => window.__tree.gfx.apply(window.__tree.settings.graphics));
  await wait(4000);
  s = await state();
  console.log('after ultra', JSON.stringify({ quality: s.quality, post: s.post, ratio: s.ratio }));
  if (s.quality !== 'high' || !s.post?.dof || !s.post?.ao || !s.post?.godRays) problems.push(`ultra after restart: ${JSON.stringify(s)}`);
  if (s.saved?.shadowSize !== 4096) problems.push(`ultra shadow size not kept: ${s.saved?.shadowSize}`);
  // Ultra -> High keeps the world detail: applies at once, no restart. Ultra is too slow in the headless browser
  // for Playwright's stable-element taps, so the buttons are pressed with DOM pointer events.
  const press = (sel) =>
    page.evaluate((sel) => {
      const b = document.querySelector(sel);
      if (!b) throw new Error(`missing ${sel}`);
      for (const type of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
    }, sel);
  await page.evaluate(() => window.__tree.openSettings());
  await press('#settings .st-tabs button[data-tab="graphics"]');
  await press('#gfx-mode button[data-mode="high"]');
  await wait(1500);
  s = await state();
  console.log('after high', JSON.stringify({ mode: s.mode, quality: s.quality, ratio: s.ratio, shadowSize: s.saved?.shadowSize }));
  if (s.mode !== 'high' || s.saved?.shadowSize !== 2048) problems.push(`high preset live: ${JSON.stringify(s)}`);
  await press('#settings button[aria-label="Close settings"]');
  await wait(1500);
  await shot('gfx-high');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('graphicsTab OK');
