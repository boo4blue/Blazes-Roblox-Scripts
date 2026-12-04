// Quick headless check of the Evolution upgrade list and the Taproot button (npm run build first).
// Writes tests/e2e/shots/u*.png; exits 1 on any problem.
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

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  await page.evaluate(() => window.__tree.evolution.add(100, 'quest'));
  await wait(3500);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="upgrades"]');
  await wait(400);
  const ids = ['wild_boughs', 'hungry_roots', 'taproot', 'regrowth', 'ironbark'];
  for (const id of ids) if ((await page.locator(`[data-upgrade="${id}"]`).count()) === 0) problems.push(`no row for ${id}`);
  await shot('u1-upgrades');
  for (const id of ids) {
    await page.locator(`[data-upgrade="${id}"]`).scrollIntoViewIfNeeded();
    await tapSel(`[data-upgrade="${id}"]`);
    await wait(300);
  }
  await tapSel('[data-upgrade="ironbark"]'); // level 2: unlimited, costs x1.6
  await wait(300);
  const lv = await page.evaluate((list) => list.map((id) => window.__tree.upgrades.level(id)), ids);
  if (lv.join() !== '1,1,1,1,2') problems.push(`levels after buying: ${lv}`);
  await page.locator('[data-upgrade="taproot"]').scrollIntoViewIfNeeded();
  await shot('u2-upgrades-bought');
  await tapSel('button[aria-label="Close status"]');
  await wait(500);

  const g = await page.evaluate(() => window.__tree.debugGrowth());
  const root = g.limbs.find((l) => l.kind === 'root');
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${root.id}"]`);
  await wait(900);
  if ((await page.locator('#limbcard [data-action="taproot"]').count()) === 0) problems.push('no Make Taproot on a root card');
  await shot('u3-root-card');
  await tapSel('#limbcard [data-action="taproot"]');
  await wait(700);
  const body = await page.locator('#limbcard').innerText();
  if (!/Taproot · [\d.]+ m deep/.test(body)) problems.push(`card has no Taproot line: ${body.replace(/\n/g, ' | ')}`);
  if (!/Tips \d+ \/ \d+|Inspect/.test(body)) problems.push('card body missing');
  await shot('u4-taproot');
  const saved = await page.evaluate(() => {
    window.__tree.save?.();
    return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.includes('tree')) ?? '') ?? '{}').growth?.taproot;
  });
  console.log(`saved taproot id: ${saved} (root ${root.id})`);

  // Verdant Aura: buy 2 levels, the ring shows around the trunk, Mana regen rises, wild creatures slow inside.
  await tapSel('#limbcard button[aria-label="Close"]');
  await wait(500);
  const manaBefore = await page.evaluate(() => window.__tree.resources.regenPerSecond('Mana'));
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="upgrades"]');
  await wait(400);
  for (let i = 0; i < 2; i++) {
    await page.locator('[data-upgrade="verdant_aura"]').scrollIntoViewIfNeeded();
    await tapSel('[data-upgrade="verdant_aura"]');
    await wait(300);
  }
  await shot('u5-aura-row');
  await tapSel('button[aria-label="Close status"]');
  await wait(800);
  const aura = await page.evaluate(() => {
    const t = window.__tree;
    const tr = t.forest.sapling.trunk;
    const wild = t.forest.interactables.find((it) => it.isCreatureForm() && !t.bonds.isFriendly(it));
    return {
      radius: t.aura.radius(),
      ring: t.auraRing.group.visible,
      mana: t.resources.regenPerSecond('Mana'),
      slow: wild ? t.aura.speedFactor(tr[0] + 1, tr[2], wild) : null,
    };
  });
  console.log(`aura: ${JSON.stringify(aura)} (Mana regen before ${manaBefore})`);
  if (!(aura.radius > 3.9 && aura.ring)) problems.push(`aura ring not up: ${JSON.stringify(aura)}`);
  if (!(aura.mana > manaBefore * 1.15)) problems.push(`aura did not raise Mana regen: ${manaBefore} -> ${aura.mana}`);
  if (aura.slow !== null && Math.abs(aura.slow - 0.8) > 1e-6) problems.push(`wild creature speed inside aura ${aura.slow}, expected 0.8`);
  // Look down at the trunk from above so the ring is in view.
  await page.evaluate(() => window.__tree.rig.restore({ yaw: window.__tree.rig.state.yaw, pitch: -60, mode: 'canopy' }));
  await wait(1500);
  await shot('u6-aura-ring');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('u-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('upgrades e2e OK');
