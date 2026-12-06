// Quick headless check of the Evolution upgrade list and the Taproot button (npm run build first).
// Writes tests/e2e/shots/u*.png; exits 1 on any problem.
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

// Tree Status > Upgrades is a drawn tree: a part's upgrades show after tapping that part (Back returns).
const PART = { deep_roots: 'roots', thorned_roots: 'roots', hungry_roots: 'roots', taproot: 'roots', heartwood: 'trunk', ironbark: 'trunk', regrowth: 'trunk', verdant_aura: 'trunk', seed_nurture: 'trunk', wild_boughs: 'branches', long_boughs: 'branches', forked_growth: 'subbranches', broad_leaves: 'leaves', lush_canopy: 'leaves', creeping_vines: 'vines', long_vines: 'vines', fast_roots: 'roots', fast_boughs: 'branches', fast_vines: 'vines' };
const openPart = async (part) => {
  const open = await page.evaluate(() => document.querySelector('#status .up-body')?.classList.contains('part-open'));
  if (open) {
    await tapSel('#status [data-back]');
    await wait(250);
  }
  await tapSel(`#status .tp-part-btn[data-part="${part}"]`);
  await wait(300);
};
const buyUp = async (id) => {
  const vis = await page.locator(`[data-upgrade="${id}"]`).isVisible();
  if (!vis) await openPart(PART[id]);
  await page.locator(`[data-upgrade="${id}"]`).scrollIntoViewIfNeeded();
  await tapSel(`[data-upgrade="${id}"]`);
  await wait(300);
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  await page.evaluate(() => window.__tree.evolution.add(100, 'quest'));
  await wait(3500);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="upgrades"]');
  await wait(400);
  // The whole tree: every part listed, no rows shown; every upgrade sits on a part.
  const parts = await page.locator('#status .tp-part-btn').allInnerTexts();
  if (parts.length !== 6 || !/Roots/.test(parts[0])) problems.push(`part list: ${parts}`);
  if (await page.locator('[data-upgrade="ironbark"]').isVisible()) problems.push('rows visible on the whole tree');
  const unplaced = await page.evaluate((map) => window.__tree.upgrades.defs.map((d) => d.Id).filter((id) => !map[id]), PART);
  if (unplaced.length) problems.push(`upgrades on no part in the test map: ${unplaced}`);
  await shot('u1-tree-picture');
  // Tap the leaves on the drawing: lit, others dimmed, its two upgrades shown, Back returns.
  await tapSel('#status .tree-picture [data-part="leaves"] circle');
  await wait(400);
  const lit = await page.evaluate(() => ({
    on: [...document.querySelectorAll('#status .tp-part.on')].map((g) => g.dataset.part),
    dim: document.querySelectorAll('#status .tp-part.dim').length,
    title: document.querySelector('#status .tp-title').textContent,
    rows: [...document.querySelectorAll('#status .tp-partview .st-row')].filter((r) => r.style.display !== 'none').map((r) => r.dataset.row),
  }));
  if (lit.on.join() !== 'leaves' || lit.dim !== 5 || lit.title !== 'Leaves' || lit.rows.join() !== 'broad_leaves,lush_canopy') problems.push(`leaves tap: ${JSON.stringify(lit)}`);
  await shot('u1b-leaves');
  await tapSel('#status [data-back]');
  await wait(300);
  if (await page.locator('#status .tp-part.on').count()) problems.push('part still lit after Back');
  const ids = ['wild_boughs', 'hungry_roots', 'taproot', 'regrowth', 'ironbark'];
  for (const id of ids) await buyUp(id);
  await buyUp('ironbark'); // level 2: unlimited, costs x1.6
  const lv = await page.evaluate((list) => list.map((id) => window.__tree.upgrades.level(id)), ids);
  if (lv.join() !== '1,1,1,1,2') problems.push(`levels after buying: ${lv}`);
  await shot('u2-upgrades-bought');
  // The new branch / leaf upgrades change the growth rules.
  for (const id of ['long_boughs', 'lush_canopy', 'forked_growth']) await buyUp(id);
  await wait(500);
  const grow = await page.evaluate(() => {
    const t = window.__tree;
    const n = t.limbs.network;
    const b = n.ofKind('branch')[0];
    return { split: n.mods.splitChildren, leaves: n.mods.leafDensity, max: n.maxLength(b, 0, t.upgrades.bonus('BranchReach')), base: b.t.MaxLength, splitCount: n.splitCount(b), tips: n.maxTips('branch') };
  });
  console.log(`growth after new upgrades: ${JSON.stringify(grow)}`);
  if (grow.split !== 1 || Math.abs(grow.leaves - 0.25) > 1e-9 || Math.abs(grow.max - grow.base * 1.15) > 1e-6 || grow.splitCount !== 3) problems.push(`new upgrades: ${JSON.stringify(grow)}`);
  await shot('u2b-subbranches');
  // Vines (phase 4): tap the vines on the drawing, buy two vines and Long Vines; they sprout at the trunk base.
  await tapSel('#status [data-back]');
  await wait(300);
  await tapSel('#status .tree-picture [data-part="vines"] .tp-hit');
  await wait(400);
  const vinePart = await page.evaluate(() => ({
    on: [...document.querySelectorAll('#status .tp-part.on')].map((g) => g.dataset.part).join(),
    title: document.querySelector('#status .tp-title').textContent,
    rows: [...document.querySelectorAll('#status .tp-partview .st-row')].filter((r) => r.style.display !== 'none').map((r) => r.dataset.row).join(),
  }));
  if (vinePart.on !== 'vines' || vinePart.title !== 'Vines' || vinePart.rows !== 'creeping_vines,long_vines,fast_vines') problems.push(`vines tap: ${JSON.stringify(vinePart)}`);
  for (const id of ['creeping_vines', 'creeping_vines', 'long_vines']) await buyUp(id);
  await shot('u2c-vines-part');
  await tapSel('button[aria-label="Close status"]');
  await wait(500);
  const vines = await page.evaluate(() => {
    const t = window.__tree;
    const n = t.limbs.network;
    const vs = n.ofKind('vine');
    t.resources.add('NatureEnergy', 100);
    // Grow both vines out so they show in the picture.
    for (const v of vs) for (let i = 0; i < 160; i++) n.step(v, { forward: 1, turn: 0, vertical: 0 }, 0.05, t.limbs.ctx);
    return {
      count: n.vineCount(),
      lens: vs.map((v) => +v.length.toFixed(2)),
      maxY: Math.max(...vs.flatMap((v) => v.points.map((p) => p.y - t.forest.ground(p.x, p.z)))),
      max: n.maxLength(vs[0], 0, 0, t.upgrades.bonus('VineReach')),
      base: vs[0].t.MaxLength,
    };
  });
  console.log(`vines: ${JSON.stringify(vines)}`);
  if (vines.count !== 2 || Math.abs(vines.max - vines.base * 1.2) > 1e-6 || vines.lens.some((l) => l < 2) || vines.maxY > 0.6) problems.push(`vines: ${JSON.stringify(vines)}`);
  await wait(800);
  await shot('u2d-vines-world');
  // The Roots & Branches map draws the vines (teal) and lists them.
  await tapSel('#net-open');
  await wait(800);
  const vineRows = await page.evaluate(() => [...document.querySelectorAll('#network .net-row')].map((r) => r.textContent).filter((t) => /Vine/.test(t)).length);
  if (vineRows !== 2) problems.push(`vine rows in the map list: ${vineRows}`);
  await shot('u2e-vines-map');
  // Control Vine 1: the camera goes to it (shows the vine and its leaves in 3D).
  const vineId = await page.evaluate(() => window.__tree.limbs.network.ofKind('vine')[0].id);
  await tapSel(`#network .net-row[data-limb="${vineId}"] button`);
  await wait(2500);
  const ctl = await page.evaluate(() => ({ mode: window.__tree.limbs.mode, kind: window.__tree.limbs.controlled?.kind }));
  if (ctl.kind !== 'vine') problems.push(`control a vine: ${JSON.stringify(ctl)}`);
  await shot('u2f-vine-control');
  await page.evaluate(() => window.__tree.limbs.exitControl?.());
  await wait(1500);

  const g = await page.evaluate(() => window.__tree.debugGrowth());
  const root = g.limbs.find((l) => l.kind === 'root');
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${root.id}"]`);
  await wait(900);
  if ((await page.locator('#limbcard [data-action="taproot"]').count()) === 0) problems.push('no Make Taproot on a root card');
  await shot('u3-root-card');
  await tapSel('#limbcard [data-action="taproot"]');
  await wait(700);
  const body = await page.locator('#limbcard').innerText();
  if (!/Taproot · [\d.]+ m deep/.test(body)) problems.push(`card has no Taproot line: ${body.replace(/\n/g, ' | ')}`);
  if (!/Tips \d+ \/ \d+|Inspect/.test(body)) problems.push('card body missing');
  await shot('u4-taproot');
  const saved = await page.evaluate(() => {
    window.__tree.save?.();
    return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.includes('tree')) ?? '') ?? '{}').growth?.taproot;
  });
  console.log(`saved taproot id: ${saved} (root ${root.id})`);

  // Verdant Aura: buy 2 levels, the ring shows around the trunk, Mana regen rises, wild creatures slow inside.
  await tapSel('#status button[aria-label="Close status"]');
  await wait(500);
  const manaBefore = await page.evaluate(() => window.__tree.resources.regenPerSecond('Mana'));
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="upgrades"]');
  await wait(400);
  for (let i = 0; i < 2; i++) await buyUp('verdant_aura');
  await shot('u5-aura-row');
  await tapSel('button[aria-label="Close status"]');
  await wait(800);
  const aura = await page.evaluate(() => {
    const t = window.__tree;
    const tr = t.forest.sapling.trunk;
    const wild = t.forest.interactables.find((it) => it.isCreatureForm() && !t.bonds.isFriendly(it));
    return {
      radius: t.aura.radius(),
      ring: t.auraRing.group.visible,
      mana: t.resources.regenPerSecond('Mana'),
      slow: wild ? t.aura.speedFactor(tr[0] + 1, tr[2], wild) : null,
    };
  });
  console.log(`aura: ${JSON.stringify(aura)} (Mana regen before ${manaBefore})`);
  if (!(aura.radius > 3.9 && aura.ring)) problems.push(`aura ring not up: ${JSON.stringify(aura)}`);
  if (!(aura.mana > manaBefore * 1.15)) problems.push(`aura did not raise Mana regen: ${manaBefore} -> ${aura.mana}`);
  if (aura.slow !== null && Math.abs(aura.slow - 0.8) > 1e-6) problems.push(`wild creature speed inside aura ${aura.slow}, expected 0.8`);
  // Look down at the trunk from above so the ring is in view.
  await page.evaluate(() => window.__tree.rig.restore({ yaw: window.__tree.rig.state.yaw, pitch: -60, mode: 'canopy' }));
  await wait(1500);
  await shot('u6-aura-ring');

  // Seed Nurture: buy it, keep two buried seeds, plant one from a branch tip, grow the helper tree.
  await page.evaluate(() => window.__tree.rig.restore({ yaw: window.__tree.rig.state.yaw, pitch: 0, mode: 'eye' }));
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="upgrades"]');
  await wait(400);
  await buyUp('seed_nurture');
  await shot('u7-seed-row');
  await tapSel('button[aria-label="Close status"]');
  await wait(500);
  // Two buried seeds delivered (the delivery itself is covered by the main e2e), and a branch grown out past
  // the trunk spacing so it can plant.
  const prep = await page.evaluate(() => {
    const t = window.__tree;
    t.limbs.world.keepSeed();
    t.limbs.world.keepSeed();
    t.resources.add('NatureEnergy', 100);
    const tr = t.forest.sapling.trunk;
    const b = t.limbs.network.ofKind('branch')[0];
    const flat = () => Math.hypot(b.tip().x - tr[0], b.tip().z - tr[2]);
    for (let i = 0; i < 400 && flat() < 2; i++) t.limbs.network.step(b, { forward: 1, turn: 0, vertical: -0.3 }, 0.05, t.limbs.ctx);
    return { id: b.id, dist: flat(), stock: t.seeds.stock };
  });
  console.log(`seed prep: ${JSON.stringify(prep)}`);
  if (prep.stock !== 2) problems.push(`seeds not kept: ${prep.stock}`);
  await tapSel('#net-open');
  await wait(800);
  await tapSel(`#network .net-row[data-limb="${prep.id}"]`);
  await wait(900);
  await tapSel('#limbcard [data-action="control"]');
  await wait(1500);
  if ((await page.locator('#control .ctl-action[data-action="plant_seed"]:visible').count()) === 0) problems.push('no Plant Seed in the branch control HUD');
  await shot('u8-plant-seed-button');
  await tapSel('#control .ctl-action[data-action="plant_seed"]');
  await wait(2500);
  const planted = await page.evaluate(() => ({ stock: window.__tree.seeds.stock, trees: window.__tree.seeds.trees.length, falling: window.__tree.seeds.falling.length }));
  console.log(`planted: ${JSON.stringify(planted)}`);
  if (planted.stock !== 1 || planted.trees + planted.falling !== 1) problems.push(`planting failed: ${JSON.stringify(planted)}`);
  await tapSel('#ctl-exit').catch(() => {});
  await wait(1500);
  // Halfway, then grown (world time skipped through the system itself).
  const regen0 = await page.evaluate(() => window.__tree.resources.regenPerSecond('Mana'));
  await page.evaluate(() => window.__tree.seeds.tick(window.__tree.seeds.growSeconds() * 0.5));
  await wait(500);
  await page.evaluate(() => window.__tree.rig.restore({ yaw: window.__tree.rig.state.yaw, pitch: -60, mode: 'canopy' }));
  await wait(1500);
  await shot('u9-helper-growing');
  await page.evaluate(() => window.__tree.seeds.tick(window.__tree.seeds.growSeconds()));
  await wait(1200);
  await shot('u10-helper-grown');
  const regen1 = await page.evaluate(() => window.__tree.resources.regenPerSecond('Mana'));
  console.log(`Mana regen ${regen0} -> ${regen1} with a grown helper`);
  if (!(regen1 > regen0 + 1e-6)) problems.push(`grown helper did not add regen: ${regen0} -> ${regen1}`);
  await tapSel('#essence-open');
  await wait(800);
  const seedRow = await page.locator('#seed-stock').innerText();
  if (!/1 seed · 1 helper tree/.test(seedRow)) problems.push(`essence card seed row: ${seedRow}`);
  await page.locator('#seed-stock').scrollIntoViewIfNeeded();
  await shot('u11-essence-seeds');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('u-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('upgrades e2e OK');
