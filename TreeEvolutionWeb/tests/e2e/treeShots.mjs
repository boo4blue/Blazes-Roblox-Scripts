// Scenery trees up close: forest-floor and mid-distance views of the open-world trees (shapes, variants,
// foliage shading, root flare, leaf cards on High) at midday and in the late-afternoon light, plus a view
// towards the sun (backlit leaves). npm run build first. Writes tests/e2e/shots/tr*.png; exits 1 on console
// errors. HIGH=1 runs on High quality (leaf cards, bloom).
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
  if (process.env.HIGH) {
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ quality: 'high' })), 'tree-evolution.save.v1.settings');
    await page.reload();
  }
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const tag = process.env.HIGH ? 'high' : 'med';
  const times = [['midday', 300], ['afternoon', 520]];
  const views = [
    { name: 'floor', at: [150, 70, 1.6], look: [175, 95, 6] },
    { name: 'edge', at: [90, 40, 8], look: [150, 90, 8] },
    { name: 'canopy', at: [130, 30, 26], look: [170, 80, 10] },
    { name: 'sapling', at: [2.6, 2.2, 1.3], look: [0, 0, 0.8], spirit: [-6, 6] }, // the player's own tree
  ];
  let i = 1;
  for (const [label, sec] of times) {
    await page.evaluate((sec) => {
      const g = window.__tree;
      const cycle = 1200;
      const now = g.dayClock.seconds % cycle;
      g.debugAdvanceDay((sec - now + cycle) % cycle);
    }, sec);
    for (const v of views) {
      if (only && !only.includes(v.name)) continue;
      await putSpirit(...(v.spirit ?? [v.at[0], v.at[1]]));
      await wait(1500);
      await freeView(v.at, v.look);
      await wait(1500);
      await shot(`tr${i++}-${tag}-${label}-${v.name}`);
    }
    // Towards the sun through the trees (backlit leaves).
    const at = [140, 60, 3];
    await putSpirit(at[0], at[1]);
    await wait(1500);
    const d = await page.evaluate(() => {
      const s = window.__tree.atmosphere?.sky?.sunDir?.value;
      return s ? [s.x, s.y, s.z] : null;
    });
    if (!d) throw new Error('no sun direction exposed');
    await freeView(at, [at[0] + d[0] * 60, at[1] + d[2] * 60, 3 + Math.min(d[1], 0.25) * 60]);
    await wait(1500);
    await shot(`tr${i++}-${tag}-${label}-backlit`);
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
console.log('tree shots OK');
