// Headless check of the Spirit Servant animations + fly mode (npm run build first): idle, float-walk,
// takeoff, flying, Rise, landing, Spirit Bolt / Wisp Ward casts, the possess dive and release.
// Writes tests/e2e/shots/spa*.png; exits 1 on any problem.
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

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const g = window.__tree;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) o.setLevel(1);
    g.beast.grant('spirit_servant');
  });
  let st = await S();
  for (let i = 0; i < 60 && !(st.loaded || st.failed); i++) {
    await wait(1000);
    st = await S();
  }
  if (!st.loaded) problems.push(`model did not load: ${JSON.stringify(st)}`);
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.setMode('guard');
    g.possession.startSpirit();
    // Pictures from her side (3/4 view) to show the poses: the camera orbits, steering does not change.
    const cam = g.possession.cam;
    const pose = cam.followPose.bind(cam);
    cam.followPose = (target, view, outPos, outQuat) => {
      cam.yaw += 70;
      pose(target, view, outPos, outQuat);
      cam.yaw -= 70;
    };
  });
  await wait(2500);
  await shot('spa1-idle');

  // Float-walk.
  await move(true);
  await wait(1200);
  st = await S();
  if (!(st.pose?.walk > 0.5)) problems.push(`no walk pose: ${JSON.stringify(st.pose)}`);
  await shot('spa2-walk');
  await move(false);
  await wait(800);

  // Takeoff → air.
  let r = await act('spirit:fly');
  if (r) problems.push(`fly: ${r}`);
  await wait(150);
  st = await S();
  if (st.flight.phase !== 'takeoff') problems.push(`not taking off: ${JSON.stringify(st.flight)}`);
  await shot('spa3-takeoff');
  await wait(2500);
  st = await S();
  if (st.flight.phase !== 'air') problems.push(`not in the air: ${JSON.stringify(st.flight)}`);
  await shot('spa4-hover');
  await move(true);
  await wait(1500);
  st = await S();
  if (!(st.pose?.fast > 0.5)) problems.push(`no flying lean: ${JSON.stringify(st.pose)}`);
  await shot('spa5-flying');
  await move(false);
  // Look up and fly: she climbs.
  const h0 = st.flight.height;
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = 35));
  await move(true);
  await wait(800);
  await move(false);
  await page.evaluate(() => (window.__tree.possession.cam.targetPitch = 0));
  st = await S();
  if (!(st.flight.height > h0 + 0.5)) problems.push(`look-up climb: ${h0} -> ${JSON.stringify(st.flight)}`);

  // Land.
  await act('spirit:fly');
  for (let i = 0; i < 20 && (await S()).flight.phase !== 'ground'; i++) await wait(400);
  st = await S();
  if (st.flight.phase !== 'ground') problems.push(`did not land: ${JSON.stringify(st.flight)}`);
  await wait(500);

  // A hare 4 m in front of her: Spirit Bolt, Wisp Ward, then possess it.
  await page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    g.placeSpawn('animal_hare', 1, s.x + Math.cos(s.heading) * 4, s.z + Math.sin(s.heading) * 4);
  });
  await wait(300);
  r = await act('spirit:skill:spirit_bolt');
  if (r) problems.push(`bolt: ${r}`);
  await wait(220);
  st = await S();
  if (st.casting !== 'bolt') problems.push(`no bolt pose: ${st.casting}`);
  await shot('spa6-bolt');
  await wait(800);
  r = await act('spirit:skill:wisp_ward');
  if (r) problems.push(`ward: ${r}`);
  await wait(350);
  await shot('spa7-ward');
  await wait(800);
  await page.evaluate(() => {
    const g = window.__tree;
    const s = g.spirit;
    const hare = g.forest.interactables.filter((o) => o.originalId === 'animal_hare' && o.isCreatureForm() && o.isAvailable()).sort((a, b) => {
      const d = (o) => {
        const p = g.forest.props[g.forest.interactables.indexOf(o)].root.position;
        return Math.hypot(p.x - s.x, p.z - s.z);
      };
      return d(a) - d(b);
    })[0];
    const p = g.forest.props[g.forest.interactables.indexOf(hare)].root.position;
    s.x = p.x - 1;
    s.z = p.z;
  });
  await wait(300);
  r = await act('spirit:possess');
  if (r) problems.push(`possess: ${r}`);
  await wait(90);
  st = await S();
  if (st.moment !== 'dive') problems.push(`no dive: ${st.moment}`);
  await shot('spa8-dive');
  for (let i = 0; i < 10 && (await S()).moment; i++) await wait(100);
  if ((await S()).moment) problems.push('dive did not end');
  await wait(1500);
  await act('spirit:release');
  await wait(200);
  st = await S();
  if (st.moment !== 'emerge') problems.push(`no emerge: ${st.moment}`);
  await shot('spa9-emerge');
  await wait(1000);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit animation e2e OK');
