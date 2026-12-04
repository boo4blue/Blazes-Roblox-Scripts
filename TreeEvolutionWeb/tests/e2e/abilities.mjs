// Quick headless check of Step 6c creature abilities (npm run build first).
// Writes tests/e2e/shots/a*.png; exits 1 on any problem.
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

const card = () => page.evaluate(() => document.querySelector('#panel')?.textContent ?? '');

const A = () => page.evaluate(() => window.__tree.debugAbilities());
const hpOf = (i) => page.evaluate((i) => window.__tree.forest.interactables[i].getHealth(), i);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  // A friendly Lv 4 hare (only Kick) next to the trunk, a friendly Lv 10 glowmoth, the rest wild Lv 1.
  const ids = await page.evaluate(() => {
    const g = window.__tree;
    const list = g.forest.interactables.map((it, i) => ({ it, i })).filter((x) => x.it.isCreatureForm() && x.it.isAvailable());
    const hares = list.filter((x) => x.it.id === 'animal_hare');
    const moth = list.find((x) => x.it.id === 'animal_glowmoth');
    const pet = hares[0];
    g.bonds.restore({ [pet.it.index]: { trust: 3, friendly: true }, [moth.it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    g.beast.grant('possession');
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    pet.it.setLevel(4);
    pet.it.heal();
    moth.it.setLevel(10);
    moth.it.heal();
    const others = list.filter((x) => x !== pet && x !== moth);
    for (const x of others) {
      x.it.setLevel(1);
      x.it.heal();
    }
    const [tx, , tz] = g.forest.sapling.trunk;
    return { pet: pet.i, moth: moth.i, wild: others.filter((x) => x.it.id === 'animal_hare').map((x) => x.i), tx, tz };
  });
  const { pet, moth, tx, tz } = ids;
  if (ids.wild.length < 1) throw new Error('need a wild hare');
  const put = (i, dx, dz) => page.evaluate(({ i, x, z }) => {
    const g = window.__tree;
    g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z);
  }, { i, x: tx + dx, z: tz + dz });
  const place = async (i, dx, dz) => {
    await put(i, dx, dz);
    await wait(700);
    await put(i, dx, dz);
  };
  const select = async (i) => {
    await page.evaluate((i) => window.__tree.interaction.select(window.__tree.forest.interactables[i]), i);
    await wait(900);
  };
  const deselect = () => page.evaluate(() => window.__tree.interaction.deselect());
  const prey = ids.wild[0];
  for (const [k, i] of ids.wild.entries()) if (k > 0) await place(i, -14 + k * 0.5, -14);
  await place(pet, 3, 0);
  await place(prey, 3, 1.1); // inside Kick range, so the idle pet does not dig in

  // 1. Card: energy line, Kick usable, Dash / Burrow locked.
  await select(pet);
  const c1 = await card();
  console.log(`hare card: ${c1.slice(0, 400)}`);
  if (!/Stamina [\d.]+ \/ [\d.]+ · Mana [\d.]+ \/ [\d.]+/.test(c1)) problems.push(`no energy line: ${c1.slice(0, 300)}`);
  if (!/Kick/.test(c1) || !/Unlocks at Lv 5/.test(c1) || !/Unlocks at Lv 10/.test(c1)) problems.push(`ability buttons: ${c1.slice(0, 400)}`);
  await shot('a1-card-buttons');
  await page.evaluate(() => { const p = document.querySelector('#panel'); p.scrollTop = p.scrollHeight; });
  await wait(200);
  await shot('a1b-card-abilities');

  // 2. Kick from the card: double hit, knockback, an effect. Both put back first: the idle pet may
  // have hopped while the card was open.
  await put(pet, 3, 0);
  await put(prey, 3, 1.1);
  const hp0 = await hpOf(prey);
  await page.locator('#panel').getByText('Kick', { exact: true }).first().tap();
  await wait(100);
  const t2 = await toastText();
  const fx2 = (await A()).fx;
  if (!/kicks the/.test(t2) || !(fx2 > 0) || !((await hpOf(prey)) < hp0)) problems.push(`kick: toast "${t2}" fx ${fx2} hp ${hp0} -> ${await hpOf(prey)}`);
  await deselect();
  await shot('a2-kick');
  await page.evaluate((i) => { const p = window.__tree.forest.interactables[i]; p.heal(); window.__tree.combat.forget(p); }, prey);
  await place(prey, -14, -12);

  // 3. Lv 10: Burrow from the card: hidden and untouchable, then Nutrients come up.
  // Fresh start for the pet: no fight from the kick, full Stamina (it may have dashed on its own).
  await page.evaluate((i) => {
    const g = window.__tree;
    const p = g.forest.interactables[i];
    p.setLevel(10);
    p.heal();
    g.combat.forget(p);
    g.abilities.forget(p);
    g.energy.restore({});
  }, pet);
  await select(pet);
  const n0 = await page.evaluate(() => window.__tree.resources.get('Nutrients'));
  await page.locator('#panel').getByText('Burrow', { exact: true }).first().tap();
  await wait(300);
  await deselect();
  await wait(500);
  const a3 = (await A()).creatures.find((c) => c.index === ids.pet || c.status.includes('Burrowed'));
  const vis3 = await page.evaluate((i) => window.__tree.forest.props[i].visual.visible, pet);
  if (!a3 || !a3.untouchable || vis3) problems.push(`burrow: ${JSON.stringify(a3)} visible ${vis3}`);
  await shot('a3-burrow-hole');
  await page.waitForFunction((i) => window.__tree.forest.props[i].visual.visible, pet, { timeout: 15000 });
  await wait(300);
  const n3 = await page.evaluate(() => window.__tree.resources.get('Nutrients'));
  console.log(`burrow: nutrients ${n0} -> ${n3}; toast "${await toastText()}"`);
  if (!(n3 > n0) && !/dug up/.test(await toastText())) problems.push(`burrow paid nothing: ${n0} -> ${n3}`);

  // 4. Possess the glowmoth: energy line in the HUD and its three ability buttons.
  await page.evaluate(() => window.__tree.toast.show('', 0.01));
  await select(moth);
  await page.locator('#panel').getByText('Possess', { exact: true }).first().tap();
  await wait(1500);
  const hud = await page.locator('#pos-status').innerText();
  if (!/Stamina [\d.]+ \/ [\d.]+ · Mana/.test(hud)) problems.push(`possess HUD: ${hud}`);
  for (const id of ['glow_dust', 'soar', 'lure_light']) if (!(await page.locator(`#pos-actions [data-action="${id}"]`).isVisible())) problems.push(`no ${id} button`);
  await shot('a4-possessed-buttons');

  // 5. Lure Light while possessed: a ring on the ground; own Mana is spent first.
  const m5 = await page.evaluate((i) => window.__tree.debugAbilities().creatures.find((c) => c.index === window.__tree.forest.interactables[i].index).mana, moth);
  await tapSel('#pos-actions [data-action="lure_light"]');
  await wait(500);
  const t5 = await toastText();
  const m5b = await page.evaluate((i) => window.__tree.debugAbilities().creatures.find((c) => c.index === window.__tree.forest.interactables[i].index).mana, moth);
  if (!/Lure Light/.test(t5) || !/Active · \d+ s left/.test(await page.locator('#pos-actions [data-action="lure_light"]').innerText()) || !(m5b < m5)) problems.push(`lure: "${t5}" mana ${m5} -> ${m5b}`);
  await shot('a5-lure-ring');

  // 6. Glow Dust on a wild hare next to the moth: it turns drowsy.
  const mp = await page.evaluate((i) => { const p = window.__tree.forest.props[i].root.position; return { x: p.x, z: p.z }; }, moth);
  await page.evaluate(({ i, x, z }) => { const g = window.__tree; g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z); }, { i: prey, x: mp.x + 0.8, z: mp.z });
  await page.waitForFunction(() => !document.querySelector('#pos-actions [data-action="glow_dust"]')?.classList.contains('unavailable'), null, { timeout: 5000 }).catch(() => {});
  await tapSel('#pos-actions [data-action="glow_dust"]');
  await wait(400);
  const a6 = (await A()).creatures.find((c) => c.status.includes('Drowsy'));
  if (!a6) problems.push(`glow dust: nobody drowsy; toast "${await toastText()}"`);
  await shot('a6-glow-dust');
  await tapSel('#pos-return');
  await wait(1200);

  // 7. Wild card shows Stamina / Mana; energy is saved.
  await select(prey);
  const c7 = await card();
  if (!/Stamina [\d.]+ \/ [\d.]+ · Mana/.test(c7)) problems.push(`wild card: ${c7.slice(0, 300)}`);
  await shot('a7-wild-card');
  const saved = await page.evaluate(() => { window.__tree.saveNow(); return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => !k.endsWith('.settings'))) ?? '{}').energy; });
  if (!saved || Object.keys(saved).length < 2) problems.push(`energy not saved: ${JSON.stringify(saved)}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('a-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('abilities e2e OK');
