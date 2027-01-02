// Headless check of the spirit's Dash button, on foot and flying (npm run build first).
// Writes tests/e2e/shots/sd*.png; exits 1 on any problem.
// where the camera looks climbs high, holds level, dives and lands; Return brings the tree's panel back.
// Writes tests/e2e/shots/sh*.png; exits 1 on any problem.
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
// The control view reads the keyboard / joystick every frame: hold W to go forward.
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));


const pos = () => page.evaluate(() => ({ x: window.__tree.spirit.x, z: window.__tree.spirit.z, t: window.__tree.clock.worldTime }));
const dashBtn = () => page.locator('.ctl-action[data-action="spirit:dash"]:visible');
// Metres per world second over `ms` of holding W, after optionally tapping Dash.
// m per world second while holding W: `dash` taps the button, then it measures only the frames the dash is on.
const speedOver = async (ms, dash) => {
  await move(true);
  await wait(400); // up to speed and turned
  let v;
  if (dash) {
    const watch = page.evaluate(() => new Promise((res) => {
      const g = window.__tree;
      let first = null;
      let last = null;
      const t0 = performance.now();
      const step = () => {
        const on = g.spirit.dash.active(g.clock.worldTime);
        const p = { x: g.spirit.x, z: g.spirit.z, t: g.clock.worldTime };
        if (on) {
          if (!first) first = p;
          last = p;
        }
        if ((first && !on) || performance.now() - t0 > 3000) return res(first && last && last.t > first.t ? Math.hypot(last.x - first.x, last.z - first.z) / (last.t - first.t) : 0);
        requestAnimationFrame(step);
      };
      step();
    }));
    const b = await dashBtn().boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    v = await watch;
  } else {
    const a = await pos();
    await wait(ms);
    const c = await pos();
    v = Math.hypot(c.x - a.x, c.z - a.z) / Math.max(c.t - a.t, 1e-6);
  }
  await move(false);
  return v;
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) o.setLevel(1);
    g.beast.grant('spirit_servant');
  });
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.setMode('guard');
    const tr = g.forest.sapling.trunk;
    g.spirit.x = tr[0] + 20;
    g.spirit.z = tr[2];
    g.spirit.heading = 0;
    g.spirit.goal = null;
    g.possession.startSpirit();
  });
  await wait(2500);
  const D = await page.evaluate(() => window.__tree.spirit.t.Dash);

  // 1. The button: ready, with its numbers.
  if ((await dashBtn().count()) !== 1) throw new Error('no Dash button');
  const ready = await dashBtn().innerText();
  if (!/Dash/.test(ready) || !new RegExp(`×${D.SpeedMultiplier}`).test(ready)) problems.push(`dash button: ${ready}`);
  await shot('sd1-button');

  // 2. On foot: a dash moves her about SpeedMultiplier times faster over its Seconds.
  const walk = await speedOver(D.Seconds * 1000, false);
  await wait((D.Seconds + D.CooldownSeconds) * 1000 + 300);
  const dash = await speedOver(D.Seconds * 1000 * 0.8, true);
  console.log(`on foot: ${walk.toFixed(2)} m/s, dashing ${dash.toFixed(2)} m/s`);
  if (!(dash > walk * D.SpeedMultiplier * 0.8)) problems.push(`ground dash not faster: ${walk} -> ${dash}`);
  // Right after: cooling down, greyed with the seconds left.
  await wait(100);
  const cd = await dashBtn().innerText();
  if (!/Ready in \d+\.\d s/.test(cd)) problems.push(`cooldown text: ${cd}`);
  await shot('sd2-cooldown');

  // 3. Flying: the same burst on top of flight speed.
  await wait((D.CooldownSeconds + 0.5) * 1000);
  const r = await act('spirit:fly');
  if (r) problems.push(`fly: ${r}`);
  await wait(2500);
  const fly = await speedOver(D.Seconds * 1000, false);
  await wait((D.Seconds + D.CooldownSeconds) * 1000 + 300);
  const flyDash = await speedOver(D.Seconds * 1000 * 0.8, true);
  console.log(`flying: ${fly.toFixed(2)} m/s, dashing ${flyDash.toFixed(2)} m/s`);
  if (!(flyDash > fly * D.SpeedMultiplier * 0.8)) problems.push(`air dash not faster: ${fly} -> ${flyDash}`);
  await wait(150);
  await shot('sd3-air-dash');

  // 4. In a body: no Dash button.
  await act('spirit:fly');
  await wait(2000);
  const took = await page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    const hare = g.forest.interactables.find((o) => o.id === 'animal_hare' && o.isCreatureForm() && o.isAvailable());
    const i = g.forest.interactables.indexOf(hare);
    g.forest.props[i].root.position.set(s.x + 1, g.forest.ground(s.x + 1, s.z), s.z);
    return new Promise((res) => setTimeout(() => res(s.possess(hare, true)), 800));
  });
  if (took) problems.push(`possess: ${took}`);
  await wait(1500);
  if ((await dashBtn().count()) !== 0) problems.push('Dash button shows in a body');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('sd-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit dash e2e OK');
