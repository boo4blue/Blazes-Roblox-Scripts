// Connected underground phase 4: the X-ray toggle. A dug shaft + tunnel near the tree, seen from above with X-ray off,
// then on (HUD button): the dug parts show through the ground; then over a nest and a cave; down in the tunnel the
// ghosts fade out; the X key turns it off. npm run build first. Writes tests/e2e/shots/xr*.png; exits 1 on any problem.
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
const freeze = () =>
  page.evaluate(() => {
    const g = window.__tree;
    const noop = () => false;
    g.rig.update = noop;
    g.limbs.updateCamera = noop;
    g.possession.updateCamera = noop;
  });
/** Camera at `from` looking at `to` (after freeze). */
const look = (from, to) =>
  page.evaluate(({ from, to }) => {
    const c = window.__tree.camera;
    c.position.set(...from);
    c.lookAt(...to);
  }, { from, to });
const xray = () => page.evaluate(() => ({ on: window.__tree.limbs.visuals.xray.on, ghosts: window.__tree.limbs.visuals.xray.count, shown: window.__tree.limbs.visuals.xray.group.visible, pressed: document.querySelector('.round.xray')?.getAttribute('aria-pressed') }));

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));
  // A dug shaft (opening torn in the ground) and a tunnel on from it, 7.5 m from the trunk, clear of props / nests.
  const P = await page.evaluate(() => {
    const g = window.__tree;
    const L = g.limbs;
    const V = Object.getPrototypeOf(g.camera.position).constructor;
    const tr = g.forest.sapling.trunk;
    let best = null;
    for (let a = 0; a < 16; a++) {
      const x = tr[0] + Math.cos((a / 16) * Math.PI * 2) * 7.5;
      const z = tr[2] + Math.sin((a / 16) * Math.PI * 2) * 7.5;
      let near = Infinity;
      for (let dx = -3; dx <= 6; dx += 1) for (const p of g.forest.props) near = Math.min(near, Math.hypot(p.root.position.x - (x + dx), p.root.position.z - z));
      for (let dx = -1; dx <= 6; dx += 0.5) for (let dz = -1.5; dz <= 1.5; dz += 0.5) if (L.dirt.specialAt(new V(x + dx, g.forest.ground(x, z) - 1.6, z + dz))) near = -1;
      if (!best || near > best.near) best = { x, z, near };
    }
    const dig = (x, y, z, r) => {
      const v = new V(x, y, z);
      L.dirt.ensureSoil(v, r);
      L.dirt.dig(v, r);
    };
    const { x, z } = best;
    const g0 = g.forest.ground(x, z);
    for (let y = g0; y >= g0 - 1.6; y -= 0.12) dig(x, y, z, 0.5);
    for (let dx = 0; dx <= 4; dx += 0.12) dig(x + dx, g0 - 1.6, z, 0.5);
    for (let dz = 0; dz <= 3; dz += 0.12) dig(x + 4, g0 - 1.6, z + dz, 0.5);
    L.groundDamage.holeAt(x, z, 0.5);
    return { x, z, g0 };
  });
  console.log('dig', JSON.stringify(P));
  await wait(800);
  await freeze();
  const over = [P.x - 3.5, P.g0 + 4.5, P.z - 4.5];
  const at = [P.x + 2, P.g0 - 1, P.z + 1];
  await look(over, at);
  await wait(700);
  await shot('xr1-off');
  let s = await xray();
  if (s.on || s.shown || s.pressed !== 'false') problems.push(`X-ray on at the start: ${JSON.stringify(s)}`);

  // The HUD button turns it on.
  await tapSel('.round.xray');
  await wait(800);
  s = await xray();
  console.log('on', JSON.stringify(s));
  if (!s.on || !s.shown || s.pressed !== 'true') problems.push(`the button did not turn X-ray on: ${JSON.stringify(s)}`);
  if (!(s.ghosts > 0)) problems.push('X-ray on but no dug part ghosted');
  await shot('xr2-on-dig');

  // Over the nearest nest and cave mouth.
  const spots = await page.evaluate(() => {
    const g = window.__tree;
    const L = g.limbs;
    const cam = g.camera.position;
    const nest = L.nests.nests
      .map((n) => {
        const c = n.chamber;
        const h = c.t.CellSize;
        return [c.origin.x + (c.nx * h) / 2, c.origin.y + (c.ny * h) / 2, c.origin.z + (c.nz * h) / 2];
      })
      .sort((a, b) => Math.hypot(a[0] - cam.x, a[2] - cam.z) - Math.hypot(b[0] - cam.x, b[2] - cam.z))[0];
    const m = L.caves.mouths()[0];
    return { nest: nest ?? null, cave: m ? [m.x, g.forest.ground(m.x, m.z), m.z, m.r] : null };
  });
  console.log('spots', JSON.stringify(spots));
  if (spots.nest) {
    const [x, y, z] = spots.nest;
    const gy = await page.evaluate(({ x, z }) => window.__tree.forest.ground(x, z), { x, z });
    await look([x - 5, gy + 6, z - 5], [x, y, z]);
    await wait(700);
    await shot('xr3-nest');
  } else problems.push('no nest');
  if (spots.cave) {
    const [x, gy, z] = spots.cave;
    await look([x - 8, gy + 7, z - 8], [x + 2, gy - 3, z + 2]);
    await wait(700);
    await shot('xr4-cave');
  } else problems.push('no cave');

  // Down in the dug tunnel the real walls are drawn: the ghosts fade out.
  await look([P.x + 1, P.g0 - 1.4, P.z], [P.x + 4, P.g0 - 1.5, P.z]);
  await wait(900);
  s = await xray();
  console.log('under', JSON.stringify(s));
  if (s.shown) problems.push('X-ray ghosts drawn deep underground');
  await shot('xr5-under');

  // The X key turns it off again.
  await look(over, at);
  await page.keyboard.press('x');
  await wait(700);
  s = await xray();
  console.log('key', JSON.stringify(s));
  if (s.on || s.shown || s.pressed !== 'false') problems.push(`the X key did not turn X-ray off: ${JSON.stringify(s)}`);
  await shot('xr6-off-again');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
  await shot('xr-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + [...new Set(problems)].slice(0, 20).join('\n'));
  process.exit(1);
}
console.log('OK');
