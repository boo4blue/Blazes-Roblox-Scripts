// Headless check of Phase D step 1 (npm run build first): from the world map, New Hope City's gate takes the
// human into the city (its own scene, faster walking), buildings push them out, the city follows the game's
// day / night clock (screenshots by day and by night), each main building's door loads its room (and its exit
// leads back out), and the city gate takes them back to the map.
// Writes tests/e2e/shots/city*.png; exits 1 on any problem.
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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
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
const P = () => page.evaluate(() => window.__tree.debugPlayer());
const D = () => page.evaluate(() => window.__tree.debugScene());
const toastText = () => page.evaluate(() => document.getElementById('toast')?.textContent ?? '');
const until = async (f, ms = 20000) => {
  for (let t = 0; t < ms; t += 250) {
    const v = await f();
    if (v) return v;
    await wait(250);
  }
  return null;
};
const put = (x, z) => page.evaluate(([x, z]) => { const p = window.__tree.player; p.x = x; p.z = z; }, [x, z]);
// Puts the human `back` m from (x, z) at angle `a`, looking at the spot.
const standBefore = (x, z, back, a) =>
  page.evaluate(
    ([x, z, back, a]) => {
      const p = window.__tree.player;
      p.x = x + Math.cos(a) * back;
      p.z = z + Math.sin(a) * back;
      p.heading = a + Math.PI;
      window.__tree.possession.cam.resetLook(a + Math.PI);
    },
    [x, z, back, a],
  );
const look = (heading) => page.evaluate((h) => { const g = window.__tree; g.player.heading = h; g.possession.cam.resetLook(h); }, heading);
const setTime = (sec) =>
  page.evaluate((sec) => {
    const g = window.__tree;
    const cycle = 1200;
    g.debugAdvanceDay((sec - (g.dayClock.seconds % cycle) + cycle) % cycle);
  }, sec);

