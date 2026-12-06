// Headless check: the monster screen's Bosses tab. A tamed boss is given its area (refused while a wild boss
// reigns there), its focus set, its crew shown and a member moved to the tree; crews grow with play time, no
// wild boss rises in a ruled area, a courier is sent; all kept through a reload.
// Writes tests/e2e/shots/bt*.png; exits 1 on any problem.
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
  await page.locator(sel).first().scrollIntoViewIfNeeded();
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel);
const R = () =>
  page.evaluate(() => {
    const g = window.__tree;
    const boss = g.forest.interactables.find((x) => g.bossRule.isTamedBoss(x));
    if (!boss) return null;
    const r = g.bossRule.rule(boss);
    return { index: boss.index, area: r?.area ?? null, focus: g.bossRule.focus(boss), crew: g.bossRule.crewOf(boss).length, reign: !!g.areaBosses.reigning('mire'), courier: g.bossRule.courier(boss)?.phase ?? null };
  });

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  // Tame the Mire's boss: its reign ends and its followers become the tree's.
  const tamed = await page.evaluate(() => {
    const g = window.__tree;
    const b = g.areaBosses.reigning('mire').it;
    const n = g.areaBosses.following(b).length;
    g.bonds.befriendNow(b);
    g.areaBosses.update(0);
    // The Glowdeep's wild boss still reigns: that area is refused.
    return { name: b.definition.DisplayName, followers: n, glow: !!g.areaBosses.reigning('glowdeep') };
  });
  console.log('tamed', JSON.stringify(tamed));
  await tapSel('#monsters-open');
  await wait(400);
  await tapSel('#monsters [data-filter="bosses"]');
  await wait(400);
  const panel = await text('#boss-tab');
  if (!panel.includes(tamed.name) || !panel.includes('Rules no area')) problems.push(`bosses tab: ${panel.slice(0, 200)}`);
  await shot('bt0-bosses');
  await tapSel('#boss-tab [data-act="pick"]');
  await wait(300);
  await shot('bt1-areas');
  const glowWhy = await text('#boss-tab [data-area="glowdeep"]');
  if (!/still reigns/.test(glowWhy)) problems.push(`glowdeep should be refused: ${glowWhy}`);
  await tapSel('#boss-tab [data-area="glowdeep"]');
  await wait(200);
  if ((await R()).area !== null) problems.push('assigned to a reigning area');
  await tapSel('#boss-tab [data-area="mire"]');
  await wait(400);
  let r = await R();
  if (r.area !== 'mire') problems.push(`not assigned: ${JSON.stringify(r)}`);
  if (r.crew !== tamed.followers) problems.push(`crew ${r.crew}, followers were ${tamed.followers}`);
  await tapSel('#boss-tab [data-focus="hunt"]');
  await wait(300);
  if ((await R()).focus !== 'hunt') problems.push('focus not set');
  const ruled = await text('#boss-tab');
  if (!/Rules Old Jaw Mire/.test(ruled) || !/Crew \d+ \/ 50 · next in 10:00|Crew \d+ \/ 50 · next in 9:5/.test(ruled)) problems.push(`panel after assign: ${ruled.slice(0, 260)}`);
  await shot('bt2-ruling');
  // Its crew, and moving one to the tree.
  await tapSel('#boss-tab [data-act="crew"]');
  await wait(500);
  const title = await text('#monsters .s-title');
  if (!/crew · \d+/.test(title)) problems.push(`crew title: ${title}`);
  await shot('bt3-crew');
  await tapSel('#monsters .ms-card');
  await wait(400);
  await shot('bt4-member');
  const moves = await page.evaluate(() => [...document.querySelectorAll('#monsters [data-move]')].map((b) => b.dataset.move));
  if (!moves.includes('tree') || !moves.includes('spirit')) problems.push(`moves: ${moves}`);
  await tapSel('#monsters [data-move="tree"]');
  await wait(400);
  r = await R();
  if (r.crew !== tamed.followers - 1) problems.push(`after moving one to the tree: crew ${r.crew}`);
  const sub = await text('#monsters .ms-detail .ms-sub');
  if (!/The tree's monster/.test(sub)) problems.push(`moved member: ${sub}`);
  // Play time: a new member every 10 min, no wild boss rises, a courier carries the haul.
  await page.evaluate(() => {
    const g = window.__tree;
    g.bossRule.update(601);
    g.areaBosses.hurry();
    g.areaBosses.update(1);
    const boss = g.forest.interactables.find((x) => g.bossRule.isTamedBoss(x));
    g.bossRule.addHaul(boss, 40);
    g.bossRule.update(1);
  });
  r = await R();
  if (r.crew !== tamed.followers) problems.push(`no new member: ${r.crew}`);
  if (r.reign) problems.push('a wild boss rose in a ruled area');
  if (r.courier !== 'go') problems.push(`no courier: ${r.courier}`);
  await tapSel('#monsters [data-filter="bosses"]');
  await wait(500);
  const out = await text('#boss-tab');
  if (!/Courier .*carrying/.test(out)) problems.push(`courier line: ${out.slice(0, 300)}`);
  await shot('bt5-courier');
  // Saved through a reload.
  const before = await R();
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(5000);
  const after = await R();
  for (const k of ['area', 'focus', 'crew', 'courier']) if (after?.[k] !== before[k]) problems.push(`after reload ${k}: ${before[k]} -> ${after?.[k]}`);
  if (after?.reign) problems.push('a wild boss reigns after the reload');
  await tapSel('#monsters-open');
  await wait(400);
  await tapSel('#monsters [data-filter="bosses"]');
  await wait(400);
  await shot('bt6-reloaded');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('bt-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('bosses tab e2e OK');
