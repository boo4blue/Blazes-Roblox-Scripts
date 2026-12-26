// Headless check of the area boss choice (open world step C part 4c; npm run build first): a boss is held at 1%
// health, the Possess / Spare / Kill menu opens beside it, each choice does what it says, and a way stronger tree may
// tame one untouched. Shots: tests/e2e/shots/bc*.png; exits 1 on any problem.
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
const menu = () => page.evaluate(() => {
  const m = document.getElementById('bossmenu');
  return { open: !!m?.classList.contains('open'), text: m?.innerText ?? '', enabled: [...(m?.querySelectorAll('[data-tap]') ?? [])].filter((b) => b.style.display !== 'none' && !b.classList.contains('unavailable')).map((b) => b.dataset.tap) };
});

// Puts the spirit (summoned, guarding: she stays put) beside area `i`'s boss, the boss facing her.
const beside = (i) =>
  page.evaluate((i) => {
    const g = window.__tree;
    const grp = g.forest.population.groups[i];
    const b = g.areaBosses.reigning(grp.area.t.Id);
    const s = g.spirit;
    if (!s.summoned) s.summon();
    if (s.host >= 0) s.release();
    s.setMode?.('guard');
    const p = b.creature.root.position;
    // She keeps walking back to her post: hold her beside the boss until she takes a body or the next beside().
    clearInterval(window.__pin);
    const pin = () => {
      if (s.host >= 0) return clearInterval(window.__pin);
      s.x = p.x + 1.5;
      s.z = p.z;
    };
    pin();
    window.__pin = setInterval(pin, 16);
    return { index: b.it.index, name: b.it.definition.DisplayName, level: b.it.getLevel(), max: b.it.maxHealth(), followers: g.areaBosses.following(b.it).length };
  }, i);
const beat = (index) =>
  page.evaluate((index) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === index);
    for (let k = 0; k < 20; k++) it.applyDamage(it.maxHealth() * 10, true);
    return { hp: it.getHealth(), max: it.maxHealth(), alive: it.isCreatureForm() && it.isAvailable() };
  }, index);
