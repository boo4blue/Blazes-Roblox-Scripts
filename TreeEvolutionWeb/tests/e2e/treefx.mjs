// Quick headless check of the tree's effects: skills (Razor Leaves, Morning Mist, Drowse Spores), root /
// branch tip actions, root pulses and wrap vines (npm run build first). Writes tests/e2e/shots/t*.png;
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
const C = () => page.evaluate(() => ({ particles: window.__tree.particles.count, flights: window.__tree.treeFx.flightCount }));
const toast = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');

async function start() {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; window.__tree.fxTimeScale = 0.3; }); // keep quality; slow effects for photos
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
}

try {
  await start();
  await shot('t0-scene');

  // 1. Razor Leaves: leaves fly from the crown to the selected creature, then burst on it.
  const r1 = await page.evaluate(() => {
    const g = window.__tree;
    g.rank.restore({ tier: 1, skills: ['razor_leaves', 'morning_mist', 'drowse_spores'], choosing: false });
    g.resources.restore({ Mana: 100, NatureEnergy: 100 });
    const cam = g.camera;
    const d = new cam.position.constructor();
    cam.getWorldDirection(d);
    const len = Math.hypot(d.x, d.z);
    const x = cam.position.x + (d.x / len) * 7;
    const z = cam.position.z + (d.z / len) * 7;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
    const it = g.forest.interactables[i];
    it.setLevel(8); // survives the hit
    it.heal();
    g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z);
    g.interaction.select(it);
    g['useSkill']('razor_leaves');
    return { flights: g.treeFx.flightCount, particles: g.particles.count, toast: document.getElementById('toast')?.textContent ?? '' };
  });
  console.log(`razor: ${JSON.stringify(r1)}`);
  if (r1.flights !== 1 || !(r1.particles > 10)) problems.push(`razor leaves fx: ${JSON.stringify(r1)}`);
  await wait(250);
  await shot('t1-razor-flight');
  await page.waitForFunction(() => window.__tree.treeFx.flightCount === 0, null, { timeout: 8000 }).catch(() => problems.push('razor leaves never landed'));
  await shot('t1b-razor-impact');
  await page.evaluate(() => window.__tree.interaction.deselect());
  await wait(500);

  // 2. Morning Mist: fog rolls out around the trunk and keeps drifting while it lasts.
  await page.evaluate(() => window.__tree['useSkill']('morning_mist'));
  await wait(2500);
  const m = await C();
  console.log(`mist: ${JSON.stringify(m)}`);
  if (!(m.particles > 10)) problems.push(`mist particles: ${m.particles}`); // effects run at 0.3× here
  await shot('t2-mist');

  // 3. Drowse Spores: a burst and a drifting cloud over its radius.
  await page.evaluate(() => window.__tree['useSkill']('drowse_spores'));
  await wait(2000);
  await shot('t3-spores');

  // 4. Root tip actions, underground. Sense runs for real (only needs Mana); the others are shown
  // at the tip (their targets — rocks, grubs, water — are placed by the world).
  await page.evaluate(() => {
    const g = window.__tree;
    const root = g.limbs.network.limbs.find((l) => l.kind === 'root' && !l.withered);
    g.limbs.control(root);
  });
  await wait(3000);
  const before = (await C()).particles;
  await page.evaluate(() => { window.__tree.resources.restore({ Mana: 100, NatureEnergy: 100 }); window.__tree.limbs['runAction']('sense'); });
  await wait(150);
  const sense = await C();
  const senseToast = await toast();
  console.log(`sense: ${JSON.stringify(sense)} "${senseToast}"`);
  if (!/Sensed|Nothing within/.test(senseToast) || !(sense.particles > before)) problems.push(`sense fx: ${before} -> ${sense.particles}, "${senseToast}"`);
  await shot('t4-sense');
  const tipAction = (id) => page.evaluate((id) => {
    const g = window.__tree;
    const t = g.limbs.controlled.tip();
    g.treeFx.action(id, { x: t.x, y: t.y, z: t.z });
  }, id);
  for (const id of ['impale', 'break', 'grab', 'connect']) {
    await wait(1500); // the last effect clears
    await tipAction(id);
    await wait(id === 'impale' ? 900 : 200); // thorns grow
    await shot(`t5-${id}`);
  }
  // Pulse along a connected root and vines round a wrapped creature (host data stands in for the world).
  await page.evaluate(() => {
    const g = window.__tree;
    const l = g.limbs.controlled;
    const t = l.tip();
    g.treeFx.host.connected = () => [{ key: l.id, points: l.points }];
    g.treeFx.host.wrapped = () => [{ key: l.id, x: t.x + 0.4, y: t.y, z: t.z }];
  });
  await wait(1800);
  const pw = await C();
  if (!(pw.particles > 10)) problems.push(`pulse / wrap particles: ${pw.particles}`);
  await shot('t6-pulse-wrap');

  // 5. Branch actions above ground: thorn strike and a thorn barrier.
  await page.evaluate(() => {
    const g = window.__tree;
    g.treeFx.host.connected = () => [];
    g.treeFx.host.wrapped = () => [];
    const b = g.limbs.network.limbs.find((l) => l.kind === 'branch' && !l.sealed);
    g.limbs.control(b);
  });
  await wait(3000);
  await tipAction('barrier');
  await tipAction('strike');
  await wait(400);
  await shot('t7-barrier-strike');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('t-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('tree fx e2e OK');
