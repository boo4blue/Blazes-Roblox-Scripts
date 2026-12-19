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

// Bug nests (underground system phase 3): checks the three nests and their bugs, grows root 2 into the beetle burrow
// (bugs, queen, eggs, the HUD nest line), photographs the anthill from the surface, then destroys the grub warren
// (dig out + kill all) and checks it stays dead. Writes tests/e2e/shots/nest*.png (HIGH=1: High quality, *-high).
// npm run build first; exits 1 on any problem.
const HIGH = process.env.HIGH === '1';
const tag = HIGH ? '-high' : '';
try {
  if (HIGH) await page.addInitScript(() => localStorage.setItem('tree-evolution.save.v1.settings', JSON.stringify({ quality: 'high' })));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));

  const start = await page.evaluate(() => {
    const n = window.__tree.limbs.nests;
    return {
      nests: n.nests.map((x) => ({ kind: x.kind, bugs: n.members(x).filter((c) => c.alive).length, at: n.mainHall(x).toArray().map((v) => +v.toFixed(1)), top: !!x.top })),
      free: window.__tree.limbs.soil.list.filter((c) => c.nest === null).length,
    };
  });
  console.log(`start: ${JSON.stringify(start)}`);
  if (start.nests.length !== 3) problems.push(`expected 3 nests, got ${start.nests.length}`);
  if (start.free !== 0) problems.push(`${start.free} free-roaming bugs (should only come from nests)`);
  if (start.nests.some((x) => x.bugs < 2)) problems.push('a nest has no bugs');

  // Root 2 grows into the beetle burrow's main hall.
  const into = await page.evaluate(() => {
    const t = window.__tree;
    const nest = t.limbs.nests.nests.find((x) => x.kind === 'beetle');
    const goal = t.limbs.nests.mainHall(nest);
    const r = t.limbs.network.ofKind('root')[2];
    for (let i = 0; i < 2400; i++) {
      const d = goal.clone().sub(r.tip());
      if (d.length() < 0.5) break;
      r.yaw = (Math.atan2(d.z, d.x) * 180) / Math.PI;
      r.pitch = (Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
      t.resources.add('NatureEnergy', 5);
      const before = r.length;
      t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
      t.limbs.dirt.update(t.limbs.network.limbs);
      if (r.length === before && i > 60) return { blocked: r.blockReason, gap: +d.length().toFixed(2), len: +r.length.toFixed(1) };
    }
    t.limbs.control(r);
    const q = t.limbs.nests.queenHall(nest);
    const tip = r.tip();
    t.limbs.controlCamera.setView((Math.atan2(q.z - tip.z, q.x - tip.x) * 180) / Math.PI, -18);
    return { gap: +goal.distanceTo(r.tip()).toFixed(2), len: +r.length.toFixed(1), inAir: t.limbs.dirt.isAir(r.tip()) };
  });
  console.log(`into burrow: ${JSON.stringify(into)}`);
  if (into.blocked !== undefined) problems.push(`root could not reach the beetle burrow: ${into.blocked}`);
  await wait(3000);
  const hud = await page.evaluate(() => {
    const el = document.querySelector('#ctl-status .ctl-nest');
    const t = window.__tree;
    const nest = t.limbs.nests.nests.find((x) => x.kind === 'beetle');
    const hunting = t.limbs.nests.members(nest).filter((c) => c.alive && c.target).length;
    return { text: el?.textContent ?? '', shown: !!el && el.style.display !== 'none', hunting, eggs: t.limbs.visuals.nestView.eggs, dirtMeshes: t.limbs.visuals.dirtView.count };
  });
  console.log(`hud: ${JSON.stringify(hud)}`);
  if (!hud.shown || !/Beetle Burrow · Dug [\d.]+\/[\d.]+ m³ · Beetles \d+\/\d+ · Beetle Matriarch alive/.test(hud.text)) problems.push(`nest line wrong: "${hud.text}"`);
  if (hud.hunting === 0) problems.push('no beetle is going for the root in its nest');
  if (hud.eggs === 0) problems.push('no eggs drawn');
  await shot(`nest1-burrow${tag}`);

  // The anthill, from the surface.
  const hill = await page.evaluate(() => {
    const t = window.__tree;
    t.limbs.exitControl();
    const nest = t.limbs.nests.nests.find((x) => x.kind === 'ant');
    return { top: nest.top.toArray(), hills: t.limbs.visuals.nestView.anthills };
  });
  await wait(2500);
  await page.evaluate((top) => {
    const g = window.__tree;
    const noop = () => false;
    g.rig.update = noop;
    g.limbs.updateCamera = noop;
    g.possession.updateCamera = noop;
    const h = (x, z) => g.forest.ground(x, z);
    g.camera.position.set(top[0] + 2.2, h(top[0] + 2.2, top[2] + 2.2) + 1.6, top[2] + 2.2);
    g.camera.lookAt(top[0], top[1] + 0.2, top[2]);
  }, hill.top);
  await wait(1500);
  console.log(`anthill: ${JSON.stringify(hill)}`);
  if (hill.hills !== 1) problems.push(`expected 1 anthill, got ${hill.hills}`);
  await shot(`nest2-anthill${tag}`);

  // Destroy the grub warren: dig it out, kill everything; it must stay dead.
  const clear = await page.evaluate(async () => {
    const t = window.__tree;
    const ns = t.limbs.nests;
    const nest = ns.nests.find((x) => x.kind === 'grub');
    for (const h of nest.chamber.spec.halls) t.limbs.dirt.dig(ns.mainHall(nest).set(h[0], h[1], h[2]), h[3] + 0.9);
    t.limbs.dirt.dig(ns.mainHall(nest), 2.2);
    for (const c of ns.members(nest)) if (c.alive) t.limbs.soil.damage(c, 1e9);
    // Record toasts from here on (the toast element only shows one at a time).
    window.__toasts = [];
    const seen = new MutationObserver(() => window.__toasts.push(document.body.innerText.match(/[^\n]*destroyed[^\n]*/)?.[0] ?? ''));
    seen.observe(document.body, { subtree: true, childList: true, characterData: true });
    await new Promise((r) => setTimeout(r, 1500));
    const after = { cleared: nest.cleared, dug: +ns.dugM3(nest).toFixed(1), text: ns.describe(nest) };
    await new Promise((r) => setTimeout(r, 1500));
    after.stillDead = ns.members(nest).every((c) => !c.alive);
    return after;
  });
  console.log(`clear: ${JSON.stringify(clear)}`);
  if (!clear.cleared) problems.push('grub warren not destroyed after dig out + kill all');
  if (!clear.stillDead) problems.push('a destroyed nest bred again');
  const toasts = await page.evaluate(() => window.__toasts ?? []);
  if (!toasts.some((x) => x.includes('Grub Warren destroyed'))) problems.push(`no "destroyed" toast (${JSON.stringify(toasts)})`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot(`nest-fail${tag}`).catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('nest shots OK');
