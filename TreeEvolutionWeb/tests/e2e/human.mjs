// The lost villager (human character phase 1b): calls one in, checks they walk in from the map's edge to the wait
// point and the villager model loads, then takes close-up shots (front, side, walking) in the world.
// npm run build first. Writes tests/e2e/shots/hu-*.png; exits 1 on any problem.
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



const H = () => page.evaluate(() => window.__tree.debugHuman());
// Puts the villager `dist` m in front of the camera (on the ground), facing the camera turned by `turn` radians.
const pose = (dist, turn, side = 0) =>
  page.evaluate(({ dist, turn, side }) => {
    const g = window.__tree;
    const cam = g.camera;
    const d = cam.getWorldDirection(cam.position.clone());
    const f = Math.hypot(d.x, d.z) || 1;
    const fx = d.x / f, fz = d.z / f;
    const c = g.human.character;
    c.x = cam.position.x + fx * dist - fz * side;
    c.z = cam.position.z + fz * dist + fx * side;
    c.goal = null;
    c.heading = Math.atan2(-fz, -fx) + turn;
    g.human.arrival.phase = 'waiting';
  }, { dist, turn, side });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  let h = await H();
  if (h.phase !== 'away' || h.present) problems.push(`a villager is here at the start: ${JSON.stringify(h)}`);
  if (!(h.dueIn > 0)) problems.push(`no arrival scheduled: ${JSON.stringify(h)}`);
  console.log(`first villager due in ${h.dueIn.toFixed(0)} world s`);
  await page.evaluate(() => window.__tree.human.callNow());
  h = await H();
  console.log(`called: ${h.name} at (${h.x.toFixed(1)}, ${h.z.toFixed(1)}), ${h.toTrunk.toFixed(1)} m from the trunk, phase ${h.phase}`);
  if (h.phase !== 'walking' || !h.present || !h.name) problems.push(`did not arrive: ${JSON.stringify(h)}`);
  const d0 = h.toTrunk;
  for (let i = 0; i < 90; i++) {
    h = await H();
    if (h.loaded || h.failed) break;
    await wait(1000);
  }
  if (!h.loaded) problems.push(`villager model did not load: ${JSON.stringify(h)}`);
  h = await H();
  if (!(h.toTrunk < d0 - 0.5)) problems.push(`not walking in (${d0.toFixed(1)} -> ${h.toTrunk.toFixed(1)} m)`);
  if (!(h.walk > 0.2)) problems.push(`walk pose not playing while walking in (${h.walk})`);
  console.log(`walking in: ${d0.toFixed(1)} -> ${h.toTrunk.toFixed(1)} m · walk pose ${h.walk.toFixed(2)}`);
  // Speed the walk up to check the wait point (12 m from the trunk).
  await page.evaluate(() => { const c = window.__tree.human.character; const p = c.goal; if (p) { c.x = p.x + 0.2; c.z = p.z + 0.2; } });
  await wait(1500);
  h = await H();
  console.log(`at the wait point: phase ${h.phase}, ${h.toTrunk.toFixed(1)} m from the trunk`);
  if (h.phase !== 'waiting' || Math.abs(h.toTrunk - 12) > 1) problems.push(`not waiting 12 m from the trunk: ${JSON.stringify(h)}`);

  // Close-ups.
  await pose(2.6, 0);
  await wait(800);
  await shot('hu1-front');
  await pose(2.6, Math.PI / 2);
  await wait(800);
  await shot('hu2-side');
  await pose(4, -Math.PI / 2, -2.5);
  await page.evaluate(() => {
    const g = window.__tree;
    const c = g.human.character;
    const cam = g.camera;
    const d = cam.getWorldDirection(cam.position.clone());
    const f = Math.hypot(d.x, d.z) || 1;
    c.goal = { x: c.x + (-d.z / f) * 6, z: c.z + (d.x / f) * 6 };
    c.goalSpeed = 1.4;
  });
  await wait(1400);
  h = await H();
  if (!(h.walk > 0.2)) problems.push(`walk pose not playing in the walking shot (${h.walk})`);
  await shot('hu3-walking');
  // Save and reload: the villager is still there.
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(4000);
  const h2 = await H();
  console.log(`after reload: ${h2.name} phase ${h2.phase} present ${h2.present}`);
  if (!h2.present || h2.name !== h.name) problems.push(`villager not restored: ${JSON.stringify(h2)}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('human OK');
