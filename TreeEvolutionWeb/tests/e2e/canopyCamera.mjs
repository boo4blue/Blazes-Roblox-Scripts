// Headless check of visual queue 13 (npm run build first): the possession behind camera, placed so its spot would
// be inside a broadleaf crown, is pulled in toward the creature and ends outside the crown; without the crown check
// it is inside. Then the spirit is flown up beside a real tree for a screenshot (tests/e2e/shots/cc*.png).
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
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const r = await page.evaluate(() => {
    const g = window.__tree;
    const cam = g.possession.cam;
    const t = g.forest.trees.treesIn(-60, 60, -60, 60).filter((t) => t.kind === 1).sort((a, b) => b.height - a.height)[0];
    if (!t) return { error: 'no broadleaf near the clearing' };
    const C = { x: t.x, y: t.y + t.height * 0.66, z: t.z };
    const rad = t.height * 0.3;
    cam.yaw = 0; cam.pitch = 0; cam.scale = 1;
    const lookH = cam.t.LookHeight;
    const target = g.camera.position.clone().set(C.x + rad + 1.6, C.y - lookH, C.z);
    const pos = g.camera.position.clone();
    const quat = g.camera.quaternion.clone();
    const keep = cam.crowns;
    cam.crowns = null;
    cam.followPose(target, 'behind', pos, quat);
    const off = Math.hypot(pos.x - C.x, pos.y - C.y, pos.z - C.z);
    cam.crowns = keep;
    cam.followPose(target, 'behind', pos, quat);
    const on = Math.hypot(pos.x - C.x, pos.y - C.y, pos.z - C.z);
    return { height: t.height, rad, off, on, tree: [t.x, t.z] };
  });
  console.log(JSON.stringify(r));
  if (r.error) problems.push(r.error);
  else {
    if (!(r.off < r.rad)) problems.push(`without the check the camera should be inside the crown: ${JSON.stringify(r)}`);
    if (!(r.on >= r.rad)) problems.push(`with the check the camera is still inside the crown: ${JSON.stringify(r)}`);
  }
  if (!r.error) {
    // Fly the spirit up to crown height beside the tree, facing it, for a look.
    await page.evaluate(({ x, z, h }) => {
      const g = window.__tree;
      const s = g.spirit;
      if (!s.summoned) g.beast.grant('spirit_servant');
      s.x = x + h * 0.3 + 1.6;
      s.z = z;
      s.goal = null;
      if (!g.possession.steeringSpirit) g.possession.startSpirit();
    }, { x: r.tree[0], z: r.tree[1], h: r.height });
    await wait(4000);
    await shot('cc-near-tree');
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
console.log('canopy camera e2e OK');
