// Headless check of the open-world water's gameplay (npm run build first): the spirit's Fill up at the Mire
// lake tops her Water to the cap; a possessed hare at the lake gets an enabled Drink that refills Stamina.
// Writes tests/e2e/shots/wd*.png; exits 1 on any problem.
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

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const lake = await page.evaluate(() => window.__tree.forest.water.lake.floor);
  // 1. The spirit, on foot at the lake: Fill up tops her Water.
  await page.evaluate(({ x, z }) => {
    const g = window.__tree;
    g.beast.grant('spirit_servant');
    const s = g.spirit;
    s.x = x;
    s.z = z;
    s.goal = null;
    g.possession.startSpirit();
  }, lake);
  await wait(2500);
  const fill = () => page.locator('.ctl-action[data-action="spirit:fill"]:visible');
  if ((await fill().count()) !== 1) problems.push('no Fill up button at the lake');
  else if (!/Mire Lake · Water 0\.0 \/ 30/.test(await fill().innerText())) problems.push(`fill detail: ${await fill().innerText()}`);
  await shot('wd1-fill-up');
  const msg = await act('spirit:fill');
  const water = await page.evaluate(() => window.__tree.spirit.store.amount('Water'));
  if (water !== 30) problems.push(`Water after Fill up: ${water} (${msg})`);
  // Away from water: no button.
  await page.evaluate(() => { const s = window.__tree.spirit; s.x = 300; s.z = 300; });
  await wait(1500);
  if ((await fill().count()) !== 0) problems.push('Fill up shows away from water');
  await page.evaluate(() => window.__tree.possession.exit());
  await wait(1200);

  // 2. A possessed hare at the lake: Drink refills Stamina.
  const pet = await page.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
    const it = g.forest.interactables[i];
    g.bonds.restore({ [it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    g.beast.grant('possession');
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    const why = g.possession.start('possess', it);
    return { i, why };
  }).then((r) => {
    if (r.why) problems.push(`possess: ${r.why}`);
    return r.i;
  });
  await wait(1500);
  await page.evaluate(({ i, x, z }) => {
    const g = window.__tree;
    const p = g.forest.props[i].root.position;
    p.set(x, g.forest.ground(x, z), z);
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
  }, { i: pet, x: lake.x, z: lake.z });
  await wait(1500);
  const drink = await page.evaluate(() => window.__tree.possession.link.actions().find((a) => a.id === 'drink'));
  if (!drink || !drink.enabled || !/Mire Lake · refills ST \/ MP/.test(drink.detail)) problems.push(`drink action: ${JSON.stringify(drink)}`);
  const before = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables[i];
    g.energy.spend(it, g.energy.stamina(it) - 0.1, 0);
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    const m = g.possession.link.act('drink');
    return { st: g.energy.stamina(it), m, drinking: g.possession.link.drinking };
  }, pet);
  if (!before.drinking) problems.push(`not drinking: ${JSON.stringify(before)}`);
  await wait(3000);
  const after = await page.evaluate((i) => { const g = window.__tree; return g.energy.stamina(g.forest.interactables[i]); }, pet);
  if (!(after > before.st + 0.5)) problems.push(`stamina did not refill: ${before.st} -> ${after}`);
  await shot('wd2-hare-drinks');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('water e2e OK');
