// Quick headless check of the friend skill tree (npm run build first).
// Writes tests/e2e/shots/k*.png; exits 1 on any problem.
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

const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');
const card = () => page.evaluate(() => document.querySelector('#panel')?.textContent ?? '');
const K = () => page.evaluate(() => window.__tree.debugSkills());
const me = async (i) => (await K()).creatures.find((c) => c.index === i);
const line = () => page.evaluate(() => document.querySelector('#skilltree .sk-line')?.textContent ?? '');
const plus = (key) => tapSel(`#skilltree [data-key="${key}"] .sk-plus`);
const cellText = (key) => page.evaluate((k) => document.querySelector(`#skilltree [data-key="${k}"]`)?.textContent ?? '', key);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  // A friendly Lv 6 hare and a friendly Lv 10 glowmoth by the trunk; every other creature wild Lv 1.
  const ids = await page.evaluate(() => {
    const g = window.__tree;
    const list = g.forest.interactables.map((it, i) => ({ it, i })).filter((x) => x.it.isCreatureForm() && x.it.isAvailable());
    const hares = list.filter((x) => x.it.id === 'animal_hare');
    const moth = list.find((x) => x.it.id === 'animal_glowmoth');
    const pet = hares[0];
    g.bonds.restore({ [pet.it.index]: { trust: 3, friendly: true }, [moth.it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    pet.it.setLevel(6);
    pet.it.heal();
    // As if it spent points while wild: a new friend gets them back.
    g.skillTree.restore({ [pet.it.index]: { l: ['stat:defense', 'stat:defense'], a: false, w: true } });
    moth.it.setLevel(10);
    moth.it.heal();
    const others = list.filter((x) => x !== pet && x !== moth);
    for (const x of others) {
      x.it.setLevel(1);
      x.it.heal();
    }
    g.essence.amount = 5;
    const [tx, , tz] = g.forest.sapling.trunk;
    return { pet: pet.i, petIndex: pet.it.index, moth: moth.i, mothIndex: moth.it.index, wild: others.filter((x) => x.it.id === 'animal_hare').map((x) => ({ i: x.i, index: x.it.index })), tx, tz };
  });
  const { pet, petIndex, moth, mothIndex, tx, tz } = ids;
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
  for (const [k, w] of ids.wild.entries()) await place(w.i, -14 + k * 0.5, -14);
  await place(pet, 3, 0);
  await place(moth, 3.5, 1.5);

  // 1. The card shows the Skill Tree button with 5 unspent points; it opens the friend's own menu.
  await select(pet);
  const c1 = await card();
  if (!/Skill Tree · 5 pts/.test(c1)) problems.push(`card button: ${c1.slice(0, 300)}`);
  await shot('k1-card-button');
  await page.locator('#panel').getByText(/Skill Tree/).first().tap();
  await wait(500);
  if (!(await K()).menu) throw new Error('menu did not open');
  await shot('k2-menu-open');

  // 2. Health +1: points 5 -> 4, max health +5%.
  const hp0 = (await me(petIndex)).maxHealth;
  await plus('stat:health');
  await wait(200);
  const m2 = await me(petIndex);
  if (m2.points !== 4 || !(Math.abs(m2.maxHealth / hp0 - 1.05) < 1e-6)) problems.push(`health point: points ${m2.points}, hp ${hp0} -> ${m2.maxHealth}`);
  console.log(`health +1: points 5 -> ${m2.points}, max health ${hp0.toFixed(2)} -> ${m2.maxHealth.toFixed(2)}; line "${await line()}"`);

  // 3. Kick rank x3; Stunning Kick (needs rank 3) opens up.
  for (let k = 0; k < 3; k++) await plus('rank:kick');
  await wait(200);
  const kick = await cellText('rank:kick');
  if (!/Rank 3(?! \/)/.test(kick)) problems.push(`kick rank: ${kick}`);
  const stun = await page.evaluate(() => document.querySelector('#skilltree [data-key="node:stunning_kick"]').className);
  if (/locked/.test(stun)) problems.push(`stunning kick still locked: ${stun}`);
  console.log(`kick: "${kick}"`);

  // 4. Burrow (Lv 10) early: needs 6 points with 1 left.
  await plus('rank:burrow');
  await wait(200);
  const l4 = await line();
  if (!/Needs 6 points/.test(l4)) problems.push(`early unlock block: "${l4}"`);
  console.log(`burrow early with 1 point: "${l4}"`);
  await shot('k3-spent');

  // 5. Lv 12: 11 points earned; buy Stunning Kick (2) and Burrow is Lv 10 now (no early cost).
  await page.evaluate((i) => window.__tree.forest.interactables[i].setLevel(12), pet);
  await wait(300);
  await plus('node:stunning_kick');
  await wait(200);
  const m5 = await me(petIndex);
  if (m5.spent !== 6 || m5.points !== 5) problems.push(`node buy: spent ${m5.spent} points ${m5.points}`);
  const sk = await cellText('node:stunning_kick');
  if (!/Learned/.test(sk)) problems.push(`stunning kick not learned: ${sk}`);
  console.log(`Lv 12: spent ${m5.spent}, points ${m5.points}; node "${sk}"`);
  await shot('k4-node-learned');

  // 6. Auto spends everything by the hare's list.
  await tapSel('#skilltree .sk-auto');
  await wait(300);
  const m6 = await me(petIndex);
  if (m6.points !== 0 || !m6.auto) problems.push(`auto: points ${m6.points} auto ${m6.auto}`);
  console.log(`auto: spent ${m6.spent} / 11, log ${JSON.stringify((await K()).save[petIndex].l)}`);
  await shot('k5-auto');

  // 7. Reset (Auto off first) refunds everything for 1 Life Essence.
  await tapSel('#skilltree .sk-auto');
  const e0 = await page.evaluate(() => window.__tree.essence.amount);
  await tapSel('#skilltree .sk-reset');
  await wait(300);
  const m7 = await me(petIndex);
  const e1 = await page.evaluate(() => window.__tree.essence.amount);
  if (m7.spent !== 0 || m7.points !== 11 || !(Math.abs(e0 - e1 - 1) < 0.01)) problems.push(`reset: spent ${m7.spent} points ${m7.points} essence ${e0} -> ${e1}`);
  console.log(`reset: essence ${e0.toFixed(2)} -> ${e1.toFixed(2)}, "${await line()}"`);

  // 8. Losing levels refunds the newest spends first (LIFO).
  for (const k of ['stat:attack', 'rank:kick', 'rank:kick', 'rank:kick', 'stat:speed', 'stat:defense']) await plus(k);
  await page.evaluate((i) => window.__tree.forest.interactables[i].setLevel(5), pet); // 4 points earned
  await tapSel('#skilltree .s-header .round');
  await page.evaluate(() => window.__tree.interaction.deselect());
  if ((await K()).menu) problems.push('menu did not close');
  await wait(2500);
  const log8 = (await K()).save[petIndex]?.l ?? [];
  if (JSON.stringify(log8) !== JSON.stringify(['stat:attack', 'rank:kick', 'rank:kick', 'rank:kick'])) problems.push(`LIFO trim: ${JSON.stringify(log8)}`);
  console.log(`level 12 -> 5: kept ${JSON.stringify(log8)}`);

  // 9. A wild Lv 8 hare spends its 7 points at random.
  const w = ids.wild[0];
  await page.evaluate((i) => window.__tree.forest.interactables[i].setLevel(8), w.i);
  await wait(2500);
  const m9 = await me(w.index);
  if (m9.spent !== 7) problems.push(`wild spend: ${JSON.stringify(m9)}`);
  console.log(`wild Lv 8 hare: ${JSON.stringify((await K()).save[w.index]?.l)}`);

  // 10. The glowmoth's menu (its own three skills), then save.
  await select(moth);
  await page.locator('#panel').getByText(/Skill Tree/).first().tap();
  await wait(500);
  for (const k of ['rank:glow_dust', 'rank:glow_dust', 'rank:glow_dust', 'node:heavy_dust', 'stat:mana']) await plus(k);
  await wait(200);
  const moth10 = await cellText('rank:glow_dust');
  if (!/Rank 3/.test(moth10)) problems.push(`moth glow dust: ${moth10}`);
  await shot('k6-moth-menu');
  await page.evaluate(() => { const p = document.querySelector('#skilltree .panel'); p.scrollTop = p.scrollHeight; });
  await wait(200);
  await shot('k6b-moth-menu-bottom');
  const saved = await page.evaluate(() => { window.__tree.saveNow(); return JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => !k.endsWith('.settings'))) ?? '{}').skills; });
  if (!saved || !saved[mothIndex] || saved[mothIndex].l.length !== 5) problems.push(`skills not saved: ${JSON.stringify(saved)}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('k-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('skill tree e2e OK');
