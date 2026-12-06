// Quick headless check of Step 6b Possession / Shared Sight (npm run build first).
// Writes tests/e2e/shots/p*.png; exits 1 on any problem.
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
// Keeps every toast shown from now on: a later toast (a fight ending nearby) can cover the one a step looks for.
const watchToasts = () =>
  page.evaluate(() => {
    window.__toasts = [];
    const el = document.getElementById('toast');
    window.__toastObs?.disconnect();
    window.__toastObs = new MutationObserver(() => window.__toasts.push(el.textContent));
    window.__toastObs.observe(el, { childList: true, characterData: true, subtree: true });
  });
const seenToast = (src) =>
  page.evaluate((src) => {
    window.__toastObs?.disconnect();
    const now = document.getElementById('toast').textContent;
    return [...(window.__toasts ?? []), now].find((x) => new RegExp(src).test(x)) ?? now;
  }, src);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  // A friendly hare, both powers, plenty of Mana.
  const pet = await page.evaluate(() => {
    const g = window.__tree;
    const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
    const it = g.forest.interactables[i];
    g.bonds.restore({ [it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    g.beast.grant('possession');
    g.beast.grant('shared_sight');
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    // Wild creatures stay Lv 1, so none attacks the pet on its own (mortal friends) and breaks the run.
    for (const o of g.forest.interactables) {
      if (o === it || !o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel(1);
      o.heal();
    }
    return i;
  });
  if (pet < 0) throw new Error('no hare');
  const pos = () => page.evaluate((i) => {
    const p = window.__tree.forest.props[i].root.position;
    return { x: p.x, y: p.y, z: p.z };
  }, pet);
  const select = async () => {
    await page.evaluate((i) => window.__tree.interaction.select(window.__tree.forest.interactables[i]), pet);
    await wait(900);
  };

  // 1. The card offers Possess and Shared Sight with their drain.
  await select();
  const card = await page.evaluate(() => document.querySelector('#panel')?.textContent ?? '');
  if (!/Possess/.test(card) || !/Shared Sight/.test(card) || !/Mana −\d/.test(card)) problems.push(`card: ${card.slice(0, 300)}`);
  await shot('p1-card');

  // 2. Possess: third-person camera, HUD with joystick and actions, tree HUD hidden.
  await page.locator('#panel').getByText('Possess', { exact: true }).first().tap();
  await wait(1500);
  let st = await P();
  if (st.kind !== 'possess' || st.index < 0 || !(st.rate > 0)) problems.push(`possess did not start: ${JSON.stringify(st)}`);
  if (!(await page.locator('#pos-joystick').isVisible())) problems.push('joystick hidden while possessing');
  if (await page.locator('#skillbar').isVisible()) problems.push('skill bar still shown while possessing');
  const hud = await page.locator('#pos-status').innerText();
  if (!/Possessing/.test(hud) || !/Mana [\d.]+ · −[\d.]+\/s · [\d.]+ m from the trunk/.test(hud)) problems.push(`status: ${hud}`);
  await shot('p2-possess-behind');

  // 3. Move with the keyboard fallback (W): the hare goes where the camera looks.
  const p0 = await pos();
  const mana0 = (await P()).mana;
  await page.keyboard.down('w');
  await wait(1500);
  await page.keyboard.up('w');
  await wait(300);
  const p1 = await pos();
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  console.log(`moved ${moved.toFixed(2)} m; Mana ${mana0.toFixed(2)} -> ${(await P()).mana.toFixed(2)}`);
  if (!(moved > 0.5)) problems.push(`possessed hare did not move: ${moved}`);
  if (!((await P()).mana < mana0)) problems.push('Mana did not drain');
  await shot('p3-moved');

  // 4. Eye view toggle.
  await tapSel('#pos-view');
  await wait(900);
  st = await P();
  if (st.view !== 'eye') problems.push(`view did not switch: ${st.view}`);
  await shot('p4-eye');
  await tapSel('#pos-view');
  await wait(600);

  // 5. Drink at a pond: put it on a shore with essence.
  await page.evaluate((i) => {
    const g = window.__tree;
    const pond = g.ponds.ponds[0];
    pond.essence = 5;
    const p = g.forest.props[i].root.position;
    const dx = 0 - pond.x;
    const dz = 0 - pond.z;
    const len = Math.hypot(dx, dz) || 1;
    p.x = pond.x + (dx / len) * (pond.radius + 0.6);
    p.z = pond.z + (dz / len) * (pond.radius + 0.6);
  }, pet);
  await wait(800);
  const e0 = await page.evaluate(() => window.__tree.ponds.ponds[0].essence);
  await tapSel('#pos-actions [data-action="drink"]');
  await wait(1200);
  st = await P();
  const e1 = await page.evaluate(() => window.__tree.ponds.ponds[0].essence);
  if (!st.drinking || !(e1 < e0)) problems.push(`drink failed: ${JSON.stringify(st)} essence ${e0} -> ${e1}`);
  await shot('p5-drink');

  // 6. Attack a wild creature brought next to it.
  const hit = await page.evaluate((i) => {
    const g = window.__tree;
    const me = g.forest.props[i].root.position;
    const j = g.forest.interactables.findIndex((it, k) => k !== i && it.isCreatureForm() && it.isAvailable() && !g.bonds.isFriendly(it));
    const prey = g.forest.interactables[j];
    g.forest.props[j].root.position.set(me.x + 0.4, me.y, me.z);
    const before = prey.getHealth();
    g.possession.link.act('attack');
    return { before, after: prey.getHealth() };
  }, pet);
  if (!(hit.after < hit.before)) problems.push(`attack did no damage: ${JSON.stringify(hit)}`);
  await wait(400);
  await shot('p6-attack');

  // 7. A huge hit snaps you back before it would die; it survives and flees.
  await watchToasts();
  const hurt = await page.evaluate((i) => {
    const it = window.__tree.forest.interactables[i];
    const r = it.applyDamage(999);
    return { killed: r.killed, hp: it.getHealth() };
  }, pet);
  await wait(1200);
  st = await P();
  const t7 = await seenToast('badly hurt');
  if (hurt.killed || !(hurt.hp > 0) || st.kind !== null || !/badly hurt/.test(t7)) problems.push(`snap-back: ${JSON.stringify({ hurt, st, t7 })}`);
  await shot('p7-snapback');

  // 8. Shared Sight: no joystick, a label of what it sees; friendly guard is back on.
  const guarded = await page.evaluate((i) => {
    const it = window.__tree.forest.interactables[i];
    it.heal();
    return it.applyDamage(1).dealt === 0;
  }, pet);
  if (!guarded) problems.push('friendly guard not restored after possession');
  await page.evaluate(() => window.__tree.toast.show('', 0.01));
  await select();
  await page.locator('#panel').getByText('Shared Sight', { exact: true }).first().tap();
  await wait(1500);
  st = await P();
  if (st.kind !== 'sight') problems.push(`sight did not start: ${JSON.stringify(st)}`);
  if (await page.locator('#pos-joystick').isVisible()) problems.push('joystick shown in Shared Sight');
  const sees = await page.locator('#pos-seen').isVisible() ? await page.locator('#pos-seen').innerText() : '';
  console.log(`Shared Sight label: "${sees}"`);
  await shot('p8-sight');

  // 9. Out of Mana: back to the tree.
  await watchToasts();
  await page.evaluate(() => window.__tree.resources.restore({ Mana: 0.05 }));
  await wait(1500);
  st = await P();
  const t9 = await seenToast('Out of Mana');
  if (st.kind !== null || !/Out of Mana/.test(t9)) problems.push(`no snap-back at 0 Mana: ${JSON.stringify({ st, t9 })}`);
  await shot('p9-out-of-mana');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('p-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('possession e2e OK');
