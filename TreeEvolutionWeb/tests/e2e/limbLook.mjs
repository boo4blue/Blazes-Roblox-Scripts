// Look drags (DragLook; user 2026-12-12 chose drag up = look up): a drag up looks up in every camera — the tree view and roots /
// branches / vines (the spirit / creature camera uses the same rule, possessionMode). npm run build first. Writes tests/e2e/shots/ll-*.png (ll-leaves: grown branches' leaf sprigs); exits 1 on any problem.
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


const aim = () => page.evaluate(() => window.__tree.limbs.controlCamera.aim.pitch);
const swipe = async (x, y0, y1) => {
  // A one-finger drag on the right half of the screen (the look area): CDP touch events.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
  for (let k = 1; k <= 8; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * k) / 8 }] });
    await wait(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(300);
};
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  // Tree view: a drag down looks down.
  const rig0 = await page.evaluate(() => window.__tree.rig.state.pitch);
  await swipe(650, 160, 260);
  const rig1 = await page.evaluate(() => window.__tree.rig.state.pitch);
  console.log(`tree view pitch ${rig0.toFixed(1)} -> ${rig1.toFixed(1)}`);
  if (!(rig1 < rig0)) problems.push(`tree view: drag down should look down (${rig0} -> ${rig1})`);
  for (const kind of ['branch', 'root']) {
    await page.evaluate((k) => window.__tree.limbs.control(window.__tree.limbs.network.ofKind(k)[0]), kind);
    await wait(1500);
    const a0 = await aim();
    await swipe(650, 260, 160); // drag up -> looks up
    const a1 = await aim();
    await swipe(650, 160, 260); // drag down -> looks down
    await swipe(650, 160, 260);
    const a2 = await aim();
    console.log(`${kind} control pitch ${a0.toFixed(1)} -> drag up ${a1.toFixed(1)} -> drag down x2 ${a2.toFixed(1)}`);
    if (!(a1 > a0) || !(a2 < a1)) problems.push(`${kind}: drag up should look up (${a0}, ${a1}, ${a2})`);
    await shot(`ll-${kind}`);
    await page.evaluate(() => window.__tree.limbs.exitControl());
    await wait(1200);
  }
  // Branch leaves (leaf-card sprigs, leafSprig.ts): grow every branch out a few metres, view the tree from outside.
  await page.evaluate(() => {
    let k = 0;
    for (const l of window.__tree.limbs.network.ofKind('branch')) {
      const a = 0.9 * k++;
      const dir = l.points[0].clone().set(Math.cos(a), 0.45, Math.sin(a)).normalize();
      for (let s = 0; s < 30; s++) l.extend(dir, 0.08);
    }
    const R = window.__tree.rig;
    R.restore({ yaw: R.state.yaw, pitch: -12, mode: 'canopy' });
  });
  await wait(2000);
  await shot('ll-leaves');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('limbLook OK');
