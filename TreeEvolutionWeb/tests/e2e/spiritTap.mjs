// Headless check of the spirit's tap-to-act (npm run build first): while steering her, tap a plant ->
// her card -> Absorb -> she goes, carries it back and the tree's stock grows; tap a wild hare -> Spirit
// Bolt hits it; Possess through the card; the joystick cancels a trip; Info opens the tree's card.
// Writes tests/e2e/shots/st*.png; exits 1 on any problem.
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
const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');
/** Screen point (CSS px) of an interactable's focus point, null when off screen. */
const screenOf = (i) =>
  page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables[i];
    const v = g.camera.position.clone().set(...it.focusPoint()).project(g.camera);
    if (v.z > 1 || Math.abs(v.x) > 0.9 || Math.abs(v.y) > 0.9) return null;
    const r = g.canvas.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }, i);
const tapThing = async (i) => {
  const p = await screenOf(i);
  if (!p) throw new Error(`object ${i} is off screen`);
  await page.touchscreen.tap(p.x, p.y);
  await wait(400);
};
const until = async (fn, seconds) => {
  for (let k = 0; k < seconds * 4; k++) {
    if (await fn()) return true;
    await wait(250);
  }
  return false;
};
/** Puts her `dist` m west of world point (x, z), facing it, and (re)starts control. */
const placeFacing = (x, z, dist) =>
  page.evaluate(
    ([x, z, dist]) => {
      const g = window.__tree;
      if (g.possession.steeringSpirit) g.possession.exit();
      const s = g.spirit;
      s.x = x - dist;
      s.z = z;
      s.heading = 0;
      s.goal = null;
      g.possession.startSpirit();
    },
    [x, z, dist],
  );
