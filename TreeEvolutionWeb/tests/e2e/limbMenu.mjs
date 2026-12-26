// Limb menus (user 2026-12-06): a tapped branch / root / vine / sub-branch opens the Tree Status sheet with its
// card as the first tab and every other tab working; the control HUD menu button opens the same sheet; every tab
// button stays inside the sheet. npm run build first.
// Writes tests/e2e/shots/lm*.png; exits 1 on any problem.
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
const G = () => page.evaluate(() => window.__tree.debugGrowth());
const sheet = () =>
  page.evaluate(() => {
    const st = document.getElementById('status');
    const panel = st.querySelector(':scope > .panel').getBoundingClientRect();
    const tabs = [...st.querySelectorAll('.st-tab')].filter((b) => b.style.display !== 'none');
    const outside = tabs.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.left < panel.left - 0.5 || r.right > panel.right + 0.5 || r.top < panel.top - 0.5 || r.bottom > panel.bottom + 0.5 || b.scrollWidth > b.clientWidth + 1;
    });
    const vis = (sel) => {
      const e = st.querySelector(sel);
      return !!e && e.getBoundingClientRect().height > 0;
    };
    return {
      open: st.classList.contains('open'),
      tabs: tabs.map((b) => b.textContent),
      on: st.querySelector('.st-tab.on')?.dataset.tab,
      outside: outside.map((b) => b.textContent),
      card: vis('#limbcard'),
      panelInView: panel.top >= -0.5 && panel.bottom <= innerHeight + 0.5,
      title: st.querySelector('#limbcard .p-name')?.textContent,
    };
  });
