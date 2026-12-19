// Quick headless check of mortal friends + Auto Hunt (npm run build first).
// Writes tests/e2e/shots/m*.png; exits 1 on any problem.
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

const P = () => page.evaluate(() => window.__tree.debugPossession());
const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');

const C = () => page.evaluate(() => window.__tree.debugCombat());
const card = () => page.evaluate(() => document.querySelector('#panel')?.textContent ?? '');

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  // Two hares: a friendly Lv 6 pet next to the trunk, and the rest wild. Beast Command learned.
  const ids = await page.evaluate(() => {
    const g = window.__tree;
    // The clearing's own creatures (the open world's area animals live far away in their areas).
    const list = g.forest.interactables.map((it, i) => ({ it, i })).filter((x) => x.it.isCreatureForm() && x.it.isAvailable() && !x.it.id.startsWith('area_'));
    list.sort((a, b) => (b.it.id === 'animal_hare') - (a.it.id === 'animal_hare'));
    const pet = list[0];
    g.bonds.restore({ [pet.it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    g.beast.grant('beast_command');
    pet.it.setLevel(6);
    pet.it.heal();
    for (const x of list.slice(1)) {
      x.it.setLevel(1); // none of them goes after the pet until we say so
      x.it.heal();
    }
    const [tx, , tz] = g.forest.sapling.trunk;
    g.forest.props[pet.i].root.position.set(tx + 3, g.forest.ground(tx + 3, tz), tz);
    return { pet: pet.i, others: list.slice(1).map((x) => x.i), tx, tz };
  });
  const { pet, tx, tz } = ids;
  if (ids.others.length < 2) throw new Error('need three creatures');
  const it = (i) => `window.__tree.forest.interactables[${i}]`;
  const put = (i, dx, dz) => page.evaluate(({ i, x, z }) => {
    const g = window.__tree;
    g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z);
  }, { i, x: tx + dx, z: tz + dz });
  // A hare moved mid-hop lands back on its hop path: put it there again once the hop is over.
  const place = async (i, dx, dz) => {
    await put(i, dx, dz);
    await wait(700);
    await put(i, dx, dz);
  };
  const select = async (i) => {
    await page.evaluate((i) => window.__tree.interaction.select(window.__tree.forest.interactables[i]), i);
    await wait(900);
  };
  // Park the other wild creatures far away so only the ones we place take part.
  for (const [k, i] of ids.others.entries()) await place(i, -14 + k * 0.5, -14);

  // 1. Command sheet lists Auto Hunt.
  await select(pet);
  await page.locator('#panel').getByText('Command', { exact: true }).first().tap();
  await wait(900);
  const menu = await page.evaluate(() => document.querySelector('#command-menu, .command-menu')?.textContent ?? document.body.innerText);
  if (!/Auto Hunt/.test(menu) || !/Hunts wild ones up to Lv 6/.test(menu)) problems.push(`menu: ${menu.slice(0, 300)}`);
  await shot('m1-command-menu');

  // 2. Auto Hunt: a weaker wild hare 4 m away gets hunted (and fights back).
  const prey = ids.others[0];
  await page.evaluate((i) => { const p = window.__tree.forest.interactables[i]; p.setLevel(2); p.heal(); }, prey);
  await place(prey, 3, 4);
  await page.getByText('Auto Hunt', { exact: true }).first().tap();
  await wait(600);
  if (!/goes hunting/.test(await toastText())) problems.push(`hunt toast: ${await toastText()}`);
  const h0 = await page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), prey);
  await page.waitForFunction((i) => { const p = window.__tree.forest.interactables[i]; return !p.isCreatureForm() || p.getHealth() < p.maxHealth(); }, prey, { timeout: 30000 });
  await select(pet);
  const c2 = await card();
  console.log(`hunt: prey health ${h0.toFixed(2)} -> ${(await page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), prey)).toFixed(2)}; card "${c2.match(/Order:[^X]*/)?.[0] ?? ''}"`);
  if (!/Order: auto hunt/.test(c2)) problems.push(`hunt card: ${c2.slice(0, 300)}`);
  await shot('m2-hunting');
  await page.waitForFunction((i) => !window.__tree.forest.interactables[i].isCreatureForm(), prey, { timeout: 40000 });
  await wait(500);
  console.log(`hunt kill toast: ${await toastText()}`);
  await shot('m2b-hunt-kill');

  // 3. Badly hurt fighter: goes back to rest at the trunk.
  await page.evaluate((i) => {
    const p = window.__tree.forest.interactables[i];
    while (p.getHealth() >= 0.3 * p.maxHealth()) p.applyDamage(0.2, true);
  }, pet);
  await page.waitForFunction((i) => window.__tree.debugCombat().resting.includes(window.__tree.forest.interactables[i].index), pet, { timeout: 15000 });
  await select(pet);
  const c3 = await card();
  if (!/Resting at the tree until 70% health/.test(c3)) problems.push(`rest card: ${c3.slice(0, 300)}`);
  await shot('m3-resting');
  await page.evaluate((i) => { const p = window.__tree.forest.interactables[i]; p.heal(); window.__tree.orders.clear(p); }, pet);
  await page.evaluate(() => window.__tree.interaction.deselect());

  // 4. A stronger wild hare attacks the lower-level friend (no order: it defends itself).
  const brute = ids.others[1];
  await page.evaluate((i) => { const p = window.__tree.forest.interactables[i]; p.setLevel(12); p.heal(); }, brute);
  const hp0 = await page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), pet);
  await place(pet, 4, 0);
  await place(brute, 6.5, 0);
  await page.waitForFunction((i) => { const p = window.__tree.forest.interactables[i]; return p.getHealth() < p.maxHealth(); }, pet, { timeout: 30000 }).catch(async (e) => {
    console.log(JSON.stringify(await page.evaluate(({ i, j }) => {
      const g = window.__tree;
      const a = g.forest.props[i].root.position;
      const b = g.forest.props[j].root.position;
      return { brute: g.forest.interactables[j].id, lv: [g.forest.interactables[i].getLevel(), g.forest.interactables[j].getLevel()], d: Math.hypot(a.x - b.x, a.z - b.z), c: g.debugCombat() };
    }, { i: pet, j: brute })));
    throw e;
  });
  const st4 = await C();
  console.log(`wild attack: pet health ${hp0.toFixed(2)} -> ${(await page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), pet)).toFixed(2)}; ${JSON.stringify(st4)}`);
  await select(brute);
  await shot('m4-wild-attack');

  // 5. Death: the friend falls; its body stays and cannot be absorbed.
  await page.evaluate((i) => window.__tree.forest.interactables[i].applyDamage(999, true), pet);
  await wait(700);
  const t5 = await toastText();
  if (!/Hare Lv 6 has fallen/.test(t5)) problems.push(`death toast: ${t5}`);
  await shot('m5-fallen-toast');
  await place(brute, -14, -12); // the brute wanders off
  await page.evaluate(() => window.__tree.toast.show('', 0.01));
  await select(pet);
  const c5 = await card();
  console.log(`fallen card: ${c5.slice(0, 260)}`);
  if (!/Fallen friend/.test(c5) || !/Revive/.test(c5) || !/fallen friend: revive it instead/.test(c5) || !/body fades in 3\.0 days/.test(c5)) problems.push(`fallen card: ${c5.slice(0, 400)}`);
  const saved = await page.evaluate(() => { window.__tree.saveNow(); return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => !k.endsWith('.settings'))) ?? '{}').fallen; });
  if (!saved || Object.keys(saved.f ?? {}).length !== 1) problems.push(`fallen not saved: ${JSON.stringify(saved)}`);
  await shot('m5b-fallen-card');

  // 6. Revive for Life Essence: Lv 6 loses round(1.5) = 2 levels: back at Lv 4, weakened.
  await page.evaluate(() => window.__tree.essence.add(5));
  await select(pet);
  await page.locator('#panel').getByText('Revive', { exact: true }).first().tap();
  await wait(900);
  const t6 = await toastText();
  const lv6 = await page.evaluate((i) => ({ form: window.__tree.forest.interactables[i].isCreatureForm(), lv: window.__tree.forest.interactables[i].getLevel() }), pet);
  if (!lv6.form || lv6.lv !== 4 || !/lives again · Lv 4/.test(t6)) problems.push(`revive: ${JSON.stringify(lv6)} ${t6}`);
  await select(pet);
  const c6 = await card();
  if (!/Weakened \(−20% health and attack\)/.test(c6) || !/Friendly/.test(c6)) problems.push(`revived card: ${c6.slice(0, 300)}`);
  await shot('m6-revived');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('m-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('mortal friends e2e OK');
