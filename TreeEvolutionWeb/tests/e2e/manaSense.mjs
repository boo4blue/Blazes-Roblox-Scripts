// Mana Sense (npm run build first): the "Sense the Flow" quest shows in the Quests tab and the skill is hidden;
// absorbing its Mana reveals the skill (toast + Skills tab card); Learn costs 1 Evolution and adds a skill-bar
// toggle; labels over on-screen monsters in range show name, level, power, distance and HP / MP / ST with the
// strength colour; a monster off screen but next to a root is pinned to the screen edge; Off hides them all;
// a reload keeps it. Writes tests/e2e/shots/ms*.png; exits 1 on any problem.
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

const labels = () =>
  page.evaluate(() => {
    const g = window.__tree;
    return [...document.querySelectorAll('#mana-sense .ms-label')]
      .filter((n) => n.style.display !== 'none')
      .map((n) => {
        const it = g.forest.interactables.find((x) => x.index === Number(n.dataset.index));
        return { text: n.textContent, color: n.style.color, level: it?.getLevel(), pinned: n.dataset.pinned === 'true', edge: n.dataset.edge === 'true', index: it?.index };
      });
  });
const senseBtn = () => page.locator('#skillbar [data-skill="mana_sense"]');

try {
  await page.goto(url);
  await start(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await start(page);

  // 1. Locked: quest in the Quests tab, no card in Skills, no bar button.
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="quests"]');
  await wait(300);
  const q = await page.locator('#status [data-quest="q_mana_sense"]').innerText();
  if (!/Sense the Flow/.test(q) || !/0 \/ 30/.test(q) || !/Mana Sense/.test(q)) problems.push(`quest card: ${q}`);
  await shot('ms1-quest');
  await tapSel('#status [data-tab="skills"]');
  await wait(300);
  if (await page.locator('#status [data-sense]').count()) problems.push('Mana Sense card shown before the quest');
  await tapSel('button[aria-label="Close status"]');
  await wait(300);

  // 2. Absorb the Mana: revealed; learn it for 1 Evolution.
  await page.evaluate(() => {
    const t = window.__tree;
    t.debugQuestEvent({ type: 'absorb', resource: 'Mana', amount: 12 });
    t.debugQuestEvent({ type: 'absorb', resource: 'Mana', amount: 20 });
    t.evolution.add(3, 'quest');
  });
  await wait(400);
  const toast = await page.locator('#toast').innerText().catch(() => '');
  if (!/Mana Sense revealed/.test(toast)) problems.push(`no reveal toast: ${toast}`);
  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="skills"]');
  await wait(300);
  const card = await page.locator('#status [data-sense]').innerText();
  if (!/Mana Sense/.test(card) || !/Learn 1\.00/.test(card)) problems.push(`skills card: ${card}`);
  await shot('ms2-skills-card');
  const before = await page.evaluate(() => window.__tree.evolution.points);
  await tapSel('#status [data-sense] .st-buy');
  await wait(400);
  const after = await page.evaluate(() => window.__tree.evolution.points);
  if (Math.abs(before - after - 1) > 1e-6) problems.push(`learn cost ${before - after}`);
  const card2 = await page.locator('#status [data-sense]').innerText();
  if (!/Lv 1/.test(card2) || !/Sees 40 m/.test(card2) || !/Range /.test(card2)) problems.push(`learned card: ${card2}`);
  await shot('ms3-learned');
  await tapSel('button[aria-label="Close status"]');
  await wait(500);

  // 3. Monsters round the trunk, some stronger, some even, some weaker; a far range so the view shows several.
  await page.evaluate(() => {
    const g = window.__tree;
    for (let i = 0; i < 4; i++) g.manaSense.upgrade(() => true);
    let i = 0;
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel([1, 10, 20][i++ % 3]);
      o.heal();
    }
  });
  await wait(1200);
  const b = await senseBtn().innerText();
  if (!/Mana Sense/.test(b) || !/On · 100 m/.test(b)) problems.push(`bar button: ${b}`);
  let ls = await labels();
  console.log(`labels: ${ls.length}`, ls.slice(0, 4));
  if (!ls.length) problems.push('no labels with Mana Sense on');
  for (const l of ls) {
    if (!/Lv \d+ · Power \d+ · \d+ m/.test(l.text) || !/HP \d+ \/ \d+ · MP \d+ \/ \d+ · ST \d+ \/ \d+/.test(l.text)) problems.push(`label text: ${l.text}`);
  }
  await shot('ms4-labels');

  // 4. A monster behind the camera, out of range: a root point next to it pins its label to the edge.
  const pick = await page.evaluate(() => {
    const g = window.__tree;
    const cam = g.camera;
    cam.updateMatrixWorld();
    const tr = g.forest.sapling.trunk;
    const shown = new Set(g.senseMarks.map((m) => m.it.index));
    let best = null;
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm() || !o.isAvailable() || shown.has(o.index)) continue;
      const [x, y, z] = o.focusPoint();
      const v = cam.position.clone().set(x, y, z).project(cam);
      const off = v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1;
      const d = Math.hypot(x - tr[0], z - tr[2]);
      if (off && d > 2 && d < 1000 && (!best || d < best.d)) best = { i: o.index, d, x, z };
    }
    if (!best) return null;
    const root = g.limbs.network.ofKind('root')[0];
    root.points.push(cam.position.clone().set(best.x + 2, -1, best.z));
    return best;
  });
  if (!pick) problems.push('no off-screen monster to feel');
  await wait(800);
  ls = await labels();
  const pinned = ls.find((l) => pick && l.index === pick.i);
  console.log('pinned', pinned);
  if (!pinned || !pinned.pinned || !pinned.edge || !/[◂▸]/.test(pinned.text)) problems.push(`pinned label: ${JSON.stringify(pinned)}`);
  await shot('ms5-pinned');

  // 5. Off: no labels; reload keeps learned / level / off.
  await tapSel('#skillbar [data-skill="mana_sense"]');
  await wait(600);
  if ((await labels()).length) problems.push('labels while off');
  const offText = await senseBtn().innerText();
  if (!/Off/.test(offText)) problems.push(`off button: ${offText}`);
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await start(page);
  await wait(800);
  const st = await page.evaluate(() => window.__tree.manaSense.toSave());
  if (!st.learned || st.level !== 5 || st.on) problems.push(`after reload: ${JSON.stringify(st)}`);
  await shot('ms6-reload');
} catch (e) {
  problems.push(String(e));
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('OK');