try {
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await tapSel('#main-menu [data-choice="female"]');
  await wait(1500);
  let p = await until(async () => { const v = await P(); return v.loaded ? v : null; }, 60000);
  if (!p?.steering) problems.push(`not playing as a woman: ${JSON.stringify(p)}`);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const c of g.forest.interactables) if (c.isCreatureForm() && c.isAvailable()) g.debugStun(c, 900);
  });
  await setTime(300); // midday

  // 1. Forest gate -> map, then to New Hope City's gate on the map (from 9 m, so the gate re-arms first).
  let d = await D();
  await put(d.forestGate.x, d.forestGate.z);
  d = await until(async () => { const v = await D(); return v.scene === 'map' ? v : null; });
  if (!d) throw new Error('forest gate did not go to the map');
  const cg = d.gates.new_hope;
  await standBefore(cg.x, cg.z, 9, Math.atan2(0 - cg.z, 6000 - cg.x));
  await wait(1200);
  await put(cg.x, cg.z);
  d = await until(async () => { const v = await D(); return v.scene === 'city' ? v : null; });
  if (!d) throw new Error(`New Hope gate did not go into the city: ${JSON.stringify(await D())}`);
  const t = await toastText();
  if (!/New Hope City · ×1\.6 speed/.test(t)) problems.push(`city banner: "${t}"`);
  if (!d.viewingCity) problems.push('not viewing the city');
  if (!(d.city.buildings > 100)) problems.push(`too few buildings: ${d.city.buildings}`);
  const gate = d.city.gate;
  if (Math.hypot(d.x - gate.x, d.z - gate.z) > 6.5) problems.push(`did not arrive by the city gate: ${JSON.stringify(d)}`);
  console.log(`city: ${d.city.buildings} buildings, ${d.city.signs} signs`);
  const dayCrowd = (await until(async () => { const v = await D(); return v.city.crowd > 0 ? v : null; }, 5000))?.city.crowd ?? 0;
  console.log(`crowd by day: ${dayCrowd}`);
  if (!(dayCrowd > 100)) problems.push(`too few pedestrians by day: ${dayCrowd}`);
  await look(Math.PI / 2); // up the central avenue (+z)
  await wait(2500);
  await shot('city1-arrival-day');

  // 2. Walk up the avenue (faster than in the forest), then stand in the centre.
  const a = await D();
  await page.keyboard.down('w');
  await wait(2000);
  await page.keyboard.up('w');
  const b = await D();
  const walked = Math.hypot(b.x - a.x, b.z - a.z);
  console.log(`city walk 2 s: ${walked.toFixed(1)} m`);
  if (!(walked > 2)) problems.push(`did not walk in the city: ${walked.toFixed(2)} m`);
  const o = d.city.origin;
  await put(o.x, o.z - 14);
  await look(Math.PI / 2);
  await wait(2000);
  await shot('city2-centre-day');

  // 3. A building pushes the human out: put her in the middle of the Hunter Association.
  const hunter = d.city.doors.find((q) => q.id === 'hunter');
  await standBefore(hunter.x, hunter.z, 14, Math.atan2(hunter.z - o.z, hunter.x - o.x) + Math.PI);
  await wait(2000);
  await shot('city3-hunter-day');
  const lot = await page.evaluate(() => {
    const g = window.__tree;
    const L = g.cityScene.layout;
    const b = L.buildings.find((q) => q.main === 'hunter');
    return { x: 9000 + (b.x0 + b.x1) / 2, z: 0 + (b.z0 + b.z1) / 2, b };
  });
  await put(lot.x, lot.z);
  await wait(800);
  const pushed = await D();
  const lx = pushed.x - 9000;
  const lz = pushed.z;
  if (lx > lot.b.x0 && lx < lot.b.x1 && lz > lot.b.z0 && lz < lot.b.z1) problems.push(`not pushed out of the Hunter Association: ${lx}, ${lz}`);

  // 3b. Phase D step 2: each main building's glowing door loads its room; its exit leads back to the street.
  for (const id of ['konbini', 'ramen', 'hunter']) {
    const door = d.city.doors.find((q) => q.id === id);
    await page.evaluate(() => { const p = window.__tree.player; p.x = 9000; p.z = 0; }); // the centre: re-arm
    await wait(600);
    await put(door.x, door.z);
    const inRoom = await until(async () => { const v = await D(); return v.scene === 'room' && v.city.room === id ? v : null; }, 8000);
    if (!inRoom) { problems.push(`${id}: door did not load the room: ${JSON.stringify(await D())}`); continue; }
    if (!inRoom.viewingRoom) problems.push(`${id}: not viewing the room`);
    await look(Math.PI / 2); // into the room
    await wait(2000);
    await shot(`city-room-${id}`);
    // Walk into the furniture: pushed out, still inside the walls.
    const ex = inRoom.city.roomExit;
    await page.keyboard.down('w');
    await wait(2500);
    await page.keyboard.up('w');
    const walked = await D();
    if (walked.scene !== 'room') problems.push(`${id}: walking inside left the room`);
    // Back out through the exit door.
    await put(ex.x, ex.z + 4);
    await wait(600);
    await put(ex.x, ex.z);
    const back = await until(async () => { const v = await D(); return v.scene === 'city' ? v : null; }, 8000);
    if (!back) problems.push(`${id}: exit did not go back to the city`);
    else if (Math.hypot(back.x - door.x, back.z - door.z) > 3) problems.push(`${id}: not back by its door: ${JSON.stringify(back)}`);
  }

  // 4. Night: the same views with lit windows and neon.
  await setTime(900);
  await put(o.x, o.z - 14);
  await look(Math.PI / 2);
  await wait(2500);
  const n = await D();
  if (!(n.city.night > 0.9)) problems.push(`city is not night at 900 s: ${n.city.night}`);
  console.log(`crowd at night: ${n.city.crowd}`);
  if (!(n.city.crowd > 0 && n.city.crowd < dayCrowd)) problems.push(`night crowd should be smaller: ${n.city.crowd} vs ${dayCrowd}`);
  await shot('city4-centre-night');
  await standBefore(hunter.x, hunter.z, 14, Math.atan2(hunter.z - o.z, hunter.x - o.x) + Math.PI);
  await wait(2000);
  await shot('city5-hunter-night');
  const konbini = n.city.doors.find((q) => q.id === 'konbini');
  await standBefore(konbini.x, konbini.z, 10, Math.atan2(konbini.z - o.z, konbini.x - o.x) + Math.PI);
  await wait(2000);
  await shot('city6-konbini-night');

  // 5. Back out through the city gate to the map.
  await standBefore(gate.x, gate.z, 8, Math.PI / 2);
  await wait(1000);
  await shot('city7-gate-night');
  await put(gate.x, gate.z);
  d = await until(async () => { const v = await D(); return v.scene === 'map' ? v : null; }, 8000);
  if (!d) problems.push(`city gate did not go back to the map: ${JSON.stringify(await D())}`);
  else {
    if (Math.hypot(d.x - cg.x, d.z - cg.z) > 6.5) problems.push(`not back by the New Hope gate: ${JSON.stringify(d)}`);
    await wait(1200);
    await shot('city8-back-on-map');
  }
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('city-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('city e2e OK');