const boss = (index) =>
  page.evaluate((index) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === index);
    const slot = g.forest.population.slot(index);
    return { hp: it.getHealth(), max: it.maxHealth(), alive: it.isCreatureForm() && it.isAvailable(), bonded: g.bonds.isBonded(it), reigning: !!g.areaBosses.reigning(slot.area.t.Id), nextIn: g.areaBosses.nextIn(slot.area.t.Id) };
  }, index);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades

  // 1. The Mire boss is held at 1% health; the menu opens beside it.
  const a = await beside(0);
  const followersBefore = await page.evaluate((index) => {
    const g = window.__tree;
    return g.areaBosses.following(g.forest.interactables.find((x) => x.index === index)).map((f) => f.index);
  }, a.index);
  const r = await beat(a.index);
  console.log(JSON.stringify({ boss: a, after: r }));
  if (!r.alive) problems.push('the boss died from damage (no floor)');
  if (Math.abs(r.hp - 0.01 * r.max) > 1e-6) problems.push(`boss health ${r.hp} not at 1% of ${r.max}`);
  await wait(700);
  let m = await menu();
  console.log(JSON.stringify(m));
  if (!m.open) problems.push('menu did not open beside the beaten boss');
  if (!/follower/.test(m.text) || !/Health [\d.]+ \/ [\d.]+ \(1%\)/.test(m.text)) problems.push(`menu numbers: ${m.text}`);
  for (const id of ['possess', 'spare', 'kill']) if (!m.enabled.includes(id)) problems.push(`${id} not offered: ${m.enabled}`);
  if (m.enabled.includes('tame')) problems.push('a Mortal tree may not tame a boss');
  await shot('bc1-menu');

  // 2. Possess: she goes in; her servant time is the boss's (longer than 3 days).
  await tapSel('#bossmenu [data-tap="possess"]');
  await wait(500);
  const pz = await page.evaluate((index) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === index);
    const day = g.spirit.api.daySeconds();
    return { host: g.spirit.host, days: g.spirit.servantNeed(it) / day, still: !!g.areaBosses.reigning(g.forest.population.slot(index).area.t.Id) };
  }, a.index);
  console.log(JSON.stringify(pz));
  if (pz.host !== a.index) problems.push(`possess did not take the boss: ${JSON.stringify(pz)} toast=${await toastText()}`);
  if (!(pz.days > 3)) problems.push(`boss servant days ${pz.days} not above 3`);
  if (!pz.still) problems.push('merely possessing the boss ended its reign');
  await shot('bc2-possessed');

  // 3. Release, then Kill: the reign ends, its followers are tames, the next boss is 30 minutes away.
  await page.evaluate(() => window.__tree.spirit.release());
  await beside(0);
  await wait(700);
  m = await menu();
  if (!m.enabled.includes('kill')) problems.push(`kill not offered after release: ${JSON.stringify(m)}`);
  await tapSel('#bossmenu [data-tap="kill"]');
  await wait(500);
  const k = await boss(a.index);
  const tamed = await page.evaluate((ids) => ids.filter((i) => { const g = window.__tree; return g.bonds.isBonded(g.forest.interactables.find((x) => x.index === i)); }).length, followersBefore);
  console.log(JSON.stringify({ k, tamed, of: followersBefore.length, toast: await toastText() }));
  if (k.alive) problems.push('the boss survived Kill');
  if (k.reigning) problems.push('the reign did not end');
  if (!(k.nextIn > 1790)) problems.push(`next boss in ${k.nextIn} s, not 30 min`);
  if (tamed !== followersBefore.length) problems.push(`${tamed} of ${followersBefore.length} followers became tames`);
  if ((await menu()).open) problems.push('menu still open after Kill');
  await shot('bc3-killed');

  // 4. Spare: back to full health, keeps its reign, and now takes trust: Life Essence tames it (and its followers).
  const b = await beside(1);
  const wary = await page.evaluate((i) => { const g = window.__tree; const it = g.forest.interactables.find((x) => x.index === i); g.essence.amount = g.essence.capacity; return g.bonds.feedBlock(it, g.essence, true); }, b.index);
  if (!/spare/i.test(wary)) problems.push(`an unspared boss took essence: "${wary}"`);
  await beat(b.index);
  await wait(700);
  await tapSel('#bossmenu [data-tap="spare"]');
  await wait(400);
  const sp = await boss(b.index);
  const trust = await page.evaluate((i) => { const g = window.__tree; const it = g.forest.interactables.find((x) => x.index === i); return { trust: g.bonds.get(it).trust, need: g.bonds.trustNeeded(it) }; }, b.index);
  console.log(JSON.stringify({ spare: sp, trust, toast: await toastText() }));
  if (!(sp.alive && sp.reigning && Math.abs(sp.hp - sp.max) < 1e-6)) problems.push(`spare: ${JSON.stringify(sp)}`);
  if (!(trust.trust >= 1 && trust.need > 3)) problems.push(`spare trust: ${JSON.stringify(trust)}`);
  if (!/trust \d+\/\d+/.test(await toastText())) problems.push(`spare toast: ${await toastText()}`);
  await wait(700);
  if ((await menu()).open) problems.push('menu reopened right after Spare');
  await shot('bc4-spared');
  const fed = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === i);
    const fol = g.areaBosses.following(it).map((f) => f.index);
    const msgs = [];
    for (let k = 0; k < 30 && !g.bonds.isBonded(it); k++) {
      g.essence.amount = g.essence.capacity;
      const r = g.bonds.feed(it, g.essence, true);
      msgs.push(r.message);
      if (r.befriended) g.onBefriended(it);
    }
    return { feedings: msgs.length, last: msgs.at(-1), bonded: g.bonds.isBonded(it), fol };
  }, b.index);
  await wait(500);
  const after = await boss(b.index);
  const folTamed = await page.evaluate((ids) => ids.filter((i) => { const g = window.__tree; return g.bonds.isBonded(g.forest.interactables.find((x) => x.index === i)); }).length, fed.fol);
  console.log(JSON.stringify({ fed, after, folTamed }));
  if (!fed.bonded || fed.feedings !== trust.need - trust.trust) problems.push(`essence taming: ${JSON.stringify(fed)} (needed ${trust.need - trust.trust})`);
  if (after.reigning) problems.push('the reign did not end after taming with essence');
  if (folTamed !== fed.fol.length) problems.push(`${folTamed} of ${fed.fol.length} followers joined after the essence tame`);

  // 5. A way stronger tree (Ascendant) tames an untouched boss: it and its followers join.
  const c = await beside(2);
  await page.evaluate(() => { window.__tree.rank.tierValue = 2; });
  await wait(700);
  m = await menu();
  console.log(JSON.stringify({ c, m }));
  if (!m.enabled.includes('tame')) problems.push(`tame not offered to an Ascendant tree: ${JSON.stringify(m)}`);
  if (m.enabled.includes('kill')) problems.push('kill offered on an untouched boss');
  await shot('bc5-tame-offer');
  await tapSel('#bossmenu [data-tap="tame"]');
  await wait(800);
  const tm = await boss(c.index);
  const left = await page.evaluate((i) => window.__tree.areaBosses.following(window.__tree.forest.interactables.find((x) => x.index === i)).length, c.index);
  console.log(JSON.stringify({ tame: tm, wildFollowersLeft: left }));
  if (!(tm.bonded && !tm.reigning)) problems.push(`tame: ${JSON.stringify(tm)}`);

  // 6. A spared boss with trust is at peace (it and its followers); hurting one of them breaks it.
  const d = await beside(3);
  await beat(d.index);
  await wait(700);
  await tapSel('#bossmenu [data-tap="spare"]');
  await wait(400);
  const peace = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === i);
    const f = g.areaBosses.following(it)[0];
    const before = { boss: g.areaBosses.peaceful(it), follower: f ? g.areaBosses.peaceful(f) : null, spiritFoe: g.spirit.isFoe(it) };
    if (f) f.applyDamage(0.5, true);
    else it.applyDamage(0.5, true);
    return { before, after: { boss: g.areaBosses.peaceful(it), trust: g.bonds.get(it).trust, wary: g.bonds.trustBlock(it), spiritFoe: g.spirit.isFoe(it) }, toast: document.getElementById('toast')?.textContent };
  }, d.index);
  console.log(JSON.stringify(peace));
  if (!(peace.before.boss && peace.before.follower !== false && !peace.before.spiritFoe)) problems.push(`not at peace after Spare: ${JSON.stringify(peace.before)}`);
  if (peace.after.boss || peace.after.trust !== 0 || !peace.after.wary || !peace.after.spiritFoe) problems.push(`trust not broken by an attack: ${JSON.stringify(peace.after)}`);
  if (!/turn on you/.test(peace.toast ?? '')) problems.push(`no broken-trust toast: ${peace.toast}`);
  await shot('bc6-trust-broken');

  // 7. Bosses grow: one level every Boss.LevelUpMinutes of play time (shown on the menu).
  const growth = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === i);
    const id = g.forest.population.slot(i).area.t.Id;
    const lv = it.getLevel();
    const wait = g.areaBosses.levelUpIn(id);
    g.areaBosses.update(wait + 0.01);
    return { lv, after: it.getLevel(), wait, grown: g.areaBosses.grownLevels(it) };
  }, d.index);
  console.log(JSON.stringify({ growth }));
  if (!(growth.after === growth.lv + 1 && growth.grown >= 1 && growth.wait <= 600)) problems.push(`growth: ${JSON.stringify(growth)}`);
  await beat(d.index);
  await wait(700);
  const mg = await menu();
  if (!/next Lv in \d+:\d\d/.test(mg.text)) problems.push(`menu has no level-up countdown: ${mg.text}`);

  // 7b. Bosses gain a follower every Boss.FollowerSpawnMinutes of play time (shown on the menu as "+1 in m:ss").
  const spawn = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables.find((x) => x.index === i);
    const slot = g.forest.population.slot(i);
    const id = slot.area.t.Id;
    const before = g.areaBosses.following(it).length;
    const wait = g.areaBosses.followerIn(id);
    g.areaBosses.update(wait + 0.01);
    const fol = g.areaBosses.following(it);
    const last = fol[fol.length - 1];
    const body = last ? g.forest.population.slot(last.index).creature : null;
    const p = body?.root.position;
    return { before, after: fol.length, wait, visible: !!last && !last.isDormant() && last.isAvailable() && !!body, inArea: p ? Math.hypot(p.x - slot.area.cx, p.z - slot.area.cz) <= Math.max(slot.area.rx, slot.area.rz) : false };
  }, d.index);
  console.log(JSON.stringify({ spawn }));
  if (!(spawn.after === spawn.before + 1 && spawn.wait <= 600 && spawn.visible && spawn.inArea)) problems.push(`follower spawn: ${JSON.stringify(spawn)}`);
  await beat(d.index);
  await wait(700);
  const ms = await menu(); // the card stays dismissed for this boss: its text is still kept up to date
  if (!/\d+ \/ 50 followers? · \+1 in \d+:\d\d/.test(ms.text)) problems.push(`menu has no follower countdown: ${ms.text}`);
  await shot('bc6b-follower-spawn');

  // 8. A raid: an angry boss's followers show up by the tree and head for it; then the camera looks at them.
  const raid = await page.evaluate(() => {
    const g = window.__tree;
    const grp = g.forest.population.groups[4];
    const b = g.areaBosses.reigning(grp.area.t.Id);
    const n = g.bossRaids.start(grp.area.t.Id, b.it);
    const [tx, , tz] = g.forest.sapling.trunk;
    const fol = g.areaBosses.following(b.it);
    const far = fol.map((f) => { const p = g.forest.population.slot(f.index).creature.root.position; return Math.hypot(p.x - tx, p.z - tz); });
    return { n, raiders: fol.filter((f) => g.bossRaids.raider(f)).length, maxD: Math.max(...far), minD: Math.min(...far), toast: document.getElementById('toast')?.textContent };
  });
  console.log(JSON.stringify({ raid }));
  if (!(raid.n >= 1 && raid.raiders === raid.n)) problems.push(`raid: ${JSON.stringify(raid)}`);
  if (!(raid.maxD < 60)) problems.push(`raiders did not arrive by the tree: ${JSON.stringify(raid)}`);
  if (!/^Raid!/.test(raid.toast ?? '')) problems.push(`no raid toast: ${raid.toast}`);
  await wait(3000);
  await page.evaluate(() => {
    const g = window.__tree;
    const grp = g.forest.population.groups[4];
    const b = g.areaBosses.reigning(grp.area.t.Id);
    const f = g.areaBosses.following(b.it)[0];
    g.interaction.select(f);
  });
  await wait(1500);
  await shot('bc7-raid');

  // 9. A gift from a boss the tree's side far outstrips: the card offers Accept / Attack (bearer placed by the tree).
  const sendGift = (gi) => page.evaluate((gi) => {
    const g = window.__tree;
    const grp = g.forest.population.groups[gi];
    const b = g.areaBosses.reigning(grp.area.t.Id);
    g.essence.amount = 0;
    const ok = g.bossRaids.sendGift(grp.area.t.Id, b.it);
    const gift = g.bossRaids.gift;
    const s = g.forest.population.slot(gift.bearer.index);
    const h = g.forest.population.home(s); // its camp spot by the trunk: put it there (no 40 m walk in the test)
    s.creature.moveHome(h.x, g.forest.population.homeY(s.kind, h.x, h.z), h.z);
    g.interaction.deselect(); // a creature card open would cover the gift card (it waits until that closes)
    g.rig.focusOn(s.it.focusPoint());
    return { ok, essence: gift.essence, nutrients: gift.nutrients, n0: g.resources.get('Nutrients'), toast: document.getElementById('toast')?.textContent };
  }, gi);
  const gift = await sendGift(5);
  console.log(JSON.stringify({ gift }));
  if (!gift.ok || !/gift/.test(gift.toast ?? '')) problems.push(`gift not sent: ${JSON.stringify(gift)}`);
  await wait(1200);
  const gc = await page.evaluate(() => { const m = document.getElementById('giftcard'); return { open: !!m?.classList.contains('open'), text: m?.innerText ?? '' }; });
  if (!gc.open || !/Life Essence \+\d+ · Nutrients \+\d+ · waits \d+:\d\d/.test(gc.text)) problems.push(`gift card: ${JSON.stringify(gc)}`);
  await shot('bc8-gift');
  await tapSel('#giftcard [data-tap="accept"]');
  await wait(500);
  const acc = await page.evaluate(() => ({ e: window.__tree.essence.amount, n: window.__tree.resources.get('Nutrients'), gift: !!window.__tree.bossRaids.gift, toast: document.getElementById('toast')?.textContent }));
  console.log(JSON.stringify({ acc }));
  if (!(acc.e > 0 && !acc.gift && /Gift accepted/.test(acc.toast ?? ''))) problems.push(`accept: ${JSON.stringify(acc)}`);

  // 10. Attacking a gift bearer: war, a raid at once.
  const gift2 = await sendGift(6);
  if (!gift2.ok) problems.push(`second gift not sent: ${JSON.stringify(gift2)}`);
  await wait(1200);
  // Keep every toast from here: a later one (the spirit fading in the raid) can cover the raid toast.
  await page.evaluate(() => {
    window.__toasts = [];
    const el = document.getElementById('toast');
    new MutationObserver(() => window.__toasts.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await tapSel('#giftcard [data-tap="attack"]');
  await wait(500);
  const war = await page.evaluate(() => {
    const g = window.__tree;
    const id = g.forest.population.groups[6].area.t.Id;
    const all = [...window.__toasts, document.getElementById('toast')?.textContent ?? ''];
    return { war: g.bossRaids.atWar(id), raids: g.bossRaids.active.filter((r) => r.area === id).length, toast: all.find((x) => /^Raid!/.test(x)) ?? all.at(-1) };
  });
  console.log(JSON.stringify({ war }));
  if (!(war.war && war.raids === 1 && /^Raid!/.test(war.toast ?? ''))) problems.push(`war: ${JSON.stringify(war)}`);
  await wait(800);
  await shot('bc9-war');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('bc-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('boss choice OK');
