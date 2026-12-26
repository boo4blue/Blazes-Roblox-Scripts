// Caves (underground system phase 4): two caves with round mouths cut into the terrain, ringed with rocks; photographs
// a mouth from the surface and the inside of a cave (main hall, ramp up to the light). npm run build first. Writes tests/e2e/shots/cave*.png (HIGH=1: *-high); exits 1 on any problem.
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

// Presses an action button in one page tick, so a HUD refresh cannot swap the button under the tap.
const press = (id) =>
  page.evaluate((id) => {
    const b = document.querySelector(`#control .ctl-action[data-action="${id}"]`);
    if (!b || b.style.display === 'none') return false;
    for (const type of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
    return true;
  }, id);



const HIGH = process.env.HIGH === '1';
const tag = HIGH ? '-high' : '';
const freeze = () =>
  page.evaluate(() => {
    const g = window.__tree;
    const noop = () => false;
    g.rig.update = noop;
    g.limbs.updateCamera = noop;
    g.possession.updateCamera = noop;
  });
try {
  if (HIGH) await page.addInitScript(() => localStorage.setItem('tree-evolution.save.v1.settings', JSON.stringify({ quality: 'high' })));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));
  const start = await page.evaluate(() => {
    const t = window.__tree;
    const c = t.limbs.caves;
    return {
      caves: c.caves.map((x) => ({ name: x.name, mouth: x.mouth.toArray().map((v) => +v.toFixed(2)), halls: x.chamber.spec.halls.map((h) => h.map((v) => +v.toFixed(2))), tubes: x.chamber.spec.tubes.map((h) => h.map((v) => +v.toFixed(2))) })),
      nests: t.limbs.nests.nests.length,
      rocks: t.limbs.visuals.caveView.rocks,
      caveMeshes: t.limbs.visuals.dirtView.above.children.length,
    };
  });
  console.log(`start: ${JSON.stringify(start)}`);
  if (start.caves.length !== 2) problems.push(`expected 2 caves, got ${start.caves.length}`);
  if (start.nests !== 3) problems.push(`expected 3 nests, got ${start.nests}`);
  if (start.rocks < 2) problems.push('no rocks round the mouths');
  if (start.caveMeshes === 0) problems.push('no cave dirt meshes drawn above');

  // A mouth from the surface: standing a few metres off, looking down into it.
  await freeze();
  const [c0] = start.caves;
  const ramp = c0.tubes[1];
  const away = Math.atan2(ramp[5] - ramp[2], ramp[3] - ramp[0]) + Math.PI; // stand on the side away from the ramp, look along it
  await page.evaluate(([m, a]) => {
    const g = window.__tree;
    const h = (x, z) => g.forest.ground(x, z);
    const x = m[0] + Math.cos(a) * 3.2;
    const z = m[2] + Math.sin(a) * 3.2;
    g.camera.position.set(x, h(x, z) + 2.4, z);
    g.camera.lookAt(m[0], m[1] - 0.6, m[2]);
  }, [c0.mouth, away]);
  await wait(2000);
  await shot(`cave1-mouth${tag}`);
  // Farther back: the mouth in its surroundings.
  await page.evaluate(([m, a]) => {
    const g = window.__tree;
    const h = (x, z) => g.forest.ground(x, z);
    const x = m[0] + Math.cos(a) * 8;
    const z = m[2] + Math.sin(a) * 8;
    g.camera.position.set(x, h(x, z) + 3.5, z);
    g.camera.lookAt(m[0], m[1], m[2]);
  }, [c0.mouth, away + 0.6]);
  await wait(2000);
  await shot(`cave2-mouth-far${tag}`);

  // Inside: a root grows down the shaft into the cave; the HUD line names the cave.
  const inside = await page.evaluate(([m]) => {
    const t = window.__tree;
    const cave = t.limbs.caves.caves[0];
    const h = cave.chamber.spec.halls[0];
    const p = new t.camera.position.constructor(h[0], h[1], h[2]);
    return { at: t.limbs.caves.caveAt(p)?.name ?? null, line: t.limbs.caves.describe(cave, p), air: t.limbs.dirt.isAir(p) };
  }, [c0.mouth]);
  console.log(`inside: ${JSON.stringify(inside)}`);
  if (inside.at !== c0.name || !inside.air || !/^Cave \d+ · [\d.]+ m under its mouth · mouth [\d.]+ m away$/.test(inside.line)) problems.push(`cave lookup wrong: ${JSON.stringify(inside)}`);
  // The camera in the main hall looking back up the ramp to the mouth.
  await page.evaluate(([hall, entry]) => {
    const g = window.__tree;
    // In the main hall, on the far side from the ramp, a little above its floor.
    const dx = hall[0] - entry[0];
    const dz = hall[2] - entry[2];
    const d = Math.hypot(dx, dz) || 1;
    g.camera.position.set(hall[0] + (dx / d) * 1.2, hall[1] - 0.6, hall[2] + (dz / d) * 1.2);
    g.camera.lookAt(entry[0], entry[1] + 0.6, entry[2]);
  }, [c0.halls[0], c0.tubes[0].slice(3, 6)]);
  await wait(3000);
  const under = await page.evaluate(() => window.__tree.limbs.visuals.atmosphere.blend);
  console.log(`underground blend in the hall: ${under}`);
  await shot(`cave3-inside${tag}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('caveShots OK');
