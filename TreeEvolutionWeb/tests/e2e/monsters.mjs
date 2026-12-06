// Headless check of the tamed monster management screen (npm run build first).
// Writes tests/e2e/shots/mm*.png; exits 1 on any problem.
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


const toasts = [];
const watchToasts = () => page.evaluate(() => {
  window.__toasts = [];
  const t = document.getElementById('toast');
  new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true });
});
const seen = () => page.evaluate(() => window.__toasts.join(' | '));
const order = (i) => page.evaluate((i) => window.__tree.orders.get(window.__tree.forest.interactables[i]), i);
const auto = (i) => page.evaluate((i) => window.__tree.orders.isAutoFight(window.__tree.forest.interactables[i]), i);
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const isOpen = () => page.evaluate(() => document.getElementById('monsters').classList.contains('open'));
const act = async (id) => {
  const bulk = await page.evaluate(() => getComputedStyle(document.querySelector('#monsters .ms-bulk')).display !== 'none');
  await tapSel(`#monsters ${bulk ? '.ms-bulk' : '.ms-detail'} [data-act="${id}"]`);
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await watchToasts();
  // Three friends by the trunk (a Lv 6 hare with 5 unspent points, a Lv 10 glowmoth, a Lv 2 hare); the rest wild Lv 1, far off.
  const ids = await page.evaluate(() => {
    const g = window.__tree;
    const list = g.forest.interactables.map((it, i) => ({ it, i })).filter((x) => x.it.isCreatureForm() && x.it.isAvailable());
    const hares = list.filter((x) => x.it.id === 'animal_hare');
    const moth = list.find((x) => x.it.id === 'animal_glowmoth');
    const [pet, pet2] = hares;
    g.bonds.restore({ [pet.it.index]: { trust: 3, friendly: true }, [pet2.it.index]: { trust: 3, friendly: true }, [moth.it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    pet.it.setLevel(6);
    moth.it.setLevel(10);
    pet2.it.setLevel(2);
    for (const x of [pet, pet2, moth]) x.it.heal();
    const others = list.filter((x) => x !== pet && x !== pet2 && x !== moth);
    for (const x of others) {
      x.it.setLevel(1);
      x.it.heal();
    }
    const [tx, , tz] = g.forest.sapling.trunk;
    return { pet: pet.i, pet2: pet2.i, moth: moth.i, others: others.map((x) => x.i), tx, tz };
  });
  const { pet, pet2, moth, tx, tz } = ids;
  const put = (i, dx, dz) => page.evaluate(({ i, x, z }) => {
    const g = window.__tree;
    g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z);
  }, { i, x: tx + dx, z: tz + dz });
  for (const [k, i] of ids.others.entries()) await put(i, -30 + (k % 10), -30 - Math.floor(k / 10));
  await put(pet, 3, 0);
  await put(pet2, 3, 2);
  await put(moth, 3.5, 1.5);
  await wait(1200);

  // 1. The HUD row: "Monsters · 3 tamed".
  const row = await text('#monsters-open');
  if (!/Monsters\s*3 tamed/.test(row)) problems.push(`HUD row: "${row}"`);
  await shot('mm1-hud-row');

  // 2. The screen: three cards with a picture, level, XP to the next level, health.
  await tapSel('#monsters-open');
  await wait(800);
  if (!(await isOpen())) throw new Error('screen did not open');
  const cards = await page.evaluate(() => [...document.querySelectorAll('#monsters .ms-card')].map((c) => ({ text: c.textContent, pic: c.querySelector('img').src.slice(0, 22) })));
  if (cards.length !== 3) problems.push(`cards: ${cards.length}`);
  for (const c of cards) {
    if (!/Lv \d+/.test(c.text) || !/XP \d+\.\d \/ \d+\.\d/.test(c.text) || !/to Lv \d+/.test(c.text) || !/HP [\d.]+ \/ [\d.]+/.test(c.text)) problems.push(`card text: ${c.text}`);
    if (c.pic !== 'data:image/png;base64,') problems.push(`card picture: ${c.pic}`);
  }
  if (!/Lv 10/.test(cards[0]?.text ?? '')) problems.push(`order (highest level first): ${cards.map((c) => c.text.slice(0, 20))}`);
  const title = await text('#monsters .s-title');
  if (title !== 'Tamed Monsters · 3') problems.push(`title: ${title}`);
  console.log(`cards: ${cards.map((c) => c.text.slice(0, 60)).join(' || ')}`);
  await shot('mm2-grid');

  // 3. A card's detail; orders are blocked without Beast Command.
  await tapSel(`#monsters .ms-card[data-index="${await page.evaluate((i) => window.__tree.forest.interactables[i].index, pet)}"]`);
  await wait(400);
  const d3 = await text('#monsters .ms-detail');
  if (!/Lv 6/.test(d3) || !/5 unspent skill points/.test(d3)) problems.push(`detail: ${d3.slice(0, 300)}`);
  await act('guardTree');
  await wait(300);
  const msg = await text('#monsters .ms-msg');
  if (!/Beast Command/.test(msg)) problems.push(`no gate message: "${msg}"`);
  if (await order(pet)) problems.push('order given without Beast Command');
  await shot('mm3-detail-locked');

  // 4. With Beast Command: Guard tree, Auto Fight on.
  await page.evaluate(() => window.__tree.beast.grant('beast_command'));
  await wait(700);
  await act('guardTree');
  await wait(300);
  if ((await order(pet)) !== 'guardTree') problems.push(`guard tree: ${await order(pet)}`);
  await act('autoOn');
  await wait(300);
  if (!(await auto(pet))) problems.push('auto fight not on');
  const d4 = await text('#monsters .ms-detail');
  if (!/Auto Fight on/.test(d4)) problems.push(`detail after: ${d4.slice(0, 300)}`);
  await shot('mm4-detail-orders');

  // 5. Skill points button opens the friend's skill tree.
  await tapSel('#monsters .ms-d-extra .pill');
  await wait(500);
  if (!(await page.evaluate(() => document.getElementById('skilltree').classList.contains('open')))) problems.push('skill tree did not open');
  if (await isOpen()) problems.push('monster screen still open over the skill tree');
  await page.evaluate(() => window.__tree.skillMenu.close());
  await wait(400);

  // 6. Select two (the hares), give them Hunt.
  await tapSel('#monsters-open');
  await wait(600);
  await tapSel('#monsters .ms-select');
  await wait(300);
  for (const i of [pet, pet2]) {
    const idx = await page.evaluate((i) => window.__tree.forest.interactables[i].index, i);
    await tapSel(`#monsters .ms-card[data-index="${idx}"]`);
    await wait(150);
  }
  const cnt = await text('#monsters .ms-bulk-count');
  if (cnt !== '2 selected') problems.push(`bulk count: ${cnt}`);
  await shot('mm5-select');
  await act('hunt');
  await wait(400);
  if ((await order(pet)) !== 'hunt' || (await order(pet2)) !== 'hunt') problems.push(`hunt: ${await order(pet)} / ${await order(pet2)}`);
  if (await order(moth)) problems.push('moth got an order it was not selected for');

  // 7. Select all three, Go here: the screen closes, then one tap on the ground moves all three.
  await tapSel('#monsters .ms-select');
  await wait(300);
  await tapSel('#monsters .ms-bulk-head .pill'); // Select all
  await wait(200);
  if ((await text('#monsters .ms-bulk-count')) !== '3 selected') problems.push(`select all: ${await text('#monsters .ms-bulk-count')}`);
  await act('move');
  await wait(600);
  if (await isOpen()) problems.push('screen still open while targeting');
  await shot('mm6-targeting');
  let moved = false;
  for (const [x, y] of [[434, 300], [500, 330], [380, 340], [434, 360]]) {
    await page.touchscreen.tap(x, y);
    await wait(500);
    if ((await order(moth)) === 'move') {
      moved = true;
      break;
    }
  }
  if (!moved || (await order(pet)) !== 'move' || (await order(pet2)) !== 'move') problems.push(`go here: ${await order(pet)} / ${await order(pet2)} / ${await order(moth)}; toasts ${await seen()}`);
  if (!/Your 3 monsters head there/.test(await seen())) problems.push(`toast: ${await seen()}`);
  await wait(1500);
  await shot('mm7-moved');

  // 8. Free + Auto Fight off for everyone; saved.
  await tapSel('#monsters-open');
  await wait(600);
  await tapSel('#monsters .ms-select');
  await tapSel('#monsters .ms-bulk-head .pill');
  await act('free');
  await wait(300);
  await tapSel('#monsters .ms-select');
  await tapSel('#monsters .ms-bulk-head .pill');
  await act('autoOff');
  await wait(300);
  for (const i of [pet, pet2, moth]) if ((await order(i)) || (await auto(i))) problems.push(`free/off: ${i} ${await order(i)} ${await auto(i)}`);
  const grid = await page.evaluate(() => [...document.querySelectorAll('#monsters .ms-order')].map((e) => e.textContent));
  if (!grid.every((t) => /No order/.test(t))) problems.push(`orders shown: ${grid}`);
  await page.evaluate((i) => { const g = window.__tree; g.orders.setAutoFight(g.forest.interactables[i], true); g.saveNow(); }, moth);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => !k.endsWith('.settings'))) ?? '{}').autoFight);
  if (!Array.isArray(saved) || saved.length !== 1) problems.push(`auto fight not saved: ${JSON.stringify(saved)}`);
  await shot('mm8-freed');
  await tapSel('#monsters .s-header .round');
  await wait(400);
  if (await isOpen()) problems.push('close button');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('mm-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('monster screen e2e OK');
