// Ground damage (digging overhaul phase D): a root runs just under the ground and tears it open (holes over its soil
// tunnel, a torn rim), a strike scars the grass; photographed from above. npm run build first. Writes tests/e2e/shots/ground*.png; exits 1 on any problem.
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
  // Root 0: down to 0.9 m, out past the trunk keep-out, then up to 0.35 m under the ground and on for 4 m.
  const run = await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[0];
    const g = t.forest.ground;
    const gd = t.limbs.groundDamage;
    const o = t.limbs.network.origin;
    let shallowFrom = null;
    for (let i = 0; i < 2500; i++) {
      const tip = r.tip();
      const depth = g(tip.x, tip.z) - tip.y;
      const out = Math.hypot(tip.x - o.x, tip.z - o.z);
      const want = out < 3.2 ? 0.9 : 0.35;
      r.pitch = Math.max(-35, Math.min(35, (depth - want) * 60));
      if (out >= 3.2 && !shallowFrom && Math.abs(depth - 0.35) < 0.1) shallowFrom = tip.clone();
      t.resources.add('NatureEnergy', 5);
      const before = r.length;
      t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
      t.limbs.dirt.update(t.limbs.network.limbs);
      gd.update(t.limbs.network.limbs);
      if (r.length === before && i > 40) break;
      if (shallowFrom && tip.distanceTo(shallowFrom) > 4) break;
    }
    const tip = r.tip();
    // A strike 2 m to the side of the trench.
    const yaw = (r.yaw * Math.PI) / 180;
    // On open grass: of a few spots beside the trench, the one farthest from any prop.
    let sx = 0;
    let sz = 0;
    let best = -1;
    for (const side of [2.2, -2.2, 3.2, -3.2]) {
      const x = tip.x - Math.sin(yaw) * side;
      const z = tip.z + Math.cos(yaw) * side;
      const near = Math.min(...t.forest.props.map((p) => Math.hypot(p.root.position.x - x, p.root.position.z - z)));
      if (near > best) [best, sx, sz] = [near, x, z];
    }
    gd.strike(sx, sz);
    window.__gd = { tip: tip.toArray(), yaw, strike: [sx, sz], from: shallowFrom?.toArray() };
    return { len: +r.length.toFixed(1), depth: +(g(tip.x, tip.z) - tip.y).toFixed(2), holes: gd.holeCells, scars: gd.scarCells, holeAtTip: gd.isHole(tip.x, tip.z), struck: gd.isScarred(sx, sz) };
  });
  console.log(`run: ${JSON.stringify(run)}`);
  if (!(run.holes > 10)) problems.push('the shallow root tore no holes');
  if (!run.holeAtTip) problems.push('no hole over the shallow tip');
  if (!run.struck) problems.push('the strike left no scar');
  await freeze();
  // Release control (so the surface view is used) and look down at the trench from above.
  await page.evaluate(() => {
    const t = window.__tree;
    const { tip, yaw } = window.__gd;
    const g = t.forest.ground;
    const bx = tip[0] - Math.cos(yaw) * 3.5 + Math.sin(yaw) * 2.5;
    const bz = tip[2] - Math.sin(yaw) * 3.5 - Math.cos(yaw) * 2.5;
    t.camera.position.set(bx, g(bx, bz) + 3.2, bz);
    t.camera.lookAt(tip[0] - Math.cos(yaw) * 1.5, g(tip[0], tip[2]), tip[2] - Math.sin(yaw) * 1.5);
  });
  await wait(2000);
  await shot('ground1-trench');
  await page.evaluate(() => {
    const t = window.__tree;
    const { strike } = window.__gd;
    const g = t.forest.ground;
    t.camera.position.set(strike[0] + 1.6, g(strike[0], strike[1]) + 2.2, strike[1] + 1.6);
    t.camera.lookAt(strike[0], g(strike[0], strike[1]), strike[1]);
  });
  await wait(1500);
  await shot('ground2-strike');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('ground-fail').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('ground shots OK');
