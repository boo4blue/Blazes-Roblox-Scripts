// Roots above the ground (user 2026-12-06): a root steered up breaks out of the soil, then digs back in; a dirt
// mound sits at each crossing and goes away when the root is pulled back through it. npm run build first.
// Writes tests/e2e/shots/rs*.png; exits 1 on any problem.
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

// Presses an action button in one page tick, so a HUD refresh cannot swap the button under the tap.
const press = (id) =>
  page.evaluate((id) => {
    const b = document.querySelector(`#control .ctl-action[data-action="${id}"]`);
    if (!b || b.style.display === 'none') return false;
    for (const type of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
    return true;
  }, id);

const state = () =>
  page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const g = t.forest.ground;
    return {
      id: r.id,
      len: +r.length.toFixed(2),
      tipAbove: +(r.tip().y - g(r.tip().x, r.tip().z)).toFixed(2),
      crossings: t.limbs.visuals.crossings.map((c) => c.out),
      mounds: t.limbs.visuals.mounds.count,
    };
  });
const steer = (vertical, seconds, forward = 1) =>
  page.evaluate(
    ([vertical, seconds, forward]) => {
      const t = window.__tree;
      const r = t.limbs.network.ofKind('root')[0];
      for (let s = 0; s < seconds; s += 0.05) {
        t.resources.add('NatureEnergy', 5);
        t.limbs.network.step(r, { forward, turn: 0, vertical }, 0.05, t.limbs.ctx);
      }
    },
    [vertical, seconds, forward],
  );

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  // Aim root 1 the way the tree view looks, so its mounds are in front of the camera.
  await page.evaluate(() => {
    const t = window.__tree;
    const f = new t.camera.position.constructor();
    t.camera.getWorldDirection(f);
    const r = t.limbs.network.ofKind('root')[0];
    r.yaw = (Math.atan2(f.z, f.x) * 180) / Math.PI;
    r.pitch = 0;
  });
  // rs0: up and out of the soil a few metres from the trunk, along the ground, back in: two mounds.
  await steer(1, 2.5);
  await steer(-0.4, 1);
  await steer(-1, 7);
  await wait(1500);
  let s = await state();
  let n = 0;
  console.log(`out and in: ${JSON.stringify(s)}`);
  if (s.crossings.join() !== 'true,false' || s.mounds !== 2) problems.push(`out and back in: ${JSON.stringify(s)}`);
  await shot('rs0-mounds-tree-view');
  await steer(0, 9, -1); // pull back past the second crossing, then up again for the control view
  await steer(1, 10);
  await wait(500);
  s = await state();
  console.log(`out: ${JSON.stringify(s)}`);
  if (s.tipAbove <= 0.2 || s.crossings.join() !== 'true' || s.mounds !== 1) problems.push(`root out: ${JSON.stringify(s)}`);
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${s.id}"]`);
  await wait(900);
  await tapSel('#limbcard [data-action="control"]');
  await wait(2500);
  await shot('rs1-root-out-control');
  // rs1b-d: root skills on things above the ground. Bring a hare, then a plant, next to the root tip.
  await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const g = t.forest.ground;
    for (let i = 0; i < 400 && r.tip().y - g(r.tip().x, r.tip().z) > 0.35; i++) {
      t.resources.add('NatureEnergy', 5);
      t.limbs.network.step(r, { forward: 1, turn: 0, vertical: -1 }, 0.05, t.limbs.ctx);
    }
    for (let i = 0; i < 20; i++) t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 1 }, 0.05, t.limbs.ctx); // level out
  });
  console.log(`low: ${JSON.stringify(await state())}`);
  const actions = () => page.$$eval('#control .ctl-action', (els) => els.filter((e) => e.style.display !== 'none').map((e) => `${e.dataset.action}${e.classList.contains('unavailable') ? '(off)' : ''}`));
  const bring = (pred) =>
    page.evaluate((pred) => {
      const t = window.__tree;
      const r = t.limbs.network.ofKind('root')[0];
      const tip = r.tip();
      const i = t.forest.interactables.findIndex((it) => it.isAvailable() && new Function('it', `return ${pred}`)(it));
      if (i < 0) return null;
      const prop = t.forest.props[i];
      const x = tip.x + 0.25;
      const z = tip.z;
      const y = t.forest.ground(x, z);
      if (prop.moveHome) prop.moveHome(x, y, z);
      else {
        prop.root.position.set(x, y, z);
        prop.root.updateMatrixWorld(true);
      }
      return t.forest.interactables[i].definition.DisplayName;
    }, pred);
  const hare = await bring(`it.id === 'animal_hare' && it.isCreatureForm() && it.getHealth() > 0`);
  if (!hare) problems.push('no hare to bring');
  await wait(400);
  let acts = await actions();
  console.log(`near a ${hare}: ${acts.join(' ')}`);
  for (const a of ['surface_impale', 'surface_wrap']) if (!acts.includes(a)) problems.push(`missing ${a} next to a hare: ${acts.join(' ')}`);
  await shot('rs1b-root-near-hare');
  await page.evaluate(() => window.__tree.resources.add('NatureEnergy', 50));
  const gapBefore = await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const it = t.forest.interactables.find((x) => x.id === 'animal_hare' && x.isCreatureForm() && x.getHealth() > 0);
    const [x, y, z] = it.focusPoint();
    return Math.hypot(r.tip().x - x, r.tip().y - y, r.tip().z - z);
  });
  await tapSel('#control .ctl-action[data-action="surface_wrap"]');
  await wait(150);
  await shot('rs1c0-wrap-lunge');
  await wait(2350);
  const coil = await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const it = t.forest.interactables.find((x) => x.index === r.surfaceWrap);
    if (!it) return { coils: t.limbs.coils.count };
    const [x, y, z] = it.focusPoint();
    return { coils: t.limbs.coils.count, gap: Math.hypot(r.tip().x - x, r.tip().y - y, r.tip().z - z) };
  });
  console.log(`wrap lunge: tip ${gapBefore.toFixed(2)} m -> ${coil.gap?.toFixed(2)} m from the hare, coils ${coil.coils}`);
  if (coil.coils !== 1) problems.push(`no coil around the wrapped hare: ${JSON.stringify(coil)}`);
  if (!(coil.gap < gapBefore - 0.05)) problems.push(`the tip did not lunge at the hare: ${gapBefore} -> ${coil.gap}`);
  acts = await actions();
  const wrapped = await page.evaluate(() => window.__tree.limbs.network.ofKind('root')[0].surfaceWrap);
  console.log(`wrapping: ${wrapped} · ${acts.join(' ')}`);
  if (wrapped === null || !acts.includes('surface_release')) problems.push(`wrap did not hold the hare: ${wrapped} ${acts.join(' ')}`);
  await shot('rs1c-root-wraps-hare');
  if (!(await press('surface_release'))) problems.push('no release button');
  await wait(400);
  if ((await page.evaluate(() => window.__tree.limbs.network.ofKind('root')[0].surfaceWrap)) !== null) problems.push('release did not let go');
  await wait(200);
  if ((await page.evaluate(() => window.__tree.limbs.coils.count)) !== 0) problems.push(`coil left after release: ${JSON.stringify(await page.evaluate(() => window.__tree.limbs.network.limbs.map((l) => [l.id, l.kind, l.wrapping, l.surfaceWrap])))}`);
  // Move the hare away, bring a plant.
  await page.evaluate(() => {
    const t = window.__tree;
    const i = t.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isCreatureForm());
    if (i >= 0) t.forest.props[i].moveHome(30, t.forest.ground(30, 30), 30);
  });
  const plant = await bring(`!it.isCreatureForm() && (it.definition.Actions || []).includes('absorb')`);
  await wait(400);
  acts = await actions();
  console.log(`near a ${plant}: ${acts.join(' ')}`);
  if (!acts.includes('surface_absorb')) problems.push(`missing surface_absorb next to ${plant}: ${acts.join(' ')}`);
  if (!acts.some((a) => a.startsWith('surface_connect'))) problems.push(`missing surface_connect next to ${plant}: ${acts.join(' ')}`);
  const before = await page.evaluate(() => window.__tree.resources.get('NatureEnergy'));
  await tapSel('#control .ctl-action[data-action="surface_connect"]');
  await wait(3000);
  const conn = await page.evaluate(() => window.__tree.limbs.network.ofKind('root')[0].surfaceConnection);
  console.log(`connected: ${conn} (energy before ${before.toFixed(1)})`);
  if (conn === null) problems.push('connect did not tap into the plant');
  await shot('rs1d-root-connected-plant');
  await tapSel('#control .ctl-action[data-action="surface_disconnect"]').catch(() => problems.push('no disconnect button'));
  await wait(300);
  await tapSel('#control .ctl-action[data-action="surface_absorb"]').catch(() => problems.push('no absorb button'));
  await wait(800);
  // rs2: level out, then back down into the soil: a second mound.
  await steer(-0.5, 4);
  await steer(-1, 10);
  await wait(1500);
  s = await state();
  console.log(`back in: ${JSON.stringify(s)}`);
  // The lunges at the hare and the pond may have taken the tip out and in again (action motion), so the shape is
  // checked, not a fixed count: the tip is in the soil, the last crossing goes in, and every crossing has a mound.
  n = s.crossings.length;
  if (s.tipAbove >= 0 || n < 2 || n % 2 !== 0 || s.crossings[n - 1] !== false || s.mounds !== n) problems.push(`root back in: ${JSON.stringify(s)}`);
  await shot('rs2-root-back-in-control');
  await tapSel('#ctl-exit').catch(() => {});
  await wait(2500);
  // rs4: pull it back through both crossings: the mounds go with it.
  await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const g = t.forest.ground;
    for (let i = 0; i < 4000 && r.tip().y < g(r.tip().x, r.tip().z); i++) t.limbs.network.step(r, { forward: -1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
  });
  await wait(500);
  s = await state();
  if (s.mounds !== s.crossings.length || s.crossings.length !== n - 1 || s.crossings[n - 2] !== true) problems.push(`after pulling back past the last crossing: ${JSON.stringify(s)}`);
  await steer(0, 60, -1);
  await wait(500);
  s = await state();
  console.log(`pulled back: ${JSON.stringify(s)}`);
  if (s.mounds !== 0 || s.crossings.length !== 0) problems.push(`after pulling back: ${JSON.stringify(s)}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('rs-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('rootSurface e2e OK');
