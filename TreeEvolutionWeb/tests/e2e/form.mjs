// Headless check of the tree's physical transformation (Advanced Tree Evolution part 4; npm run build first):
// a Tier 1 Worldroot pick (Evolve closes the evolution screen, part 5), then the tree grows into a bigger, buttressed
// form while the camera orbits (caption with numbers, Skip); roots / branches start on the new trunk; storage
// rises; the camera frames the bigger tree; Tier 2 + a look-changing mutation plays again and Skip ends it at
// once; the evolution glow (visual queue 11) climbs the tree while it grows; a reload rebuilds the same form with no cinematic. Writes tests/e2e/shots/fo*.png; exits 1 on any problem.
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

try {
  await page.goto(url);
  await start(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await start(page);
  let f = await F();
  console.log(`sapling: ${JSON.stringify(f.form)} cam ${f.cameraScale}`);
  if (!near(f.form.heightCm, 140) || f.form.addons.length || f.formStorage !== 0) problems.push(`Tier 0 form wrong: ${JSON.stringify(f)}`);
  await shot('fo1-sapling');
  const capBefore = f.capacity;

  await page.evaluate(() => {
    const t = window.__tree;
    t.evolution.add(100, 'quest');
    t.debugQuestEvent({ type: 'grow', kind: 'root', metres: 30 }); // reveals the Worldroot path
    t.materials.add('AncientSeed', 1);
  });
  await wait(3500); // reveal toasts
  await tapSel('#clock');
  await wait(600);
  await tapSel('#breakthrough');
  await wait(800);
  f = await F();
  if (f.phase !== 'waiting' || f.cinematicShown) problems.push(`cinematic should wait while the evolution screen is open: ${f.phase}`);
  await page.locator('#evolution-tab [data-species="worldroot"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-species="worldroot"] .st-buy'); // Evolve closes the screen
  await wait(900);
  f = await F();
  const cap = await page.evaluate(() => document.getElementById('cinematic').innerText.replace(/\n/g, ' | '));
  console.log(`playing: ${f.phase} grow crownY ${f.crownY.toFixed(2)} · caption: ${cap}`);
  if (f.phase !== 'playing' || !f.cinematicShown || !f.inCinematic) problems.push(`cinematic did not start: ${JSON.stringify(f)}`);
  if (!/Worldroot Tree/.test(cap) || !/Height 1\.4 → 2\.1 m/.test(cap) || !/Storage \+10/.test(cap) || !/Skip/.test(cap)) problems.push(`caption wrong: ${cap}`);
  await shot('fo2-growing');
  const glow = await page.evaluate(() => { const g = window.__tree.evoGlow; return { playing: g.playing, visible: g.points.visible, parent: g.points.parent === window.__tree.forest.sapling.group }; });
  console.log(`evolution glow: ${JSON.stringify(glow)}`);
  if (!glow.playing || !glow.visible || !glow.parent) problems.push(`evolution glow not playing on the tree: ${JSON.stringify(glow)}`);
  await wait(1700);
  await shot('fo3-orbit');
  await wait(2600);
  f = await F();
  console.log(`worldroot: ${JSON.stringify(f)}`);
  if (f.phase !== 'idle' || f.cinematicShown) problems.push(`cinematic did not end: ${f.phase}`);
  if (await page.evaluate(() => window.__tree.evoGlow.playing)) problems.push('evolution glow still playing after the cinematic');
  const r = f.form.trunkRadiusCm / 100;
  if (!near(f.form.heightCm, 140 * 1.6 * 0.95, 0.01) || f.addonCounts.buttresses !== 5) problems.push(`Worldroot form wrong: ${JSON.stringify(f.form)} ${JSON.stringify(f.addonCounts)}`);
  for (const l of f.trunkLimbs) if (!near(l.out, r * (l.kind === 'root' ? 1.1 : 0.6), 1e-3)) problems.push(`${l.kind} not on the trunk surface: ${l.out} vs r ${r}`);
  if (!f.trunkLimbs.some((l) => l.kind === 'branch' && near(l.up, 1.0 * f.form.heightScale, 2e-3))) problems.push(`top branch not raised: ${JSON.stringify(f.trunkLimbs)}`);
  if (!near(f.capacity - capBefore, 25 + 10 + 30, 1e-6)) problems.push(`storage should rise by 25 (Tier 1) + 10 (size) + 30 (Worldroot): ${capBefore} -> ${f.capacity}`);
  if (!(f.cameraScale > 1.3)) problems.push(`camera did not scale with the tree: ${f.cameraScale}`);
  await shot('fo4-worldroot-eye');
  await tapSel('button[aria-label="Toggle canopy view"]');
  await wait(1500);
  await shot('fo5-worldroot-canopy');
  await tapSel('button[aria-label="Toggle canopy view"]');
  await wait(800);

  // Tier 2: Pillar Trunk (Take keeps the screen open), then Worldroot Colossus (Evolve closes it), then Skip.
  await page.evaluate(() => {
    const t = window.__tree;
    t.rank.restore({ tier: 1, skills: [], choosing: false });
    t.debugQuestEvent({ type: 'grow', kind: 'root', metres: 120 }); // discovers Pillar Trunk
    t.materials.add('AncientSeed', 4);
  });
  await wait(3500);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="status"]');
  await wait(300);
  await tapSel('#breakthrough');
  await wait(800);
  await page.locator('#evolution-tab [data-view="mutations"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-view="mutations"]');
  await wait(400);
  await page.locator('#mutation-list [data-mutation="pillar_trunk"]').scrollIntoViewIfNeeded();
  await tapSel('#mutation-list [data-mutation="pillar_trunk"] .st-buy');
  await wait(500);
  const owned = await page.evaluate(() => window.__tree.debugMutations().owned);
  if (owned.join() !== 'pillar_trunk') problems.push(`Pillar Trunk not taken: ${owned}`);
  if (!(await page.locator('#evo-screen.open').count())) problems.push('Take closed the evolution screen');
  if ((await F()).phase !== 'waiting') problems.push('cinematic did not wait for the open screen');
  await page.locator('#evolution-tab [data-view="species"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-view="species"]');
  await wait(400);
  await page.locator('#evolution-tab [data-species="colossus"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-species="colossus"] .st-buy');
  await wait(700);
  f = await F();
  if (f.phase !== 'playing') problems.push(`Tier 2 cinematic did not start: ${f.phase}`);
  await shot('fo6-tier2-growing');
  await tapSel('#cinematic-skip');
  await wait(1200);
  f = await F();
  console.log(`tier 2 after skip: ${JSON.stringify(f)}`);
  if (f.phase !== 'idle' || f.cinematicShown) problems.push(`Skip did not end the cinematic: ${f.phase}`);
  const h2 = 140 * 2.4 * 0.95 * 1.12 * 1.1;
  if (!near(f.form.heightCm, h2, 0.05)) problems.push(`Tier 2 height ${f.form.heightCm} != ${h2}`);
  if (!(f.crownY > 2.5)) problems.push(`tree not at full size after Skip: crown ${f.crownY}`);
  if (!f.addonCounts.buttresses || f.addonCounts.buttresses !== 8) problems.push(`Colossus buttresses: ${JSON.stringify(f.addonCounts)}`);
  await shot('fo7-tier2-eye');
  await tapSel('button[aria-label="Toggle canopy view"]');
  await wait(1500);
  await shot('fo8-tier2-canopy');
  await page.evaluate(() => window.__tree.saveNow());
  await page.close();

  const p2 = await context.newPage();
  p2.on('console', (m) => {
    if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`reload ${m.type()}: ${m.text()}`);
  });
  await p2.goto(url);
  await start(p2);
  const back = await p2.evaluate(() => window.__tree.debugForm());
  console.log(`after reload: ${JSON.stringify(back)}`);
  if (back.phase !== 'idle' || back.cinematicShown) problems.push('reload played a cinematic');
  if (!near(back.form.heightCm, f.form.heightCm) || JSON.stringify(back.addonCounts) !== JSON.stringify(f.addonCounts)) problems.push('reload changed the form');
  const camTarget = 1 + (back.form.heightScale - 1) * 0.85; // CameraFollowsSize
  if (!near(back.cameraScale, camTarget, 1e-6)) problems.push(`camera not at the tree's size on load: ${back.cameraScale} vs ${camTarget}`);
  for (let i = 0; i < back.trunkLimbs.length; i++) if (!near(back.trunkLimbs[i].out, f.trunkLimbs[i].out, 1e-4) || !near(back.trunkLimbs[i].up, f.trunkLimbs[i].up, 1e-3)) problems.push(`limb ${i} moved on reload`);
  await p2.screenshot({ path: join(out, 'fo9-reload.png') });
  console.log('saved fo9-reload.png');
  await p2.close();
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('fo-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('form e2e OK');
