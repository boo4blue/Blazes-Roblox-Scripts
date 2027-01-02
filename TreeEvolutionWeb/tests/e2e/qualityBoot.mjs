// Starts the game at every quality (Low, Medium, High) with "Bloom & colour grade" on, rebuilds the screen-effect
// chain once, and fails on any console error. Fast guard against a start crash on one quality only (2026-12-20:
// the depth-of-field change broke Medium / Low while High worked). npm run build first. Writes
// tests/e2e/shots/qb-<quality>.png; exits 1 on any problem.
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
try {
  for (const quality of ['low', 'medium', 'high']) {
    const context = await browser.newContext({ viewport: { width: 869, height: 411 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const tag = (msg) => problems.push(`${quality}: ${msg}`);
    page.on('console', (m) => {
      if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
      if (m.type() === 'error' || m.type() === 'warning') tag(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => tag(`pageerror: ${e.message}`));
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.evaluate(({ k, q }) => localStorage.setItem(k, JSON.stringify({ quality: q })), { k: SETTINGS_KEY, q: quality });
      await page.reload();
      await page.getByText('Tap to start').waitFor({ timeout: 60000 });
      await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
      await page.getByText('Tap to start').click();
      await page.waitForTimeout(3000);
      // Rebuild the screen-effect chain (the start crash was in its constructor).
      await page.evaluate(() => { window.__tree.gfx.setPostFx(false); window.__tree.gfx.setPostFx(true); });
      await page.waitForTimeout(1500);
      const state = await page.evaluate(() => {
        const gfx = window.__tree.gfx;
        return { quality: gfx.quality, bloom: gfx.bloomOn, dof: gfx.dofOn, frames: window.__tree.renderer?.info?.render?.frame ?? null };
      });
      console.log(quality, JSON.stringify(state));
      if (state.quality !== quality) tag(`started at ${state.quality}`);
      if (!state.bloom) tag('bloom & colour grade did not come back on');
      if (state.dof !== (quality === 'high')) tag(`depth of field ${state.dof ? 'on' : 'off'} (High only)`);
      await page.screenshot({ path: join(out, `qb-${quality}.png`) });
      console.log(`saved qb-${quality}.png`);
    } catch (e) {
      tag(`exception: ${e.message}`);
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
if (problems.length > 0) {
  console.log('PROBLEMS:');
  for (const p of problems) console.log(p);
  process.exit(1);
}
console.log('quality boot OK');
