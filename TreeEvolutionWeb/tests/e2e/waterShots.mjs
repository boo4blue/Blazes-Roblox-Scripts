// Screenshots of the better water (visual upgrade 7): the Mire lake's shore (foam along the real shoreline, ripples,
// sky reflection), the lake from further back, the Glowdeep stream (banks foaming, ripples running downstream), a
// clearing pond (foam round its rim), and the lake at dusk. npm run build first. Writes tests/e2e/shots/ws*.png;
// exits 1 on any console error, a missing water mesh, or water attributes not set.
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
  const info = await page.evaluate(() => {
    const g = window.__tree;
    const f = g.forest;
    const water = f.root.getObjectByName('open-water');
    const lakeMesh = water?.getObjectByName('lake');
    const streamMesh = water?.getObjectByName('stream');
    const lake = f.water.lake;
    // A shore point: walk out from the lake's lowest ground until the ground rises above the water.
    let shore = null;
    for (let a = 0; a < 8 && !shore; a++) {
      const ang = (a / 8) * Math.PI * 2;
      for (let d = 2; d < lake.radius; d += 1) {
        const x = lake.floor.x + Math.cos(ang) * d;
        const z = lake.floor.z + Math.sin(ang) * d;
        if (f.ground(x, z) > lake.level) {
          shore = { x, z, ux: Math.cos(ang), uz: Math.sin(ang) };
          break;
        }
      }
    }
    const pts = f.water.stream?.points ?? [];
    const mid = pts[Math.floor(pts.length / 2)];
    const nxt = pts[Math.min(pts.length - 1, Math.floor(pts.length / 2) + 2)];
    const pond = f.props.find((p, i) => f.interactables[i].id.startsWith('water_'));
    const edgeOf = (m) => m?.geometry.getAttribute('waterEdge')?.count ?? 0;
    let pondEdge = 0;
    pond?.root.traverse((o) => { if (o.isMesh && o.geometry.getAttribute('waterDisc')) pondEdge++; });
    return {
      lake: { x: lake.floor.x, z: lake.floor.z, level: lake.level, cx: lake.x, cz: lake.z },
      shore,
      mid, nxt,
      pond: pond ? { x: pond.root.position.x, z: pond.root.position.z } : null,
      counts: { lake: edgeOf(lakeMesh), stream: edgeOf(streamMesh), streamFlow: streamMesh?.geometry.getAttribute('waterFlow')?.count ?? 0, pondEdge },
    };
  });
  console.log(JSON.stringify(info));
  if (!info.counts.lake) problems.push('lake mesh has no waterEdge');
  if (!info.counts.stream || !info.counts.streamFlow) problems.push('stream mesh lacks waterEdge / waterFlow');
  if (!info.pond) problems.push('no clearing pond prop');
  else if (!info.counts.pondEdge) problems.push('pond mesh has no waterDisc');
  if (!info.shore) problems.push('no lake shore found');

  const views = [];
  if (info.shore) {
    const s = info.shore;
    views.push({ name: 'lake-shore', at: [s.x + s.ux * 7, s.z + s.uz * 7, 3.5], look: [s.x - s.ux * 10, s.z - s.uz * 10, -1.5] });
    views.push({ name: 'lake-low', at: [s.x + s.ux * 2, s.z + s.uz * 2, 1.2], look: [s.x - s.ux * 30 + s.uz * 8, s.z - s.uz * 30 - s.ux * 8, -0.5] });
  }
  views.push({ name: 'lake-wide', at: [info.lake.cx - 70, info.lake.cz + 50, 10], look: [info.lake.cx, info.lake.cz, 0] });
  if (info.mid && info.nxt) {
    const dx = info.nxt[0] - info.mid[0];
    const dz = info.nxt[2] - info.mid[2];
    const l = Math.hypot(dx, dz) || 1;
    const d = [dx / l, dz / l];
    const side = [-d[1], d[0]];
    views.push({ name: 'stream', at: [info.mid[0] + side[0] * 6 - d[0] * 5, info.mid[2] + side[1] * 6 - d[1] * 5, 3], look: [info.mid[0] + d[0] * 6, info.mid[2] + d[1] * 6, 0] });
  }
  if (info.pond) views.push({ name: 'pond', at: [info.pond.x + 5, info.pond.z + 4, 3], look: [info.pond.x, info.pond.z, 0] });

  let i = 1;
  for (const v of views) {
    await putSpirit(v.at[0], v.at[1]);
    await wait(1500);
    await freeView(v.at, v.look);
    await wait(1200);
    await shot(`ws${i++}-${v.name}`);
  }
  // Dusk: the lake reflects the evening sky.
  await page.evaluate(() => {
    const g = window.__tree;
    const cycle = 1200;
    g.debugAdvanceDay((592 - (g.dayClock.seconds % cycle) + cycle) % cycle);
  });
  const v = views[0];
  await putSpirit(v.at[0], v.at[1]);
  await wait(1500);
  await freeView(v.at, v.look);
  await wait(1200);
  await shot(`ws${i++}-dusk-${v.name}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('water shots OK');
