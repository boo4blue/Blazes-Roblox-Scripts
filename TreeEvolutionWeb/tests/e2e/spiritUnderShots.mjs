// Connected underground phase 2: the spirit walks into a dug shaft, shrunk along a thin tunnel, grows back in a
// room, climbs out; the control camera follows her down. npm run build first. Writes tests/e2e/shots/su*.png;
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
const S = () => page.evaluate(() => window.__tree.debugSpirit());
const act = (id) => page.evaluate((i) => window.__tree.spiritLink.act(i), id);
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));
const state = () =>
  page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    const c = g.camera.position;
    return {
      x: +s.x.toFixed(2),
      z: +s.z.toFixed(2),
      under: s.under.under,
      y: +(+s.under.y).toFixed(2),
      shrunk: s.under.shrunk,
      camDepth: +(g.forest.ground(c.x, c.z) - c.y).toFixed(2),
      status: g.spiritLink.status().line,
      buttons: g.spiritLink.actions().map((a) => `${a.label}${a.enabled ? '' : '(off)'}`).join(', '),
    };
  });
// Holds W until her x passes `toX` (or `ms` runs out).
const walkTo = async (toX, ms = 15000) => {
  await move(true);
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const st = await state();
    if (st.x >= toX) break;
    await wait(150);
  }
  await move(false);
  await wait(400);
  return state();
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    g.gfx.holdQuality = true;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) o.setLevel(1);
    g.beast.grant('spirit_servant');
  });
  let st0 = await S();
  for (let i = 0; i < 60 && !(st0.loaded || st0.failed); i++) {
    await wait(1000);
    st0 = await S();
  }
  if (!st0.loaded) problems.push(`model did not load: ${JSON.stringify(st0)}`);
  // The dig: a shaft (0.5 m radius, opening torn in the ground) down 1.6 m, a root-sized tunnel (0.5 m radius) on along
  // +x for 4 m, then a room (1.1 m radius) she fits at full size.
  const P = await page.evaluate(() => {
    const g = window.__tree;
    const L = g.limbs;
    const tr = g.forest.sapling.trunk;
    // An open spot 7-9 m out, away from props.
    let best = null;
    for (let a = 0; a < 16; a++) {
      const x = tr[0] + Math.cos((a / 16) * Math.PI * 2) * 7.5;
      const z = tr[2] + Math.sin((a / 16) * Math.PI * 2) * 7.5;
      let near = Infinity;
      for (let dx = -2; dx <= 8; dx += 1) for (const p of g.forest.props) near = Math.min(near, Math.hypot(p.root.position.x - (x + dx), p.root.position.z - z));
      // Clear of nests and caves (their walls are other dirt).
      const V = Object.getPrototypeOf(g.camera.position).constructor;
      for (let dx = -1; dx <= 7; dx += 0.5) for (let dz = -1.5; dz <= 1.5; dz += 0.5) if (L.dirt.specialAt(new V(x + dx, g.forest.ground(x, z) - 1.6, z + dz))) near = -1;
      if (!best || near > best.near) best = { x, z, near };
    }
    const dig = (x, y, z, r) => {
      const v = new (Object.getPrototypeOf(g.camera.position).constructor)(x, y, z);
      L.dirt.ensureSoil(v, r);
      L.dirt.dig(v, r);
    };
    const gr = (x, z) => g.forest.ground(x, z);
    const { x, z } = best;
    const g0 = gr(x, z);
    for (let y = g0; y >= g0 - 1.6; y -= 0.12) dig(x, y, z, 0.5);
    for (let dx = 0; dx <= 4; dx += 0.12) dig(x + dx, g0 - 1.6, z, 0.5);
    for (let y = 0; y <= 0.9; y += 0.3) for (let dx = -0.6; dx <= 0.6; dx += 0.3) dig(x + 5 + dx, g0 - 1.6 + y, z, 0.9);
    L.groundDamage.holeAt(x, z, 0.5);
    const s = g.spirit;
    s.setMode('guard');
    s.x = x - 2;
    s.z = z;
    s.heading = 0;
    s.goal = null;
    g.possession.startSpirit();
    return { x, z, g0, near: +best.near.toFixed(1) };
  });
  console.log(`dig at ${JSON.stringify(P)}`);
  await wait(2500);

  // 1. Full size: Shrink and Climb buttons; she walks over to the rim, too big for the thin tunnel.
  let st = await state();
  console.log('start', JSON.stringify(st));
  if (!/Shrink/.test(st.buttons)) problems.push(`no Shrink button: ${st.buttons}`);
  await walkTo(P.x - 0.9, 6000);
  await shot('su1-rim');
  // 2. Shrunk: in through the opening, down the shaft and along the thin tunnel.
  const r1 = await act('spirit:shrink');
  if (r1) problems.push(`shrink: ${r1}`);
  await wait(800);
  st = await walkTo(P.x + 0.05, 6000);
  console.log('in the shaft', JSON.stringify(st));
  if (!st.under) problems.push('she did not go down the opening');
  if (!/Underground/.test(st.status)) problems.push(`status: ${st.status}`);
  if (!/Climb out/.test(st.buttons) || !/Fly\(off\)/.test(st.buttons)) problems.push(`buttons underground: ${st.buttons}`);
  await wait(800);
  await shot('su2-shaft');
  st = await walkTo(P.x + 2.5, 12000);
  console.log('in the tunnel', JSON.stringify(st));
  if (!(st.x > P.x + 2)) problems.push(`she did not walk the tunnel: x ${st.x - P.x}`);
  if (!(st.camDepth > 0.5)) problems.push(`camera not underground: depth ${st.camDepth}`);
  const back = await page.evaluate(() => {
    const g = window.__tree;
    const c = g.camera.position;
    const b = g.spiritBody.group.position;
    return Math.hypot(c.x - b.x, c.z - b.z);
  });
  if (!(back > 0.3)) problems.push(`camera on top of her, not behind: ${back.toFixed(2)} m`);
  const grow = await act('spirit:shrink');
  if (!/No room/.test(grow)) problems.push(`grew back in a thin tunnel: '${grow}'`);
  await shot('su3-tunnel');
  // 3. The room: she grows back there.
  st = await walkTo(P.x + 5, 12000);
  console.log('in the room', JSON.stringify(st));
  const grew = await act('spirit:shrink');
  if (grew) problems.push(`grow in the room: ${grew}`);
  await wait(1200);
  st = await state();
  if (st.shrunk) problems.push('still shrunk in the room');
  await shot('su4-room');
  // 4. Back under the shaft (put there), shrunk: Climb out.
  await page.evaluate(({ x, z }) => {
    const s = window.__tree.spirit;
    s.under.shrunk = true;
    s.x = x;
    s.z = z;
    s.under.y = window.__tree.limbs.walk.floor(x, z, s.under.y).y;
  }, P);
  await wait(800);
  await shot('su5-under-shaft');
  const out = await act('spirit:climb');
  if (out) problems.push(`climb out: ${out}`);
  await wait(1500);
  st = await state();
  console.log('climbed out', JSON.stringify(st));
  if (st.under) problems.push('still under after Climb out');
  if (!(st.camDepth < 0)) problems.push(`camera still under: ${st.camDepth}`);
  await shot('su6-out');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('OK');
