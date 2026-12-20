// The stylised look (coloured shade, top-lit leaves, the tree style): forest views by day and night. Rock
// close-ups: tests/e2e/landmarkShots.mjs (mistveil-crag, glowdeep-cave).
// npm run build first. Writes tests/e2e/shots/look-<TAG>-*.png (TAG env, default now); exits 1 on any problem.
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
let fxSteppedDown = false; // the headless browser is slow: auto quality may drop bloom before holdQuality is set
page.on('console', (m) => {
  if (/\[quality\].*bloom off/.test(m.text())) fxSteppedDown = true;
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`saved ${name}.png`);
};
// Puts her (own body) at (x, z) of the open world and hands control to the player.
const putSpirit = (x, z) => page.evaluate(({ x, z }) => {
  const g = window.__tree;
  const s = g.spirit;
  if (!s.summoned) g.beast.grant('spirit_servant');
  s.x = x;
  s.z = z;
  s.goal = null;
  if (!g.possession.steeringSpirit) g.possession.startSpirit();
  return g.forest.areaAt(x, z);
}, { x, z });

const only = process.argv[2] ? process.argv[2].split(',') : null;
// Holds the camera at [x, z, height above the ground] looking at [x, z, height]; the rigs stop writing it.
const freeView = (at, look) => page.evaluate(({ at, look }) => {
  const g = window.__tree;
  const noop = () => false;
  g.rig.update = noop;
  g.limbs.updateCamera = noop;
  g.possession.updateCamera = noop;
  const h = (x, z) => g.forest.ground(x, z);
  g.camera.position.set(at[0], h(at[0], at[1]) + at[2], at[1]);
  g.camera.lookAt(look[0], h(look[0], look[1]) + look[2], look[1]);
}, { at, look });

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const quality = process.env.QUALITY ?? (process.env.HIGH ? 'high' : null); // QUALITY=low|medium|high, or HIGH=1
  if (quality) {
    await page.evaluate(({ k, q }) => localStorage.setItem(k, JSON.stringify({ quality: q })), { k: 'tree-evolution.save.v1.settings', q: quality });
    await page.reload();
  }
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
  // Step 5: "Bloom & colour grade" is on by default at every quality (unless auto quality already dropped it).
  if (!fxSteppedDown && !(await page.evaluate(() => window.__tree.gfx.bloomOn))) problems.push('bloom & colour grade is off by default');
  await page.evaluate(() => window.__tree.gfx.setPostFx(true)); // shots show the default look
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const times = [['day', 300], ['night', 900]];
  const views = [
    { name: 'trees', at: [40, 60, 4], look: [80, 20, 6] },
    { name: 'canopy', at: [0, 4, 2], look: [0, 40, 6] },
    { name: 'wide', at: [40, 60, 14], look: [-260, -300, 60] },
    { name: 'clearing', at: [16, 16, 9], look: [0, 0, 0] },
    { name: 'top', at: [2, 3, 110], look: [0, 0, 0] },
    { name: 'grass', at: [4, -6, 2.2], look: [12, -16, 0.1] },
    { name: 'glint', at: [40, 40, 1.4], look: [20, 54, 0.4] },
  ];
  for (const [label, sec] of times) {
    await page.evaluate((sec) => {
      const g = window.__tree;
      const cycle = 1200;
      const now = g.dayClock.seconds % cycle;
      g.debugAdvanceDay((sec - now + cycle) % cycle);
    }, sec);
    for (const v of views) {
      if (only && !only.includes(v.name)) continue;
      await putSpirit(v.at[0], v.at[1]);
      await wait(1500);
      await freeView(v.at, v.look);
      await wait(1500);
      await shot(`look-${process.env.TAG ?? 'now'}-${label}-${v.name}`);
    }
  }
  // The Settings switch turns bloom & colour grade off and on live.
  if (!only || only.includes('postfx')) {
    await page.evaluate(() => window.__tree.gfx.setPostFx(false));
    await wait(1500);
    if (await page.evaluate(() => window.__tree.gfx.bloomOn)) problems.push('post FX still on after switching it off');
    await shot(`look-${process.env.TAG ?? 'now'}-night-nofx`);
    await page.evaluate(() => window.__tree.gfx.setPostFx(true));
    await wait(1500);
    if (!(await page.evaluate(() => window.__tree.gfx.bloomOn))) problems.push('post FX did not come back on');
  }
  // Settings "Grass density": the slider shows a %, thins the field live and is saved.
  if (!only || only.includes('grassdensity')) {
    const tag = process.env.TAG ?? 'now';
    await page.evaluate(() => window.__tree.settingsPanel.open(window.__tree.settings));
    await wait(500);
    const shown = await page.locator('#settings-grass + .s-value').textContent();
    if (shown !== '100%') problems.push(`grass density shows ${shown}, expected 100%`);
    await page.locator('#settings-grass').evaluate((e) => {
      e.value = '0.4';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await wait(500);
    await shot(`look-${tag}-settings-grass`);
    const after = await page.evaluate(() => ({
      amount: window.__tree.forest.grass.amount,
      blades: window.__tree.forest.grass.bladesPerPatch,
      saved: JSON.parse(localStorage.getItem('tree-evolution.save.v1.settings') ?? '{}').grassDensity,
      text: document.querySelector('#settings-grass + .s-value')?.textContent,
    }));
    console.log('grass density 40%', JSON.stringify(after));
    if (after.amount !== 0.4 || after.saved !== 0.4 || after.text !== '40%') problems.push(`grass density slider did not apply: ${JSON.stringify(after)}`);
    await page.evaluate(() => window.__tree.settingsPanel.close());
    const v = views.find((x) => x.name === 'grass');
    await putSpirit(v.at[0], v.at[1]);
    await wait(1000);
    await freeView(v.at, v.look);
    await wait(1500);
    await shot(`look-${tag}-grass-40pct`);
  }
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('stylized look shots OK');