/** placeFacing at a creature's current position (it wanders). */
const placeNear = async (i, dist) => {
  const p = await page.evaluate((i) => {
    const r = window.__tree.forest.props[i].root.position;
    return { x: r.x, z: r.z };
  }, i);
  await placeFacing(p.x, p.z, dist);
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) {
      o.setLevel(1);
      o.heal();
    }
    g.beast.grant('spirit_servant');
    g.spirit.setMode('guard');
  });
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);

  // 1. The sunpetal farthest from the trunk: tap it -> her card -> Absorb.
  const plant = await page.evaluate(() => {
    const g = window.__tree;
    const tr = g.forest.sapling.trunk;
    const ok = (o) => o.id === 'plant_sunpetal' && o.isAvailable() && o.amount('NatureEnergy') > 0;
    let best = -1;
    let bestD = 0;
    g.forest.interactables.forEach((o, i) => {
      if (!ok(o)) return;
      const [x, , z] = o.origin();
      const d = Math.hypot(x - tr[0], z - tr[2]);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0) return null;
    const [x, , z] = g.forest.interactables[best].origin();
    return { i: best, x, z, d: bestD, before: g.resources.get('NatureEnergy') };
  });
  if (!plant)
    throw new Error(
      `no sunpetal found: ${await page.evaluate(() => {
        const g = window.__tree;
        const tr = g.forest.sapling.trunk;
        return JSON.stringify(g.forest.interactables.filter((o) => !o.isCreatureForm()).slice(0, 40).map((o) => [o.id, o.isAvailable(), Math.round(Math.hypot(o.origin()[0] - tr[0], o.origin()[2] - tr[2]))]));
      })}`,
    );
  console.log(`sunpetal ${plant.d.toFixed(1)} m from the trunk`);
  await placeFacing(plant.x, plant.z, 7);
  await wait(2000);
  await tapThing(plant.i);
  st = await S();
  const card = await page.locator('#spirit-tapcard').innerText().catch(() => '');
  if (!st.tapCard || !/Absorb/.test(card) || !/Go \d/.test(card) || !/Info/.test(card)) problems.push(`plant card: open=${st.tapCard} ${card.slice(0, 300)}`);
  await shot('st1-plant-card');
  await tapSel('#spirit-tapcard [data-tap="collect:absorb"]');
  await wait(700);
  st = await S();
  if (!/Absorb/.test(st.trip)) problems.push(`no trip: ${JSON.stringify(st.trip)}`);
  await shot('st2-going');
  if (!(await until(async () => (await S()).carrying > 0, 15))) problems.push('she never picked anything up');
  else {
    const hud = await page.locator('#spirit-hud').innerText();
    if (!/[\d.]*[1-9][\d.]* \/ 30/.test(hud)) problems.push(`her storage bar: ${hud}`);
    await shot('st3-carrying');
  }
  const delivered = await until(async () => (await S()).carrying === 0, 40);
  const after = await page.evaluate(() => window.__tree.resources.get('NatureEnergy'));
  console.log(`Nature Energy ${plant.before.toFixed(1)} -> ${after.toFixed(1)}`);
  if (!delivered || !(after > plant.before)) problems.push(`not delivered: carrying=${(await S()).carrying} energy ${plant.before} -> ${after}`);
  await shot('st4-delivered');

  // 2. A wild hare ahead: Spirit Bolt from the card.
  const hare = await page.evaluate(() => {
    const g = window.__tree;
    const tr = g.forest.sapling.trunk;
    let i = -1;
    let bestD = Infinity;
    g.forest.interactables.forEach((it, k) => {
      if (!(it.levelDef() && it.isCreatureForm() && it.isAvailable() && !it.away && !g.bonds.isFriendly(it) && it.id === 'animal_hare' && g.forest.props[k].root)) return;
      const p = g.forest.props[k].root.position;
      const d = Math.hypot(p.x - tr[0], p.z - tr[2]);
      if (d < bestD) {
        bestD = d;
        i = k;
      }
    });
    const it = g.forest.interactables[i];
    it.setLevel(5); // survives a bolt; above her level, so Possess needs it weakened
    it.heal();
    const p = g.forest.props[i].root.position;
    return { i, x: p.x, z: p.z, hp: it.getHealth() };
  });
  await placeNear(hare.i, 6);
  await wait(1500);
  await tapThing(hare.i);
  const foeCard = await page.locator('#spirit-tapcard').innerText().catch(() => '');
  if (!/Spirit Bolt/.test(foeCard) || !/Possess/.test(foeCard)) problems.push(`foe card: ${foeCard.slice(0, 300)}`);
  await shot('st5-foe-card');
  await tapSel('#spirit-tapcard [data-tap="skill:spirit_bolt"]');
  const hurt = await until(async () => page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), hare.i).then((h) => h < hare.hp), 10);
  if (!hurt) problems.push(`Spirit Bolt did not hit: ${await toastText()}`);
  await shot('st6-bolt');

  // 3. Possess another (unhurt) creature through the card, weakened quietly so it does not flee.
  const hare2 = await page.evaluate((skip) => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it, k) => k !== skip && it.levelDef() && it.isCreatureForm() && it.isAvailable() && !it.away && !g.bonds.isFriendly(it) && g.forest.props[k].root);
    const it = g.forest.interactables[i];
    it.setLevel(5);
    it.heal();
    for (let k = 0; k < 50 && it.getHealth() > it.maxHealth() * 0.25; k++) it.applyDamage(it.maxHealth() * 0.05, true);
    return i;
  }, hare.i);
  await placeNear(hare2, 4);
  await wait(1200);
  await tapThing(hare2);
  await tapSel('#spirit-tapcard [data-tap="possess"]');
  const took = await until(async () => (await S()).host === hare2, 12);
  if (!took) problems.push(`possess via card failed: ${await toastText()}`);
  await wait(800);
  await shot('st7-possessed');
  await page.evaluate(() => window.__tree.spirit.release());
  await wait(1200);

  // 4. The joystick cancels a trip.
  await tapThing(plant.i).catch(async () => {
    await placeFacing(plant.x, plant.z, 12);
    await wait(1500);
    await tapThing(plant.i);
  });
  if (await page.locator('#spirit-tapcard [data-tap="collect:absorb"]').isVisible()) {
    await tapSel('#spirit-tapcard [data-tap="collect:absorb"]');
    await wait(400);
    await page.keyboard.down('a');
    await wait(300);
    await page.keyboard.up('a');
    st = await S();
    if (st.trip) problems.push(`joystick did not cancel: ${st.trip}`);
    if (!/Stopped/.test(await toastText())) problems.push(`no cancel toast: ${await toastText()}`);
  } else problems.push('no Absorb for the cancel check');

  // 5. Info opens the tree's card for it (the action bar hides under it).
  await placeFacing(plant.x, plant.z, 5);
  await wait(1500);
  await tapThing(plant.i);
  await tapSel('#spirit-tapcard [data-tap="info"]');
  await wait(700);
  const sel = await page.evaluate(() => window.__tree.interaction.selection?.index ?? -1);
  if (sel !== plant.i) problems.push(`Info did not open its card: ${sel} (want ${plant.i})`);
  if (await page.locator('#pos-actions').isVisible()) problems.push('the action bar shows under the card');
  await shot('st8-info');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('st-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit tap e2e OK');
