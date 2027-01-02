// Headless check of Settings › Dev (npm run build first): the tab, giving Evolution / resources, Tier,
// learning every skill and power, befriending the selected creature, and spawning + placing a creature.
// Writes tests/e2e/shots/dev*.png; exits 1 on any problem.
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
const devRow = (id) => page.locator(`[data-dev="${id}"]`);
const press = async (id, value) => {
  if (value !== undefined) await devRow(id).locator('.dev-num').fill(String(value));
  await devRow(id).locator('.dev-go').tap();
  await wait(250);
  return toastText();
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  // Select a wild creature first: the Dev tab acts on what was selected.
  const target = await page.evaluate(() => {
    const g = window.__tree;
    const it = g.forest.interactables.find((o) => o.isCreatureForm() && o.isAvailable() && !g.bonds.isBonded(o));
    g.interaction.select(it);
    return it.index;
  });
  await tapSel('[aria-label="Settings"]');
  await wait(600);
  await shot('dev1-settings-tab');
  await tapSel('[data-tab="dev"]');
  await wait(400);
  await shot('dev2-dev-tab');

  const ev0 = await page.evaluate(() => window.__tree.evolution.points);
  let t = await press('evolution', 250);
  const ev1 = await page.evaluate(() => window.__tree.evolution.points);
  if (Math.abs(ev1 - ev0 - 250) > 1e-6) problems.push(`evolution ${ev0} → ${ev1} (${t})`);
  t = await press('res-fill');
  const full = await page.evaluate(() => {
    const g = window.__tree;
    return ['NatureEnergy', 'Mana', 'Water', 'Nutrients'].every((id) => g.resources.room(id) < 1e-6);
  });
  if (!full || !/full/.test(t)) problems.push(`fill: ${t}`);
  t = await press('tier', 2);
  if ((await page.evaluate(() => window.__tree.rank.tier)) !== 2) problems.push(`tier: ${t}`);
  t = await press('skills');
  const sk = await page.evaluate(() => [window.__tree.rank.skills.length, window.__tree.reveal.toSave().seen.length]);
  if (!(sk[0] > 0 && sk[0] === sk[1])) problems.push(`skills ${sk} (${t})`);
  t = await press('befriend');
  if (!(await page.evaluate((i) => window.__tree.bonds.isBonded(window.__tree.forest.interactables.find((o) => o.index === i)), target))) problems.push(`befriend: ${t}`);
  t = await press('level', 20);
  if ((await page.evaluate((i) => window.__tree.forest.interactables.find((o) => o.index === i).getLevel(), target)) !== 20) problems.push(`level: ${t}`);
  // After the creature rows: this also summons the Spirit Servant, who may hunt the selected hare.
  t = await press('powers');
  if (!(await page.evaluate(() => window.__tree.beast.has('possession')))) problems.push(`powers: ${t}`);
  t = await press('days', 1);
  if (!/Skipped 1 day/.test(t)) problems.push(`days: ${t}`);
  // Scroll to the bottom for the spawn row.
  await page.locator('#settings-dev').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await wait(300);
  await shot('dev3-dev-bottom');

  // Spawn a hare at Lv 7 where the screen centre's ground is.
  await devRow('spawn').locator('select').selectOption('animal_hare');
  await devRow('spawn').locator('.dev-num').fill('7');
  await devRow('spawn').locator('.dev-go').tap();
  await wait(400);
  if (await page.evaluate(() => document.getElementById('settings').classList.contains('open'))) problems.push('Settings did not close for placing');
  if (!/Tap the ground/.test(await toastText())) problems.push(`no place prompt: ${await toastText()}`);
  await page.evaluate(() => window.__tree.interaction.deselect());
  await page.touchscreen.tap(434, 330);
  await wait(400);
  t = await toastText();
  if (!/Placed: .*Lv 7/.test(t)) problems.push(`place: ${t}`);
  const near = await page.evaluate(() => {
    const g = window.__tree;
    return g.forest.interactables.filter((o) => o.originalId === 'animal_hare' && o.isCreatureForm() && o.getLevel() === 7).length;
  });
  if (near < 1) problems.push('no Lv 7 hare after placing');
  await wait(1500);
  await shot('dev4-placed');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('dev e2e OK');
