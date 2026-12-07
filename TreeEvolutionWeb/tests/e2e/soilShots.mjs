// Plain soil (digging overhaul phase B): a root grows through the soil and digs a tunnel of real dirt behind its
// tip, made of soil blocks; photographs the tunnel. npm run build first. Writes tests/e2e/shots/soil*.png; exits 1 on any problem.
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



const HIGH = process.env.HIGH === '1';
const tag = HIGH ? '-high' : '';
const freeze = () =>
  page.evaluate(() => {
    const g = window.__tree;
    const noop = () => false;
    g.rig.update = noop;
    g.limbs.updateCamera = noop;
    g.possession.updateCamera = noop;
  });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));
  // Root 0 grows 1.5 m down and on, then 4 m level: every step the dirt updates (tips dig).
  const dig = await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const g = t.forest.ground;
    const soil0 = [...t.limbs.dirt.chambers.values()].filter((c) => c.spec.soil).length;
    const start = r.tip().clone();
    let steps = 0;
    for (let i = 0; i < 1500; i++) {
      const tip = r.tip();
      const depth = g(tip.x, tip.z) - tip.y;
      r.pitch = depth < 1.6 ? -25 : 0;
      t.resources.add('NatureEnergy', 5);
      const before = r.length;
      t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
      t.limbs.dirt.update(t.limbs.network.limbs);
      if (r.length === before && i > 40) break;
      steps++;
      if (tip.distanceTo(start) > 5.5) break;
    }
    const soil = [...t.limbs.dirt.chambers.values()].filter((c) => c.spec.soil);
    const tip = r.tip();
    const yaw = (r.yaw * Math.PI) / 180;
    const behind = { x: tip.x - Math.cos(yaw) * 0.8, y: tip.y, z: tip.z - Math.sin(yaw) * 0.8 };
    const airBehind = t.limbs.dirt.isAir(new tip.constructor(behind.x, behind.y, behind.z));
    t.limbs.control(r);
    t.limbs.controlCamera.setView(r.yaw + 160, -10);
    return { soil0, soil: soil.length, steps, len: +r.length.toFixed(1), depth: +(g(tip.x, tip.z) - tip.y).toFixed(2), airBehind, sideSolid: !t.limbs.dirt.isAir(new tip.constructor(behind.x + Math.sin(yaw) * 0.8, behind.y, behind.z - Math.cos(yaw) * 0.8)) };
  });
  await wait(2500);
  dig.meshes = await page.evaluate(() => window.__tree.limbs.visuals.dirtView.count);
  console.log(`dig: ${JSON.stringify(dig)}`);
  if (!(dig.soil > dig.soil0)) problems.push('no soil blocks were made');
  if (!dig.airBehind) problems.push('no tunnel behind the tip');
  if (!dig.sideSolid) problems.push('the soil beside the tunnel is not solid');
  if (dig.meshes === 0) problems.push('no dirt meshes');
  await shot('soil1-root-view');
  // Free camera inside the tunnel, a little behind the tip, looking along it.
  await freeze();
  await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const tip = r.tip();
    const yaw = (r.yaw * Math.PI) / 180;
    t.camera.position.set(tip.x - Math.cos(yaw) * 2.2, tip.y + 0.05, tip.z - Math.sin(yaw) * 2.2);
    t.camera.lookAt(tip.x, tip.y - 0.05, tip.z);
  });
  await wait(1500);
  await shot('soil2-tunnel');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('soil-fail').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('soil shots OK');