// Every tab of the sheet: shown, and its buttons inside the sheet.
const allTabs = async (label) => {
  for (const tab of ['status', 'upgrades', 'skills', 'evolution', 'quests']) {
    await tapSel(`#status [data-tab="${tab}"]`);
    await wait(300);
    const s = await sheet();
    if (s.on !== tab) problems.push(`${label}: tab ${tab} did not open (${s.on})`);
    if (s.card) problems.push(`${label}: limb card still showing on ${tab}`);
    if (s.outside.length) problems.push(`${label}: tabs off the sheet: ${s.outside.join(', ')}`);
  }
  await tapSel('#status [data-tab="limb"]');
  await wait(300);
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades

  // Tree Status from the day clock: five tabs, all inside the sheet, no limb tab.
  await tapSel('#clock');
  await wait(600);
  let s = await sheet();
  if (s.tabs.length !== 5 || s.outside.length || !s.panelInView) problems.push(`clock sheet: ${JSON.stringify(s)}`);
  await tapSel('#status [data-tab="quests"]');
  await wait(300);
  await shot('lm1-quests-tab');
  await tapSel('#status button[aria-label="Close status"]');
  await wait(500);

  // Split a branch, then tap a sub-branch: the sheet opens on its card.
  const sub = await page.evaluate(() => {
    const g = window.__tree;
    g.resources.ledger.setValue('NatureEnergy', g.resources.capacity('NatureEnergy'));
    const b = g.limbs.network.ofKind('branch').find((l) => !l.sealed);
    if (b.length < 1.2) g.limbs.network.growFree(b, 1.2 - b.length, g.limbs.ctx.space('branch'));
    const r = g.limbs.network.split(b, g.limbs.ctx);
    return r.ok ? { parent: b.id, kids: r.children.map((c) => c.id), names: r.children.map((c) => c.name) } : { reason: r.reason };
  });
  if (!sub.kids) throw new Error(`split failed: ${sub.reason}`);
  await wait(800);
  let picked = null;
  for (const id of sub.kids) {
    const p = await page.evaluate((id) => window.__tree.debugLimbScreenPoint(id, 'tip'), id);
    if (!p || p.x < 60 || p.x > 800 || p.y < 60 || p.y > 360) continue;
    await page.touchscreen.tap(p.x, p.y);
    await wait(900);
    picked = (await G()).selected;
    if (picked !== null) break;
  }
  if (!sub.kids.includes(picked)) problems.push(`tapping a sub-branch selected ${picked}, wanted one of ${sub.kids}`);
  s = await sheet();
  if (!s.open || s.on !== 'limb' || !s.card || s.tabs.length !== 6) problems.push(`sub-branch sheet: ${JSON.stringify(s)}`);
  if (s.outside.length || !s.panelInView) problems.push(`sub-branch sheet layout: ${JSON.stringify(s)}`);
  await shot('lm2-subbranch-card');
  await allTabs('sub-branch');
  await tapSel('#status [data-tab="quests"]');
  await wait(300);
  await shot('lm3-subbranch-quests');
  await tapSel('#status [data-tab="limb"]');
  await wait(300);
  // Close: the limb is let go and the world speeds up again.
  await tapSel('#status button[aria-label="Close status"]');
  await wait(600);
  let gs = await G();
  if (gs.selected !== null || gs.card || (await sheet()).open) problems.push(`close did not let go: ${JSON.stringify({ sel: gs.selected, card: gs.card })}`);

  // The list: sub-branches right under their parent, indented; a row opens the same sheet.
  await tapSel('#net-open');
  await wait(800);
  const order = await page.evaluate(() => [...document.querySelectorAll('#network .net-row')].filter((r) => r.style.display !== 'none').map((r) => ({ id: Number(r.dataset.limb), pad: parseFloat(r.style.paddingLeft) })));
  const pi = order.findIndex((r) => r.id === sub.parent);
  if (!(order[pi + 1]?.id === sub.kids[0] && order[pi + 2]?.id === sub.kids[1] && order[pi + 1].pad > order[pi].pad)) problems.push(`list order: ${JSON.stringify(order)}`);
  await shot('lm4-list');
  const root = (await G()).limbs.find((l) => l.kind === 'root');
  await tapSel(`#network .net-row[data-limb="${root.id}"]`);
  await wait(900);
  s = await sheet();
  if (!s.open || s.on !== 'limb' || s.title !== root.name) problems.push(`root from list: ${JSON.stringify(s)}`);
  await allTabs('root');
  // Control from the card: the sheet closes and the root is steered.
  await tapSel('#limbcard [data-action="control"]');
  await wait(2500);
  gs = await G();
  s = await sheet();
  if (gs.controlled !== root.id || s.open) problems.push(`control from the card: controlled ${gs.controlled}, sheet open ${s.open}`);

  // Control mode: the menu button opens the sheet on the steered root; the control HUD hides under it.
  await tapSel('#ctl-menu');
  await wait(700);
  s = await sheet();
  const hudHidden = await page.evaluate(() => getComputedStyle(document.getElementById('control')).visibility === 'hidden');
  if (!s.open || s.on !== 'limb' || s.title !== root.name || !hudHidden) problems.push(`control menu: ${JSON.stringify({ ...s, hudHidden })}`);
  await shot('lm5-control-menu');
  await allTabs('control');
  await tapSel('#status button[aria-label="Close status"]');
  await wait(600);
  gs = await G();
  const hudBack = await page.evaluate(() => getComputedStyle(document.getElementById('control')).visibility !== 'hidden');
  if (gs.controlled !== root.id || !hudBack) problems.push(`after closing the control menu: controlled ${gs.controlled}, HUD shown ${hudBack}`);
  await shot('lm6-control-back');
  // A vine's card too.
  await page.evaluate(() => window.__tree.limbs.exitControl());
  await wait(1500);
  const vine = await page.evaluate(() => {
    const g = window.__tree;
    while (g.limbs.network.vineCount() < 1) g.limbs.network.addVine(g.limbs.ctx.space('vine'));
    const v = g.limbs.network.ofKind('vine')[0];
    g.limbs.select(v);
    return v.name;
  });
  await wait(700);
  s = await sheet();
  if (!s.open || s.title !== vine || s.outside.length) problems.push(`vine sheet: ${JSON.stringify(s)}`);
  await shot('lm7-vine-card');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('lm-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('limb menu e2e OK');
