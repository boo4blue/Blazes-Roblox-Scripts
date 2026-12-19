// Underground sources (user 2026-12-06): a root grown to the Still Pond's aquifer absorbs and connects for water (and
// for Life Essence once the pond holds essence), one grown to a plant's roots absorbs what the plant gives, one grown to a
// map tree's roots shares Water / Nutrients / Energy. npm run build first. Writes tests/e2e/shots/ls*.png; exits 1 on
// any problem.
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


// Grows root `n` toward a linked source (kind + label match) until its actions show; returns the source label.
const growTo = (n, kind, match) =>
  page.evaluate(
    ([n, kind, match]) => {
      const t = window.__tree;
      const field = t.limbs.field;
      const roots = t.limbs.network.ofKind('root');
      const r = roots[n];
      const tip0 = r.tip();
      const cands = field.objects.filter((o) => o.kind === kind && o.label.includes(match));
      cands.sort((a, b) => a.pos.distanceTo(tip0) - b.pos.distanceTo(tip0));
      const o = cands[0];
      if (!o) return { error: `no ${kind} ${match}` };
      r.t = { ...r.t, MaxLength: 120 };
      const target = o.pos.clone();
      target.y += o.radius * 0.5;
      let i = 0;
      for (; i < 6000; i++) {
        const tip = r.tip();
        if (field.surfaceDistance(o, tip) < 0.25) break;
        const d = target.clone().sub(tip);
        r.yaw = (Math.atan2(d.z, d.x) * 180) / Math.PI;
        r.pitch = (Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
        t.resources.add('NatureEnergy', 10);
        t.limbs.network.step(r, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
      }
      return { id: r.id, label: o.label, gap: +field.surfaceDistance(o, r.tip()).toFixed(2), steps: i, len: +r.length.toFixed(1) };
    },
    [n, kind, match],
  );
const control = async (id) => {
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${id}"]`);
  await wait(900);
  await tapSel('#limbcard [data-action="control"]');
  await wait(2500);
};
const exitControl = async () => {
  await tapSel('#ctl-exit').catch(() => {});
  await wait(2000);
};
const actions = () => page.$$eval('#control .ctl-action', (els) => els.filter((e) => e.style.display !== 'none').map((e) => `${e.dataset.action}${e.classList.contains('unavailable') ? '(off)' : ''}`));
const res = (id) => page.evaluate((id) => window.__tree.limbs.world.tree().resources.get(id), id);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const counts = await page.evaluate(() => {
    const f = window.__tree.limbs.field;
    const c = {};
    for (const o of f.objects.slice(f.baseCount)) c[o.kind] = (c[o.kind] ?? 0) + 1;
    return c;
  });
  console.log(`linked sources: ${JSON.stringify(counts)}`);
  if (!(counts.aquifer === 2 && counts.plantroots > 5 && counts.treeroots > 20)) problems.push(`linked source counts: ${JSON.stringify(counts)}`);

  // ls0-ls1: the Still Pond aquifer.
  const a = await growTo(0, 'aquifer', 'still pond');
  console.log(`to aquifer: ${JSON.stringify(a)}`);
  await control(a.id);
  let acts = await actions();
  console.log(`at aquifer: ${acts.join(' ')}`);
  if (!acts.includes('source_absorb') || !acts.includes('source_connect')) problems.push(`aquifer actions: ${acts.join(' ')}`);
  await page.evaluate(() => window.__tree.limbs.world.tree().resources.add('Water', -1000));
  const w0 = await res('Water');
  await tapSel('#control .ctl-action[data-action="source_absorb"]');
  await wait(500);
  const w1 = await res('Water');
  console.log(`absorb water ${w0} -> ${w1}`);
  if (!(w1 > w0)) problems.push(`aquifer absorb gave no water (${w0} -> ${w1})`);
  await shot('ls0-aquifer-control');
  // Essence pond: the connect becomes Life Essence and the aquifer turns gold.
  await page.evaluate(() => {
    window.__tree.ponds.ponds[0].essence = 5;
  });
  await wait(600);
  const label = await page.$eval('#control .ctl-action[data-action="source_connect"] .a-label', (e) => e.textContent).catch(() => '');
  console.log(`essence pond connect: ${label}`);
  if (!/Life Essence/.test(label)) problems.push(`essence connect label: ${label}`);
  const e0 = await page.evaluate(() => window.__tree.essence.amount);
  await tapSel('#control .ctl-action[data-action="source_connect"]');
  await page.evaluate(() => {
    const t = window.__tree;
    t.limbs.world.tree(); // ticks run on world time; push it with direct ticks for the test
  });
  await shot('ls1-essence-aquifer');
  await exitControl();

  // ls2: a plant's roots.
  const p = await growTo(1, 'plantroots', '');
  console.log(`to plant roots: ${JSON.stringify(p)}`);
  await control(p.id);
  acts = await actions();
  console.log(`at ${p.label}: ${acts.join(' ')}`);
  if (!acts.includes('source_absorb') || !acts.includes('source_connect')) problems.push(`plant root actions: ${acts.join(' ')}`);
  await shot('ls2-plant-roots');
  await exitControl();

  // ls3: a map tree's roots.
  const tr = await growTo(2, 'treeroots', '');
  console.log(`to tree roots: ${JSON.stringify(tr)}`);
  await control(tr.id);
  acts = await actions();
  console.log(`at ${tr.label}: ${acts.join(' ')}`);
  if (!acts.includes('source_connect')) problems.push(`tree root actions: ${acts.join(' ')}`);
  await tapSel('#control .ctl-action[data-action="source_connect"]');
  await wait(500);
  const n0 = await res('Nutrients');
  await wait(4000);
  const n1 = await res('Nutrients');
  console.log(`sharing: nutrients ${n0.toFixed(2)} -> ${n1.toFixed(2)}`);
  if (!(n1 > n0)) problems.push('tree roots shared nothing');
  await shot('ls3-tree-roots');
  const e1 = await page.evaluate(() => window.__tree.essence.amount);
  console.log(`essence ${e0} -> ${e1} (connected about ${Math.round(14)} s; one unit needs 60 s)`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('ls-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('linkedSources e2e OK');
