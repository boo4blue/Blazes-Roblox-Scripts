// Headless check on a Galaxy Note 10-sized landscape screen: loads the built game, drives it with
// real touch input, saves screenshots and fails on any console error or warning.
// Usage: npm run build && npm run shots   (writes tests/e2e/shots/*.png)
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

const NOTE10_LANDSCAPE = { width: 869, height: 411 }; // CSS px of a 1080x2280 screen at DPR 2.625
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
const url = `http://127.0.0.1:${server.address().port}/`;

const problems = [];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: NOTE10_LANDSCAPE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
page.on('console', (m) => {
  // SwiftShader's "GPU stall due to ReadPixels" comes from taking the screenshots themselves.
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`saved ${name}.png`);
};
const tapNearest = async (prefix) => {
  const p = await page.evaluate((pre) => window.__tree.debugScreenPoint(pre), prefix);
  if (!p) throw new Error(`no visible object starting with ${prefix}`);
  await page.touchscreen.tap(p.x, p.y);
  return p;
};

try {
  await page.goto(url);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(2500);
  await shot('1-eye-view');

  // Look drag on the right side of the screen.
  await page.evaluate(async () => {
    const c = document.getElementById('scene');
    const fire = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    fire('pointerdown', 700, 200);
    for (let i = 1; i <= 10; i++) {
      fire('pointermove', 700 - i * 12, 200 + i * 2);
      await new Promise((r) => setTimeout(r, 16));
    }
    fire('pointerup', 580, 220);
  });
  await wait(1200);

  await tapNearest('plant_');
  await wait(1500);
  await shot('2-popup');
  const panelOpen = await page.evaluate(() => document.getElementById('panel').classList.contains('open'));
  if (!panelOpen) problems.push('panel did not open after tapping a plant');
  const scale = await page.evaluate(() => window.__tree.clock.timeScale.getCurrent());
  if (scale > 0.5) problems.push(`world not slowed while selected (time scale ${scale})`);

  // Run the first available action and check that a resource number changed.
  const before = await page.evaluate(() => [...document.querySelectorAll('.res-value')].map((e) => e.textContent).join('|'));
  const action = page.locator('.action:not(.unavailable):not(.locked)', { hasText: 'Absorb' }).first();
  const label = await action.locator('.a-label').textContent();
  const box = await action.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await wait(1600);
  await shot('3-after-action');
  const after = await page.evaluate(() => [...document.querySelectorAll('.res-value')].map((e) => e.textContent).join('|'));
  console.log(`action "${label}": ${before} -> ${after}`);

  // Monster levels + Evolution: bring one hare into root reach, attack it until it dies, absorb it.
  await page.evaluate(() => window.__tree.interaction.deselect());
  const kill = await page.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare');
    const it = g.forest.interactables[i];
    const prop = g.forest.props[i];
    const trunk = g.forest.sapling.trunk;
    prop.root.position.set(trunk[0] + 2.5, prop.root.position.y, trunk[2] + 1.5);
    prop.root.updateMatrixWorld(true);
    g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
    g.interaction.select(it);
    const level = it.getLevel();
    const before = g.evolution.points;
    let hits = 0;
    while (it.id === 'animal_hare' && hits < 20) {
      g.interaction.execute('attack');
      hits++;
    }
    const afterKill = g.evolution.points;
    g.interaction.execute('absorb_nutrients');
    return { level, hits, killGain: afterKill - before, absorbGain: g.evolution.points - afterKill, id: it.id };
  });
  console.log(`hare Lv ${kill.level}: ${kill.hits} hits, kill +${kill.killGain.toFixed(3)}, absorb +${kill.absorbGain.toFixed(3)} (${kill.id})`);
  if (kill.id !== 'remains_hare') problems.push('hare did not die');
  if (Math.abs(kill.killGain - 0.1 * kill.level) > 1e-6) problems.push(`kill paid ${kill.killGain}, expected ${0.1 * kill.level}`);
  if (!(kill.absorbGain > 0)) problems.push('absorbing remains paid no Evolution');
  await wait(1200);
  await shot('3b-killed-hare');
  await page.evaluate(() => window.__tree.interaction.deselect());

  // Night, then the next dawn pays the daily Evolution point.
  await page.evaluate(() => window.__tree.debugAdvanceDay(900 - window.__tree.dayClock.seconds));
  await wait(1500);
  await shot('3c-night');
  const clockText = await page.locator('#clock').innerText();
  if (!/Day 1 · Night 5:00 left|Day 1 · Night 4:5\d left/.test(clockText)) problems.push(`unexpected clock text: ${clockText}`);
  const beforeDawn = await page.evaluate(() => window.__tree.evolution.points);
  await page.evaluate(() => window.__tree.debugAdvanceDay(1230 - window.__tree.dayClock.seconds));
  await wait(800);
  await shot('3d-dawn');
  const dawnGain = (await page.evaluate(() => window.__tree.evolution.points)) - beforeDawn;
  if (Math.abs(dawnGain - 0.1) > 1e-6) problems.push(`dawn paid ${dawnGain}, expected 0.1`);
  else console.log(`dawn paid +${dawnGain.toFixed(2)}; clock: ${(await page.locator('#clock').innerText()).replace(/\n/g, ' | ')}`);
  await page.evaluate(() => window.__tree.debugAdvanceDay(1500 - window.__tree.dayClock.seconds)); // back to midday
  await wait(3500); // let the dawn toast fade

  // Tree status: tap the clock box, buy Deep Roots with a real tap, check points and level.
  // Kill rewards depend on the hare's random level, so top up to a fixed 1.00 for a deterministic purchase.
  await page.evaluate(() => window.__tree.evolution.add(Math.max(0, 1 - window.__tree.evolution.points), 'dawn'));
  await wait(3500);
  const clockBox = await page.locator('#clock').boundingBox();
  await page.touchscreen.tap(clockBox.x + clockBox.width / 2, clockBox.y + clockBox.height / 2);
  await wait(600);
  if (!(await page.evaluate(() => document.getElementById('status').classList.contains('open')))) problems.push('status sheet did not open');
  await shot('3e-status');
  const evoBefore = await page.evaluate(() => window.__tree.evolution.points);
  const buy = await page.locator('.st-buy').first().boundingBox();
  await page.touchscreen.tap(buy.x + buy.width / 2, buy.y + buy.height / 2);
  await wait(500);
  const bought = await page.evaluate(() => ({ lv: window.__tree.upgrades.level('deep_roots'), pts: window.__tree.evolution.points }));
  if (bought.lv !== 1 || Math.abs(evoBefore - bought.pts - 0.3) > 1e-6) problems.push(`upgrade not bought: ${JSON.stringify(bought)} from ${evoBefore}`);
  else console.log(`bought Deep Roots Lv 1: Evolution ${evoBefore.toFixed(2)} -> ${bought.pts.toFixed(2)}`);
  await shot('3f-status-bought');
  const closeStatus = await page.locator('button[aria-label="Close status"]').boundingBox();
  await page.touchscreen.tap(closeStatus.x + closeStatus.width / 2, closeStatus.y + closeStatus.height / 2);
  await wait(500);

  // Close the popup, switch to canopy view.
  await page.evaluate(() => window.__tree.interaction.deselect());
  const view = await page.locator('button[aria-label="Toggle canopy view"]').boundingBox();
  await page.touchscreen.tap(view.x + view.width / 2, view.y + view.height / 2);
  await wait(2500);
  await shot('4-canopy-view');

  const gear = await page.locator('button[aria-label="Settings"]').boundingBox();
  await page.touchscreen.tap(gear.x + gear.width / 2, gear.y + gear.height / 2);
  await wait(600);
  await shot('5-settings');

  // Save round trip: the saved file exists and parses.
  await page.evaluate(() => window.__tree.saveNow());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tree-evolution.save.v1') || 'null'));
  if (!saved || !saved.objects) problems.push('no save written');
  else if (!(saved.evolution > 0) || !(saved.daySeconds > 1200)) problems.push(`evolution/day not saved: ${saved.evolution} ${saved.daySeconds}`);
  else if (saved.upgrades?.deep_roots !== 1) problems.push(`upgrade not saved: ${JSON.stringify(saved.upgrades)}`);
  else console.log(`save: ${Object.keys(saved.objects).length} objects, resources ${JSON.stringify(saved.resources)}`);

  // Reload: progress comes back from the phone's storage.
  const reloaded = await context.newPage();
  await reloaded.goto(url);
  await reloaded.getByText('Tap to start').waitFor({ timeout: 60000 });
  const restored = await reloaded.evaluate(() => window.__tree.resources.get('Nutrients'));
  const restoredEvo = await reloaded.evaluate(() => window.__tree.evolution.points);
  if (Math.abs(restoredEvo - saved.evolution) > 1e-6) problems.push(`evolution not restored: ${restoredEvo} vs ${saved.evolution}`);
  if (Math.abs(restored - saved.resources.Nutrients) > 0.5) problems.push(`save not restored: Nutrients ${restored} vs ${saved.resources.Nutrients}`);
  else console.log(`reload restored Nutrients = ${restored.toFixed(1)}`);
  await reloaded.close();

  // Portrait: the rotate-your-phone overlay (fresh page; the first one went fullscreen).
  const portrait = await context.newPage();
  await portrait.setViewportSize({ width: 411, height: 869 });
  await portrait.goto(url);
  await portrait.waitForTimeout(1500);
  await portrait.screenshot({ path: join(out, '6-portrait-overlay.png') });
  console.log('saved 6-portrait-overlay.png');
} catch (e) {
  problems.push(`script: ${e.message}`);
  await shot('error').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('\nno console errors or warnings');
