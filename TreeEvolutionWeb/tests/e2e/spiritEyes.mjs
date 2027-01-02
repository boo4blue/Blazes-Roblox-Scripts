// Headless check of the tree waypoint and Spirit Eyes while steering the Spirit Servant (user 2026-12-06):
// the edge arrow / trunk marker with its distance, the locked Eyes button, buying Spirit Eyes in her menu,
// labels coloured red / yellow / green by level and tagged when tamed, the toggle off, kept through a reload.
// Writes tests/e2e/shots/se*.png; exits 1 on any problem.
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
const S = () => page.evaluate(() => window.__tree.debugSpirit());
const act = (id) => page.evaluate((i) => window.__tree.spiritLink.act(i), id);
// The control view reads the keyboard / joystick every frame: hold W to go forward.
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));


const pos = () => page.evaluate(() => ({ x: window.__tree.spirit.x, z: window.__tree.spirit.z, t: window.__tree.clock.worldTime }));
const eyesBtn = () => page.locator('.ctl-action[data-action="spirit:eyes"]:visible');
const wp = () =>
  page.evaluate(() => {
    const e = document.getElementById('tree-waypoint');
    return { shown: e.style.display !== 'none', edge: e.classList.contains('edge'), text: e.textContent };
  });
// Visible labels: text, colour and the level / tone the game says they should have.
const labels = () =>
  page.evaluate(() => {
    const g = window.__tree;
    return [...document.querySelectorAll('#spirit-eyes .se-label')]
      .filter((n) => n.style.display !== 'none')
      .map((n) => {
        const it = g.forest.interactables.find((x) => x.index === Number(n.dataset.index));
        const kind = n.dataset.kind;
        const want = kind === 'creature' ? g.spiritEyes.color(g.spiritEyes.tone(it.getLevel())) : g.spiritEyes.t.Colors.Resource;
        return { kind, text: n.textContent, color: n.style.color, want, level: it?.getLevel() };
      });
  });
