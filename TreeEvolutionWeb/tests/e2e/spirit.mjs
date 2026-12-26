// Headless check of the Spirit Servant (npm run build first): buy her in Tree Status › Skills, her
// model loads, her card (modes, XP split), taking control, possessing a weakened hare, Release.
// Writes tests/e2e/shots/sp*.png; exits 1 on any problem.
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
const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  await page.evaluate(() => {
    const g = window.__tree;
    g.evolution.restore(12);
    // Calm world: wild creatures Lv 1 so none fights her during the run.
    for (const o of g.forest.interactables) {
      if (!o.levelDef() || !o.isCreatureForm()) continue;
      o.setLevel(1);
      o.heal();
    }
    g.statusPanel.open('skills');
  });
  await wait(900);
  // 1. Offered in the Skills tab before any friendly creature; buy it.
  const row = page.locator('[data-power="spirit_servant"]');
  if (!(await row.isVisible())) problems.push('Spirit Servant not offered in the Skills tab');
  await shot('sp1-skills-tab');
  await row.locator('.st-buy').tap();
  await wait(600);
  let st = await S();
  if (!st.summoned) problems.push(`not summoned after buying: ${JSON.stringify(st)}`);
  await page.evaluate(() => window.__tree.statusPanel.close());
  // Her model loads (~11 MB).
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);
  await page.evaluate(() => window.__tree.spirit.setMode('guard')); // stays by the tree for the picture
  await wait(2500);
  await shot('sp2-summoned');

  // 2. Her card: numbers, modes, XP split slider.
  await tapSel('#spirit-open');
  await wait(800);
  const card = await page.locator('#spirit .panel').innerText();
  if (!/Lv \d+ · XP \d+ \/ \d+/.test(card) || !/Spirit 49% · Monster 51%/.test(card)) problems.push(`card: ${card.slice(0, 300)}`);
  await page.evaluate(() => {
    const s = document.getElementById('spirit-share');
    s.value = '70';
    s.dispatchEvent(new Event('input'));
  });
  await wait(400);
  st = await S();
  if (Math.abs(st.share - 0.7) > 1e-6) problems.push(`slider did not set the share: ${st.share}`);
  await shot('sp3-card');

  // 3. Take control: third-person HUD, no Mana; W moves her.
  await tapSel('#spirit-control');
  await wait(1500);
  st = await S();
  if (!st.steering || !st.controlled) problems.push(`control did not start: ${JSON.stringify(st)}`);
  const hud = await page.locator('#pos-status').innerText();
  if (!/no Mana cost/i.test(hud)) problems.push(`status: ${hud}`);
  const x0 = st.x;
  const z0 = st.z;
  await page.keyboard.down('w');
  await wait(1500);
  await page.keyboard.up('w');
  await wait(400);
  st = await S();
  const moved = Math.hypot(st.x - x0, st.z - z0);
  console.log(`spirit moved ${moved.toFixed(2)} m`);
  if (!(moved > 0.5)) problems.push(`spirit did not move: ${moved}`);
  await shot('sp4-control');

  // 4. A weakened hare beside her: Possess it; it counts as friendly; Release.
  const hare = await page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    // Her bolt fires at any foe in range (by design) and would finish the hurt hare: hold it for this step.
    s.ready.set('spirit_bolt', s.api.now() + 600);
    // A hare (her bolts may have taken the clearing's wild ones by now: bring one back first).
    const i = g.forest.interactables.findIndex((it) => it.originalId === 'animal_hare');
    const it = g.forest.interactables[i];
    if (!it.isCreatureForm() || !it.isAvailable()) it.devRefresh(1);
    it.setLevel(s.level + 3);
    it.heal();
    for (let k = 0; k < 50 && it.getHealth() > it.maxHealth() * 0.25; k++) it.applyDamage(it.maxHealth() * 0.05, true);
    const p = g.forest.props[i].root.position;
    p.x = s.x + Math.cos(s.heading) * 1;
    p.z = s.z + Math.sin(s.heading) * 1;
    return i;
  });
  await wait(700);
  // A hurt hare flees faster than a tap lands: pin it beside her until she is in it.
  await page.evaluate((i) => {
    const g = window.__tree;
    const pin = () => {
      if (g.spirit.host >= 0) return clearInterval(window.__pin);
      const x = g.spirit.x + Math.cos(g.spirit.heading);
      const z = g.spirit.z + Math.sin(g.spirit.heading);
      g.forest.props[i].moveHome(x, g.forest.ground(x, z), z);
    };
    pin();
    window.__pin = setInterval(pin, 16);
    setTimeout(() => clearInterval(window.__pin), 4000);
  }, hare);
  await tapSel('#pos-actions [data-action="spirit:possess"]');
  await wait(1500);
  st = await S();
  // Possess takes the nearest body she may take (a Lv 1 glowmoth can be nearer than the hare): check that one.
  const friendly = await page.evaluate((i) => { const g = window.__tree; const b = g.forest.interactables.find((x) => x.index === i); return !!b && g.bonds.isFriendly(b); }, st.host);
  if (st.host < 0 || !friendly) problems.push(`possess failed: ${JSON.stringify(st)} friendly=${friendly} toast=${await toastText()}`);
  await shot('sp5-in-hare');
  await tapSel('#pos-actions [data-action="spirit:release"]');
  await wait(1000);
  st = await S();
  if (st.host >= 0) problems.push('release failed');
  await tapSel('#pos-return');
  await wait(1500);
  st = await S();
  if (st.steering) problems.push('still steering after Return');
  await shot('sp6-back');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('sp-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit e2e OK');
