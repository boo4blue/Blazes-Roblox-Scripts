// Quick headless check of the card-action and moment effects: Analyze, Protect (and the leaves around a
// protected creature), level-up, befriend, skill points, revive (light pillar) and brew (npm run build
// first). Writes tests/e2e/shots/n*.png; exits 1 on any problem.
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
const C = () => page.evaluate(() => ({ particles: window.__tree.particles.count, pillars: window.__tree.pillars.count }));
const toast = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');

async function start() {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; window.__tree.fxTimeScale = 0.3; }); // keep quality; slow effects for photos
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
}


// Puts a hare `ahead` metres in front of the camera at `lv`, full health; returns its index.
const placeHare = (ahead, lv, skip = 0) => page.evaluate(({ ahead, lv, skip }) => {
  const g = window.__tree;
  const cam = g.camera;
  const d = new cam.position.constructor();
  cam.getWorldDirection(d);
  const len = Math.hypot(d.x, d.z);
  const x = cam.position.x + (d.x / len) * ahead;
  const z = cam.position.z + (d.z / len) * ahead;
  const i = g.forest.interactables.map((it, k) => (it.id === 'animal_hare' && it.isAvailable() ? k : -1)).filter((k) => k >= 0)[skip];
  const it = g.forest.interactables[i];
  it.setLevel(lv);
  it.heal();
  g.forest.props[i].root.position.set(x, g.forest.ground(x, z), z);
  return i;
}, { ahead, lv, skip });

try {
  await start();
  await page.evaluate(() => window.__tree.resources.restore({ Mana: 125, NatureEnergy: 125, Water: 125 }));
  const hare = await placeHare(7, 3);
  await page.evaluate((i) => window.__tree.interaction.select(window.__tree.forest.interactables[i]), hare);
  await wait(1500); // camera frames it

  // 1. Analyze (real card action): a scan ring and rising motes.
  let before = (await C()).particles;
  await page.evaluate(() => window.__tree.interaction.execute('analyze'));
  await wait(250);
  const an = await C();
  const anToast = await toast();
  console.log(`analyze: ${JSON.stringify(an)} "${anToast}"`);
  if (!/Analyzed/.test(anToast) || !(an.particles > before + 10)) problems.push(`analyze fx: ${before} -> ${an.particles}, "${anToast}"`);
  await shot('n1-analyze');

  // 2. Protect (real card action): a leaf burst and glow, then leaves keep circling it.
  await wait(1500);
  await page.evaluate(() => window.__tree.interaction.execute('protect'));
  await wait(200);
  const prToast = await toast();
  if (!/shelters/.test(prToast)) problems.push(`protect: "${prToast}"`);
  await shot('n2-protect');
  await wait(2500);
  const sh = await C();
  if (!(sh.particles > 3)) problems.push(`shield leaves: ${sh.particles}`);
  await shot('n2b-shielded');
  await page.evaluate(() => window.__tree.interaction.deselect());
  await wait(1200);

  // 3. Level-up (a real level change): stars, a rising column, a ring and "Lv 4".
  await page.evaluate((i) => { const it = window.__tree.forest.interactables[i]; it.setLevel(it.getLevel() + 1); }, hare);
  await page.waitForFunction(() => [...document.querySelectorAll('#hud *')].some((e) => e.textContent === 'Lv 4' && e.children.length === 0), null, { timeout: 3000 }).catch(() => problems.push('no "Lv 4" word'));
  await wait(300);
  await shot('n3-level-up');

  // 4. Befriend (the app's befriend handler): hearts.
  await wait(1500);
  before = (await C()).particles;
  await page.evaluate((i) => window.__tree['onBefriended'](window.__tree.forest.interactables[i]), hare);
  await wait(400);
  const bf = await C();
  if (!(bf.particles > before)) problems.push(`befriend fx: ${before} -> ${bf.particles}`);
  await shot('n4-befriend');

  // 5. Skill points spent (the skill menu's hook): a sparkle on the creature.
  await wait(1500);
  before = (await C()).particles;
  await page.evaluate((i) => window.__tree.skillMenu['h'].spent(window.__tree.forest.interactables[i]), hare);
  await wait(150);
  const sp = await C();
  if (!(sp.particles > before)) problems.push(`skill spend fx: ${before} -> ${sp.particles}`);
  await shot('n5-skill-spend');

  // 6. Revive (real): a friend killed by a creature leaves a body; Revive brings it back in a column of light.
  await wait(1500);
  const rv = await page.evaluate((i) => {
    const g = window.__tree;
    const it = g.forest.interactables[i];
    g.bonds.restore({ [i]: { trust: 3, friendly: true } });
    it.applyDamage(999, true);
    g.essence.add(5);
    g.interaction.select(it);
    g['reviveSelected']();
    return { form: it.isCreatureForm(), pillars: g.pillars.count, toast: document.getElementById('toast')?.textContent ?? '' };
  }, hare);
  console.log(`revive: ${JSON.stringify(rv)}`);
  if (!rv.form || rv.pillars !== 1 || !/lives again/.test(rv.toast)) problems.push(`revive: ${JSON.stringify(rv)}`);
  await wait(1700); // at 0.3× the pillar is fully grown here
  await shot('n6-revive');
  await page.waitForFunction(() => window.__tree.pillars.count === 0, null, { timeout: 15000 }).catch(() => problems.push('pillar never faded'));
  await page.evaluate(() => window.__tree.interaction.deselect());
  await wait(1000);

  // 7. Brew (the essence card's Brew handler, real cost): a swirl around the crown.
  const br = await page.evaluate(() => {
    const g = window.__tree;
    g.resources.restore({ Mana: 125, NatureEnergy: 125, Water: 125 });
    const before = g.particles.count;
    g.essencePanel['h'].brew();
    return { before, after: g.particles.count, toast: document.getElementById('toast')?.textContent ?? '' };
  });
  console.log(`brew: ${JSON.stringify(br)}`);
  if (!(br.after > br.before + 10)) problems.push(`brew fx: ${JSON.stringify(br)}`);
  await wait(500);
  await shot('n7-brew');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('n-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('moments e2e OK');
