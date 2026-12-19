// Vine Grab (user 2026-12-12): a vine grabs a hare at its tip, carries it while it grows (the hare hangs under the
// tip), Choke kills it (normal kill rewards); a too-heavy catch is greyed with both numbers. npm run build first.
// Writes tests/e2e/shots/vg-*.png; exits 1 on any problem.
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
const hold = (dx, dy, ms) =>
  page.evaluate(
    async ([dx, dy, ms]) => {
      const j = document.querySelector('#joystick');
      const r = j.getBoundingClientRect();
      const x = r.left + r.width / 2 + dx * r.width * 0.45;
      const y = r.top + r.height / 2 + dy * r.height * 0.45;
      const fire = (type) => j.dispatchEvent(new PointerEvent(type, { pointerId: 21, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      fire('pointerdown');
      await new Promise((res) => setTimeout(res, ms));
      fire('pointerup');
    },
    [dx, dy, ms],
  );
const fill = () => page.evaluate(() => window.__tree.resources.ledger.setValue('NatureEnergy', window.__tree.resources.capacity('NatureEnergy')));
// Puts the first hare right at the vine tip (its AI paused by the grab right after).
const placeHare = () =>
  page.evaluate(() => {
    const t = window.__tree;
    const L = t.limbs;
    const v = L.controlled;
    const i = t.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isCreatureForm() && it.isAvailable());
    const prop = t.forest.props[i];
    const tip = v.tip();
    prop.root.position.set(tip.x + 0.12, t.forest.ground(tip.x + 0.12, tip.z), tip.z);
    prop.root.updateMatrixWorld(true);
    return { index: t.forest.interactables[i].index, level: t.forest.interactables[i].getLevel() };
  });
const views = () => page.evaluate(() => [...document.querySelectorAll('#ctl-actions button, .ctl-action')].map((b) => b.textContent));
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const L = window.__tree.limbs;
    const v = L.network.addVine(L.ctx.space('vine'));
    L.control(v);
  });
  await wait(1500);
  await fill();
  await hold(0, -1, 1200); // a little length first
  await wait(300);
  const hare = await placeHare();
  console.log(`hare L${hare.level}`);
  await wait(250);
  const grab = await page.evaluate(() => {
    const L = window.__tree.limbs;
    L.refreshControlHud();
    return [...L.actionEnabled.entries()];
  });
  console.log(`actions ${JSON.stringify(grab)}`);
  if (!grab.some(([id, ok]) => id === 'creature_grab' && ok)) problems.push('no enabled Grab next to the hare');
  await shot('vg1-grab-button');
  await page.evaluate(() => window.__tree.limbs.doAction(window.__tree.limbs.controlled, 'creature_grab'));
  await wait(300);
  const held = await page.evaluate(() => window.__tree.limbs.controlled.carrying);
  if (held !== hare.index) problems.push(`not carrying the hare: ${held}`);
  // Carry it: grow and turn; the hare must follow the tip.
  for (let i = 0; i < 3; i++) {
    await fill();
    await hold(0.5, -1, 1000);
  }
  await wait(400);
  const follow = await page.evaluate((index) => {
    const t = window.__tree;
    const L = t.limbs;
    const i = t.forest.interactables.findIndex((it) => it.index === index);
    const p = t.forest.props[i].root.position;
    return { d: p.distanceTo(L.controlled.tip()), carrying: L.controlled.carrying, line: document.querySelector('#ctl-status .ctl-line')?.textContent ?? '' };
  }, hare.index);
  console.log(`carried: ${JSON.stringify(follow)}`);
  if (follow.carrying !== hare.index || !(follow.d < 0.6)) problems.push(`the hare did not come along: ${JSON.stringify(follow)}`);
  if (!/Holding Hare/.test(follow.line)) problems.push(`status lacks Holding: ${follow.line}`);
  await shot('vg2-carrying');
  // Side close-up of the hare hanging from the vine (render hook, test only).
  await page.evaluate((index) => {
    const t = window.__tree;
    const i = t.forest.interactables.findIndex((it) => it.index === index);
    const mid = t.forest.props[i].root.position.clone();
    mid.y += 0.15;
    const eye = mid.clone().add({ x: 0.9, y: 0.35, z: 0.9, isVector3: true });
    const r = t.gfx.renderer;
    r.__orig = r.render.bind(r);
    r.render = (scene, cam) => {
      cam.position.copy(eye);
      cam.lookAt(mid);
      cam.updateMatrixWorld();
      r.__orig(scene, cam);
    };
  }, hare.index);
  await wait(700);
  await shot('vg3-hanging');
  await page.evaluate(() => {
    const r = window.__tree.gfx.renderer;
    r.render = r.__orig;
  });
  // Choke until it dies.
  await page.evaluate(() => window.__tree.limbs.doAction(window.__tree.limbs.controlled, 'choke'));
  let dead = false;
  for (let i = 0; i < 40 && !dead; i++) {
    await fill();
    await wait(500);
    dead = await page.evaluate(() => window.__tree.limbs.controlled.carrying === null);
  }
  const after = await page.evaluate((index) => window.__tree.forest.interactables.find((it) => it.index === index).isCreatureForm(), hare.index);
  if (!dead || after) problems.push(`choke did not kill it (dead ${dead}, creature ${after})`);
  await shot('vg4-choked');
  await page.evaluate(() => window.__tree.limbs.exitControl());
  await wait(1500);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('vine grab OK');
