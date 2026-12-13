// Model library check (public/models): loads the built game, then spawns monsters, plants, world models and a
// prop around the tree through window.TEModels, plays clips and a skill, saves screenshots and fails on any console
// error or warning. Also loads every one of the 558 catalog models once to prove each file opens.
// Usage: npm run build && node tests/e2e/models.mjs   (writes tests/e2e/shots/models-*.png)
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
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary' };
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try { const body = await readFile(join(dist, path)); res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;

const problems = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 869, height: 411 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const page = await context.newPage();
page.on('console', (m) => {
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { await page.screenshot({ path: join(out, `models-${name}.png`) }); console.log(`saved models-${name}.png`); };

try {
  await page.goto(url);
  await page.getByText('Tap to start').waitFor({ timeout: 90000 });
  await page.touchscreen.tap(400, 300);
  await wait(2500);

  // 1. Every catalog file opens (no instance kept).
  const all = await page.evaluate(async () => {
    const lib = await window.TEModels.load(), c = lib.getCatalog();
    await lib.preload(c.assets);
    return { counts: c.counts, n: c.assets.length };
  });
  console.log(`catalog: ${JSON.stringify(all.counts)}; all ${all.n} files loaded`);

  // 2. A showcase ring in front of the camera: monsters, plants, world models, a prop.
  const placed = await page.evaluate(async () => {
    const lib = await window.TEModels.load(), g = window.__tree, T = lib.THREE;
    const cam = g.camera.getWorldPosition(new T.Vector3()), dir = g.camera.getWorldDirection(new T.Vector3()).setY(0).normalize();
    const side = new T.Vector3().crossVectors(dir, new T.Vector3(0, 1, 0));
    const tree = g.forest.sapling.group.getWorldPosition(new T.Vector3());
    const at = (fwd, right) => { const p = cam.clone().addScaledVector(dir, fwd).addScaledVector(side, right); p.y = tree.y; return p; };
    const face = Math.atan2(dir.z, -dir.x); // models face +X: turn them toward the camera
    const ids = [
      ['monster/toad__mire_toad', 9, -3], ['monster/wolfBoss__fogfang_alpha', 15, 4], ['monster/moth__glowmoth', 8, 2.2],
      ['monster/hawk__cliff_hawk', 10, 0], ['plant/meadow__sunpetal', 7, -1], ['plant/glowdeep__glowcap_cluster', 7.5, 1],
      ['world/rocks__granite_boulder', 12, -5.5], ['world/magic__spirit_shrine', 16, -2], ['world/trees__giant_sequoia', 22, 7],
    ];
    const made = [];
    for (const [id, f, r] of ids) {
      const a = lib.get(id) ?? lib.find({ set: id.split('/')[0], group: id.split('/')[1].split('__')[0] })[0];
      const inst = await lib.spawn(a.id, { position: at(f, r), rotationY: face });
      made.push(inst.id);
    }
    const dummy = await lib.spawnProp('dummy', { position: at(11, 1.5), scale: 1.2 });
    window.__teShow = { made, dummy };
    return made;
  });
  console.log(`spawned: ${placed.join(', ')}`);
  await wait(1500);
  await shot('1-showcase');

  // 3. Clips and a skill: the toad lashes its tongue at the dummy, the wolf boss roars.
  const skill = await page.evaluate(async () => {
    const lib = await window.TEModels.load();
    const toad = lib.spawned().find((i) => i.id.startsWith('monster/toad__')), wolf = lib.spawned().find((i) => i.id.startsWith('monster/wolfBoss__'));
    wolf.play('roar');
    const events = [];
    const p = toad.playSkill(toad.skills[0], { target: window.__teShow.dummy.obj, onEvent: (e) => events.push(e.type) });
    window.__teSkill = p.then((ok) => ({ ok, events, skill: toad.skills[0], particles: lib.particleCount() }));
    return toad.skills[0];
  });
  await wait(700);
  await shot('2-skill');
  const res = await page.evaluate(() => window.__teSkill);
  console.log(`skill ${skill}: finished ${res.ok}, events ${res.events.join(' ')}`);
  if (!res.ok || !res.events.length) problems.push(`skill did not run: ${JSON.stringify(res)}`);

  // 4. Clean up: everything removed, the game keeps running.
  const left = await page.evaluate(async () => { const lib = await window.TEModels.load(); for (const i of lib.spawned()) i.dispose(); window.__teShow.dummy.dispose(); return lib.spawned().length; });
  if (left) problems.push(`${left} models left after dispose`);
  await wait(800);
  await shot('3-after-cleanup');
} catch (e) {
  problems.push(`test error: ${e.stack ?? e}`);
} finally {
  await browser.close(); server.close();
}
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exit(1); }
console.log('models check passed: no console errors or warnings');
