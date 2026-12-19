// Landmark close-ups for the map phases: puts her near each landmark, then holds the camera still at a
// chosen spot (camera rigs paused) looking at it. npm run build first. Writes tests/e2e/shots/lm*.png;
// exits 1 on console errors. Arg: view names (comma list).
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
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const views = await page.evaluate(() => {
    const f = window.__tree.forest;
    const area = (id) => f.areas.find((a) => a.t.Id === id);
    const [jx, jz] = f.mire.jawAt;
    const mi = area('mire');
    const crag = f.mistveil.cragAt[0];
    const mist = f.mistveil.mistAt[0];
    const seam = f.glowdeep.seamAt[0];
    const th = f.monkeyCrown.throneAt;
    const tf = f.monkeyCrown.throneFacing;
    const ct = f.monkeyCrown.treeAt[0];
    const hc = area('hawkcliffs');
    const ne = f.hawkCliffs.nestAt[0];
    const nl = Math.hypot(ne[0] - hc.cx, ne[2] - hc.cz) || 1;
    const nd = [(ne[0] - hc.cx) / nl, (ne[2] - hc.cz) / nl]; // outward from the mesa's centre
    const pale = f.silkhollow.treeAt[0]; // shrouded (the shrouded trees come first)
    const arch = f.elderGrove.archAt[0];
    const shroom = f.elderGrove.clusterAt[0];
    const ring = f.elderGrove.ringAt;
    const wall = f.clearing.wallAt[0];
    const garden = f.clearing.gardenAt[0];
    // The river: a view across it a little way down from the cave, and one back up at the cave mouth.
    const path = f.glowdeep.river.path;
    const cv = path[0];
    const rv = path[Math.min(path.length - 1, 40)];
    const nx = path[Math.min(path.length - 1, 43)];
    const len = Math.hypot(nx[0] - rv[0], nx[2] - rv[2]) || 1;
    const dir = [(nx[0] - rv[0]) / len, (nx[2] - rv[2]) / len];
    const side = [-dir[1], dir[0]];
    // Side-on to the jaw: its length runs along (cos Yaw, sin Yaw).
    const yaw = (window.__tree.forest.mire.group.children[0].rotation.y * -1);
    const sx = -Math.sin(yaw);
    const sz = Math.cos(yaw);
    return [
      { name: 'mire-jaw', at: [jx + sx * 30, jz + sz * 30, 5], look: [jx, jz, 5] },
      { name: 'mire-lake', at: [mi.cx - 70, mi.cz + 50, 10], look: [mi.cx, mi.cz, 0] },
      { name: 'mistveil-crag', at: [crag[0] + 35, crag[1] + 28, 30], look: [crag[0], crag[1], 8] },
      { name: 'mistveil-mist', at: [mist[0] + 80, mist[1] + 60, 30], look: [mist[0], mist[1], 0] },
      { name: 'glowdeep-seam', at: [seam[0] - 13, seam[1] - 10, 9], look: [seam[0], seam[1], 2] },
      { name: 'glowdeep-river', at: [rv[0] - side[0] * 9 - dir[0] * 6, rv[2] - side[1] * 9 - dir[1] * 6, 6], look: [rv[0] + dir[0] * 10, rv[2] + dir[1] * 10, 0] },
      { name: 'glowdeep-cave', at: [cv[0] + dir[0] * 34, cv[2] + dir[1] * 34, 9], look: [cv[0], cv[2], 3] },
      { name: 'monkeycrown-throne', at: [th[0] + tf[0] * 26 + tf[1] * 8, th[1] + tf[1] * 26 - tf[0] * 8, 8], look: [th[0], th[1], 4] },
      { name: 'monkeycrown-trees', at: [ct[0] + (th[0] - ct[0]) * 0.55, ct[1] + (th[1] - ct[1]) * 0.55, 4], look: [ct[0], ct[1], ct[2] * 0.4] },
      { name: 'monkeycrown-peak', at: [th[0] + tf[0] * 200, th[1] + tf[1] * 200, 40], look: [th[0], th[1], 0] },
      { name: 'hawkcliffs-nest', at: [ne[0] - nd[0] * 14 + nd[1] * 5, ne[2] - nd[1] * 14 - nd[0] * 5, 5], look: [ne[0], ne[2], 1] }, // on the top, behind the nest, looking out over the rim
      { name: 'silkhollow-shroud', at: [pale[0] + 3, pale[1] + 20, 5], look: [pale[0], pale[1], pale[2] * 0.6] },
      { name: 'eldergrove-arch', at: [arch[0] - Math.sin(arch[2]) * 16, arch[1] + Math.cos(arch[2]) * 16, 3], look: [arch[0], arch[1], 3] }, // side-on to the span
      { name: 'eldergrove-mushrooms', at: [shroom[0] + 5, shroom[1] + 4, 2], look: [shroom[0], shroom[1], 0.3] },
      { name: 'eldergrove-stones', at: [ring[0] + 24, ring[1] + 18, 6], look: [ring[0], ring[1], 2] },
      { name: 'clearing-walls', at: [wall[0] * 0.45, wall[1] * 0.45, 6], look: [wall[0], wall[1], 8] },
      { name: 'clearing-garden', at: [garden[0] * 0.85 + 4, garden[1] * 0.85, 3], look: [garden[0], garden[1], 0] },
      { name: 'hawkcliffs-cliffs', at: [hc.cx + (hc.cx - 0) * 0.55, hc.cz + (hc.cz - 0) * 0.0 - 160, 30], look: [hc.cx, hc.cz, 0] },
    ];
  });
  let i = 1;
  for (const v of views) {
    if (only && !only.includes(v.name)) continue;
    await putSpirit(v.at[0], v.at[1]);
    await wait(2500);
    await freeView(v.at, v.look);
    await wait(3000);
    await shot(`lm${i++}-${v.name}`);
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
console.log('landmark shots OK');
