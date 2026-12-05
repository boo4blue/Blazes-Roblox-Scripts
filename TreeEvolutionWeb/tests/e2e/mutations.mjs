// Headless check of mutations (Advanced Tree Evolution part 3; npm run build first): play reveals a mutation
// (toast), the Evolution tab's Mutations view lists it, Take spends Evolution and changes stats, a clashing one
// shows why it is locked, and it survives a reload. Writes tests/e2e/shots/mu*.png; exits 1 on any problem.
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
const start = async (p) => {
  await p.getByText('Tap to start').waitFor({ timeout: 60000 });
  await p.touchscreen.tap(400, 300);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__tree.debugQuestPopupClear());
};
const url = `http://127.0.0.1:${server.address().port}/`;

try {
  await page.goto(url);
  await start(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await start(page);
  await page.evaluate(() => {
    const t = window.__tree;
    t.evolution.add(10, 'quest');
    t.debugQuestEvent({ type: 'absorb', resource: 'Nutrients', amount: 80 }); // discovers Stone Bark
    t.debugQuestEvent({ type: 'absorb', resource: 'Water', amount: 80 }); // discovers Supple Bark + Broad Leaves
  });
  await wait(800);
  const toast = await page.evaluate(() => document.body.innerText.match(/Mutation discovered: [^\n]*/)?.[0] ?? '');
  console.log(`toast: ${toast}`);
  if (!/Stone Bark/.test(toast)) problems.push(`no discovery toast: ${toast}`);
  await shot('mu1-discovered-toast');
  let mu = await page.evaluate(() => window.__tree.debugMutations());
  console.log(`before: ${JSON.stringify(mu)}`);
  for (const id of ['stone_bark', 'supple_bark', 'broad_leaves']) if (!mu.discovered.includes(id)) problems.push(`${id} not discovered`);
  const ironBefore = mu.ironbark;

  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="evolution"]');
  await wait(400);
  await tapSel('#open-evolution');
  await wait(800);
  await tapSel('#evolution-tab [data-view="mutations"]');
  await wait(400);
  if (!(await page.locator('#mutation-list').isVisible())) problems.push('Mutations view not shown');
  const rows = await page.locator('#mutation-list [data-mutation]').count();
  if (rows !== 24) problems.push(`expected 24 mutation rows, got ${rows}`);
  await shot('mu2-mutations-view');
  await page.locator('#mutation-list [data-mutation="stone_bark"]').scrollIntoViewIfNeeded();
  await shot('mu3-trunk');
  await tapSel('#mutation-list [data-mutation="stone_bark"] .st-buy');
  await wait(600);
  mu = await page.evaluate(() => window.__tree.debugMutations());
  console.log(`after take: ${JSON.stringify(mu)}`);
  if (mu.owned.join() !== 'stone_bark') problems.push(`take failed: ${JSON.stringify(mu)}`);
  if (!(Math.abs(mu.ironbark - ironBefore - 0.1) < 1e-9)) problems.push(`Ironbark did not rise by 0.1: ${ironBefore} -> ${mu.ironbark}`);
  await page.locator('#mutation-list [data-mutation="supple_bark"]').scrollIntoViewIfNeeded();
  await wait(200);
  const supple = await page.locator('#mutation-list [data-mutation="supple_bark"]').innerText();
  if (!/Cannot combine with Stone Bark/.test(supple)) problems.push(`clash not shown: ${supple}`);
  if ((await page.locator('#mutation-list [data-mutation="supple_bark"] .st-buy').count()) !== 0) problems.push('a clashing mutation has a Take button');
  await shot('mu4-owned-and-clash');
  const broad = await page.locator('#mutation-list [data-mutation="broad_leaves"]').innerText();
  if (!/0\.63 Evolution/.test(broad)) problems.push(`price did not grow: ${broad}`);
  await page.locator('#mutation-list [data-mutation="broad_leaves"]').scrollIntoViewIfNeeded();
  await shot('mu5-price-grows');
  await page.locator('#evolution-tab [data-view="species"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-view="species"]');
  await wait(300);
  if (!(await page.locator('#evolution-tab [data-path="spirit"]').isVisible())) problems.push('Species view did not come back');
  await tapSel('button[aria-label="Close evolution"]');
  await wait(300);
  await page.evaluate(() => window.__tree.saveNow());
  await page.close();

  const p2 = await context.newPage();
  p2.on('console', (m) => {
    if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`reload ${m.type()}: ${m.text()}`);
  });
  await p2.goto(url);
  await start(p2);
  await p2.waitForTimeout(800);
  const back = await p2.evaluate(() => window.__tree.debugMutations());
  const again = await p2.evaluate(() => document.body.innerText.match(/Mutation discovered: [^\n]*/)?.[0] ?? '');
  console.log(`after reload: ${JSON.stringify(back)}`);
  if (back.owned.join() !== 'stone_bark' || Math.abs(back.ironbark - mu.ironbark) > 1e-9) problems.push(`reload lost the mutation: ${JSON.stringify(back)}`);
  if (again) problems.push(`reload re-announced a discovery: ${again}`);
  await p2.close();
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('mu-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('mutations e2e OK');
