// Headless check of the evolution screen (Advanced Tree Evolution part 5; npm run build first): Tree Status ›
// Evolution is a summary with "Open Evolution"; the screen opens full-screen with time slowed and a 3D preview
// that spins on its own, turns when dragged and zooms with the wheel; closing frees the preview. A Tier 1
// breakthrough opens it on the species pick; tapping a row tries it on (numbers "now → with it", buttresses /
// thorns in the preview) without buying; "Current tree" goes back; Evolve buys, closes the screen and the
// transformation plays; the reopened preview shows the new tree. Writes tests/e2e/shots/ev*.png;
// exits 1 on any problem.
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
const start = async (p) => {
  await p.getByText('Tap to start').waitFor({ timeout: 60000 });
  await p.touchscreen.tap(400, 300);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__tree.debugQuestPopupClear());
};
const url = `http://127.0.0.1:${server.address().port}/`;

const F = () => page.evaluate(() => window.__tree.debugForm());
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;


const E = (cmd) => page.evaluate((c) => window.__tree.debugEvolutionScreen(c), cmd);
const canvasBox = async () => {
  const b = await page.locator('#evo-screen .evo-canvas').boundingBox();
  if (!b) throw new Error('no preview canvas');
  return b;
};

try {
  await page.goto(url);
  await start(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await start(page);

  // Tree Status › Evolution is a summary with an Open Evolution button.
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="evolution"]');
  await wait(400);
  const summary = await page.locator('#evolution-summary').innerText();
  console.log(`summary: ${summary.replace(/\n/g, ' | ')}`);
  if (!/None yet/.test(summary) || !/Height 1\.40 m/.test(summary)) problems.push(`summary wrong: ${summary}`);
  await shot('ev1-summary');
  await tapSel('#open-evolution');
  await wait(1500);
  let e = await E();
  console.log(`opened: ${JSON.stringify(e)}`);
  if (!e.open || !e.slowed || !(e.timeScale < 0.5)) problems.push(`screen not open / time not slowed: ${JSON.stringify(e)}`);
  if (await page.locator('#status.open').count()) problems.push('Tree Status still open');
  if (!/your tree now/.test(e.title) || !/Height 1\.40 m/.test(e.numbers)) problems.push(`current tree text wrong: ${e.title} / ${e.numbers}`);
  if (!(e.heightM > 1.2 && e.heightM < 1.6)) problems.push(`preview tree height wrong: ${e.heightM}`);
  await shot('ev2-open-sapling');

  // Auto-spin, then a drag turns it and pauses the spin.
  const y0 = e.yaw;
  await wait(1500);
  e = await E();
  if (!(e.yaw > y0 + 0.1) || !e.spinning) problems.push(`no auto-spin: ${y0} -> ${e.yaw}`);
  const b = await canvasBox();
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const yawBefore = e.yaw;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(cx + i * 12, cy + i * 3);
  e = await E();
  await page.mouse.up();
  console.log(`drag: yaw ${yawBefore.toFixed(3)} -> ${e.yaw.toFixed(3)}, pitch ${e.pitch.toFixed(3)}, spinning ${e.spinning}`);
  if (!(e.yaw < yawBefore - 0.3)) problems.push(`drag did not turn it: ${yawBefore} -> ${e.yaw}`);
  if (e.spinning) problems.push('still spinning while dragged');
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, 300);
  await wait(200);
  e = await E();
  if (!(e.zoom > 1)) problems.push(`wheel did not zoom out: ${e.zoom}`);
  await page.mouse.wheel(0, -300);
  await tapSel('button[aria-label="Close evolution"]');
  await wait(600);
  e = await E();
  if (e.open || e.slowed || (await page.locator('.evo-canvas').count())) problems.push(`close left something behind: ${JSON.stringify(e)}`);

  // Tier 1 breakthrough opens the screen on the species pick; tapping a row tries it on.
  await page.evaluate(() => {
    const t = window.__tree;
    t.evolution.add(100, 'quest');
    t.debugQuestEvent({ type: 'grow', kind: 'root', metres: 30 }); // reveals the Worldroot path
    t.materials.add('AncientSeed', 1);
  });
  await wait(3500);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#breakthrough');
  await wait(1200);
  e = await E();
  if (!e.open) problems.push('breakthrough did not open the evolution screen');
  if (!/Height 2\.24 m/.test(e.numbers)) problems.push(`Tier 1 numbers wrong: ${e.numbers}`);
  const row = page.locator('#evolution-tab [data-species="worldroot"]');
  await row.scrollIntoViewIfNeeded();
  const rb = await row.boundingBox();
  await page.touchscreen.tap(rb.x + 40, rb.y + rb.height / 2); // the icon, not the Evolve button
  await wait(1200);
  e = await E();
  console.log(`try worldroot: ${JSON.stringify(e)}`);
  if (!/Previewing: Worldroot/.test(e.title)) problems.push(`title wrong: ${e.title}`);
  if (!/Height 2\.24 → 2\.13 m/.test(e.numbers) || !/Roots \d+ → \d+/.test(e.numbers) || !/Size storage \+10/.test(e.numbers)) problems.push(`numbers wrong: ${e.numbers}`);
  if (e.addons.buttresses !== 5) problems.push(`no buttresses in the preview: ${JSON.stringify(e.addons)}`);
  if (!(await row.evaluate((r) => r.classList.contains('previewing')))) problems.push('tried-on row not marked');
  if ((await page.evaluate(() => window.__tree.debugSpecies().picks)).length) problems.push('trying on bought it');
  await shot('ev3-try-worldroot');
  const thorn = page.locator('#evolution-tab [data-species="thornfang"]');
  await thorn.scrollIntoViewIfNeeded();
  const tb = await thorn.boundingBox();
  await page.touchscreen.tap(tb.x + 40, tb.y + tb.height / 2);
  await wait(1200);
  e = await E();
  if (!(e.addons.thorns > 0)) problems.push(`no thorns in the Thornfang preview: ${JSON.stringify(e.addons)}`);
  await shot('ev4-try-thornfang');
  await tapSel('#evo-current');
  await wait(800);
  e = await E();
  if (e.candidate !== null || Object.keys(e.addons).length || !/your tree now/.test(e.title)) problems.push(`Current tree did not go back: ${JSON.stringify(e)}`);

  // Evolve buys it, closes the screen and the transformation plays.
  await row.scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-species="worldroot"] .st-buy');
  await wait(900);
  e = await E();
  const f = await page.evaluate(() => window.__tree.debugForm());
  if (e.open || (await page.locator('.evo-canvas').count())) problems.push('Evolve did not close the screen');
  if (f.phase !== 'playing' || !f.cinematicShown) problems.push(`transformation did not play: ${f.phase}`);
  await shot('ev5-transform');
  await tapSel('#cinematic-skip');
  await wait(600);

  // Reopen: the preview shows the new tree.
  await E({ open: true });
  await wait(1500);
  e = await E();
  if (e.addons.buttresses !== 5 || !/Roots 12/.test(e.numbers)) problems.push(`reopened preview / summary wrong: ${JSON.stringify(e)}`);
  await shot('ev6-reopened');
  await E({ open: false });
  await wait(400);

} catch (err) {
  problems.push(`exception: ${err.stack ?? err}`);
}

await browser.close();
server.close();
if (problems.length) {
  console.log(`PROBLEMS (${problems.length}):\n - ${problems.join('\n - ')}`);
  process.exit(1);
}
console.log('evolution screen OK');
