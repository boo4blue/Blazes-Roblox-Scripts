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

// Underground look (user 2026-12-06 "dirty water" overhaul): grows a root towards a water pocket (topsoil / clay),
// a mineral vein and a deep rock, takes control of it and photographs each view. Writes tests/e2e/shots/ug*.png
// (HIGH=1: High quality, file names ug*-high). npm run build first; exits 1 on any problem.
const HIGH = process.env.HIGH === '1';
const tag = HIGH ? '-high' : '';

/** Grows root `index` towards the nearest object of `kind` (in its layer), stopping `stand` m short. */
const growTowards = (index, kind, stand, deep = false) =>
  page.evaluate(
    ([index, kind, stand, deep]) => {
      const t = window.__tree;
      const r = t.limbs.network.ofKind('root')[index];
      const tip0 = r.tip();
      const targets = t.limbs.field.objects.filter((o) => o.kind === kind && !o.gone && !o.link);
      // Nearest, or (deep) the nearest of the deeper half.
      targets.sort((a, b) => a.pos.distanceTo(tip0) - b.pos.distanceTo(tip0));
      if (deep) {
        const ys = targets.map((o) => o.pos.y).sort((a, b) => a - b);
        const mid = ys[Math.floor(ys.length / 2)];
        targets.splice(0, targets.length, ...targets.filter((o) => o.pos.y <= mid));
      }
      const o = targets[0];
      if (!o) return { error: `no ${kind}` };
      for (let i = 0; i < 1200; i++) {
        const tip = r.tip();
        const d = o.pos.clone().sub(tip);
        if (d.length() < stand + o.radius) break;
        r.yaw = (Math.atan2(d.z, d.x) * 180) / Math.PI;
        r.pitch = (Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
        t.resources.add('NatureEnergy', 5);
        const before = r.length;
        t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
        if (r.length === before && i > 40) break; // blocked or out of length
      }
      t.limbs.control(r);
      const g = t.forest.ground;
      return { kind, id: r.id, len: +r.length.toFixed(1), depth: +(g(r.tip().x, r.tip().z) - r.tip().y).toFixed(2), gap: +(r.tip().distanceTo(o.pos) - o.radius).toFixed(2) };
    },
    [index, kind, stand, deep],
  );

try {
  if (HIGH) await page.addInitScript(() => localStorage.setItem('tree-evolution.save.v1.settings', JSON.stringify({ quality: 'high' })));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));
  const views = [
    ['ug1-water', 0, 'water', 1.6],
    ['ug2-vein', 1, 'mineral', 1.4],
    ['ug3-deep-rock', 2, 'rock', 2.2, true],
    ['ug4-crystal', 0, 'crystal', 1.4],
  ];
  for (const [name, index, kind, stand, deep] of views) {
    const s = await growTowards(index, kind, stand, deep);
    console.log(`${name}: ${JSON.stringify(s)}`);
    if (s.error) problems.push(`${name}: ${s.error}`);
    await wait(2000);
    // Phase C: root hairs on the growing tips, the tip aura + crumbs (a Sense-style pulse), trails underground.
    await page.evaluate(() => window.__tree.limbs.visuals.tipAura.pulse());
    await wait(600);
    const fx = await page.evaluate(() => {
      const v = window.__tree.limbs.visuals;
      return { hairs: v.hairs.count, aura: +v.tipAura.strength.toFixed(2), crumbs: v.tipAura.liveCrumbs };
    });
    console.log(`  phase C: ${JSON.stringify(fx)}`);
    if (fx.hairs === 0) problems.push(`${name}: no root hairs`);
    if (fx.aura < 0.5 || fx.crumbs === 0) problems.push(`${name}: tip aura not showing`);
    await shot(`${name}${tag}`);
  }
  // Underground system phase 1: root 2 is pulled back halfway; the tunnel it dug must stay open and drawn.
  const tun = await page.evaluate(() => {
    const t = window.__tree;
    const r = t.limbs.network.ofKind('root')[2];
    const oldTip = r.tip().clone();
    const before = +r.length.toFixed(2);
    for (let i = 0; i < 400 && r.length > before / 2; i++) t.limbs.network.step(r, { forward: -1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
    t.limbs.control(r);
    t.limbs.controlCamera.setView(r.yaw + 100, -25); // from the side, to see the empty tunnel past the tip
    const tn = t.limbs.tunnels;
    return { before, after: +r.length.toFixed(2), paths: tn.paths.length, open: +tn.openLength.toFixed(1), oldTipOpen: tn.openAt(oldTip), meshes: t.limbs.visuals.tunnelView.count };
  });
  console.log(`tunnels: ${JSON.stringify(tun)}`);
  if (!tun.oldTipOpen) problems.push('tunnel closed where the root was pulled back from');
  if (tun.meshes === 0) problems.push('no tunnel meshes');
  await wait(2500);
  await shot(`ug5-tunnel${tag}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot(`ug-fail${tag}`).catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('underground shots OK');