const hex = (rgb) => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(rgb);
  return m ? '#' + m.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('') : rgb;
};
const summon = async () => {
  await page.evaluate(() => window.__tree.beast.grant('spirit_servant'));
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);
};
const steerAt = (dx) =>
  page.evaluate((dx) => {
    const g = window.__tree;
    g.spirit.setMode('guard');
    const tr = g.forest.sapling.trunk;
    g.spirit.x = tr[0] + dx;
    g.spirit.z = tr[2];
    g.spirit.heading = 0; // facing away from the trunk
    g.spirit.goal = null;
    g.possession.startSpirit();
  }, dx);

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await summon();
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.level = 10;
    // Wild ones round her: some far stronger, some even, some weaker (Lv 1 keeps them from attacking).
    let i = 0;
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel([1, 10, 20][i++ % 3]);
      o.heal();
    }
  });
  await steerAt(20);
  await wait(2500);

  // 1. The waypoint: the trunk is behind her, so an edge arrow with the distance.
  let w = await wp();
  if (!w.shown || !w.edge || !/^Tree · 2\d m$/.test(w.text)) problems.push(`waypoint behind: ${JSON.stringify(w)}`);
  // 2. Spirit Eyes locked: the button says where to buy it, no labels.
  const locked = await eyesBtn().innerText();
  if (!/Buy Spirit Eyes in her menu/.test(locked)) problems.push(`locked button: ${locked}`);
  if ((await labels()).length) problems.push('labels while locked');
  await shot('se1-waypoint-edge');

  // 3. Buy it in her menu (Upgrades tab), then turn it on.
  await page.evaluate(() => window.__tree.spirit.progress.essence.add(100));
  await tapSel('#pos-status');
  await wait(500);
  await tapSel('#spirit-menu [data-tab="upgrades"]');
  await wait(300);
  const note = await page.evaluate(() => document.querySelector('#spirit-menu [data-upgrade="eyes"]').closest('.sm-row').textContent);
  if (!/Spirit Eyes/.test(note) || !/locked → sees 40 m/.test(note)) problems.push(`menu row: ${note}`);
  await tapSel('#spirit-menu [data-upgrade="eyes"]');
  await wait(300);
  await shot('se2-menu-bought');
  await tapSel('#spirit-menu .s-header .round');
  await wait(400);
  await page.waitForFunction(() => document.querySelector('.ctl-action[data-action="spirit:eyes"]')?.textContent.includes('Off'), null, { timeout: 3000 }).catch(() => {});
  await tapSel('.ctl-action[data-action="spirit:eyes"]');
  await wait(1200);
  const on = await eyesBtn().innerText();
  if (!/On · 40\s?m/.test(on)) problems.push(`button after on: ${on}`);
  await page.evaluate(() => window.__tree.possession.cam.resetLook(Math.PI)); // toward the trunk and the animals round it
  await wait(1200);
  // The three nearest animals: far stronger (red), even (yellow), weaker (green) than her Lv 10.
  await page.evaluate(() => {
    const g = window.__tree;
    const shown = [...document.querySelectorAll('#spirit-eyes .se-label[data-kind="creature"]')].filter((n) => n.style.display !== 'none').map((n) => Number(n.dataset.index));
    shown.slice(0, 3).forEach((idx, i) => g.forest.interactables.find((x) => x.index === idx).setLevel([20, 10, 1][i]));
  });
  await wait(1000);
  const L = await labels();
  console.log('labels', L.length, JSON.stringify(L.slice(0, 6)));
  if (!L.some((l) => l.kind === 'creature')) problems.push('no creature labels');
  for (const l of L) {
    if (hex(l.color) !== l.want.toLowerCase()) problems.push(`colour ${l.text}: ${hex(l.color)} want ${l.want}`);
    if (!/\d+ m$/.test(l.text)) problems.push(`label without distance: ${l.text}`);
  }
  const tones = new Set(L.filter((l) => l.kind === 'creature').map((l) => l.want));
  console.log('tones', [...tones]);
  // She may kill the weak one meanwhile (guard mode): every colour is covered by tests/unit/spiritEyes.test.ts.
  if (tones.size < 2) problems.push(`want red, yellow and green labels, saw ${[...tones].join(', ')}`);
  const tw = await page.evaluate(() => window.__tree.treeWaypoint.rect);
  const hit = await page.evaluate((r) => [...document.querySelectorAll('#spirit-eyes .se-label')].filter((n) => n.style.display !== 'none').some((n) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(n.style.transform);
    return m && +m[1] > r.x0 && +m[1] < r.x1 && +m[2] > r.y0 && +m[2] < r.y1;
  }), tw);
  if (tw && hit) problems.push('a label sits on the tree waypoint');
  await shot('se3-eyes-on');

  // 4. A tamed one carries its tag.
  await page.evaluate(() => {
    const g = window.__tree;
    const near = g.spiritEyes.scan().find((m) => m.kind === 'creature');
    if (near) g.bonds.befriendNow(near.it);
  });
  await wait(800);
  if (!(await labels()).some((l) => / · tamed · /.test(l.text))) problems.push('no tamed tag');

  // 5. Turned toward the trunk: the marker sits over it (not the edge).
  w = await wp();
  if (!w.shown || w.edge || !/^Tree · 2\d m$/.test(w.text)) problems.push(`waypoint ahead: ${JSON.stringify(w)}`);
  await shot('se4-waypoint-ahead');

  // 6. Kept through a reload; off hides the labels; Return hides the waypoint.
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await summon();
  if (!(await page.evaluate(() => window.__tree.spiritEyes.active))) problems.push('Spirit Eyes off after reload');
  await steerAt(20);
  await wait(1500);
  await page.evaluate(() => window.__tree.possession.cam.resetLook(Math.PI));
  await wait(1500);
  if (!(await labels()).length) problems.push('no labels after reload');
  await tapSel('.ctl-action[data-action="spirit:eyes"]');
  await wait(800);
  if ((await labels()).length) problems.push('labels still shown after off');
  await tapSel('#pos-return');
  await wait(1500);
  if ((await wp()).shown) problems.push('waypoint shown after Return');
  await shot('se5-back');
} catch (e) {
  problems.push(`exception: ${e.message}`);
} finally {
  await browser.close();
  server.close();
}
if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log('spiritEyes e2e OK');
