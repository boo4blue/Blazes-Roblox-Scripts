// Quick headless check of the open world (npm run build first): the clearing view, wide views of the
// land from above and on the ground (aerial camera, loop paused), and a possessed hare walking out of
// the clearing. Writes tests/e2e/shots/w*.png and wa*.png (the named areas); exits 1 on any problem.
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

async function start() {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; });
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
}

// Renders one frame from an aerial camera at `from` looking at `to` (game loop paused), with the
// terrain, trees and decor gathered for that spot and the area fog as seen from there. Returns counts.
const aerial = (from, to, fogFar = 0) => page.evaluate(({ from, to, fogFar }) => {
  const g = window.__tree;
  g.__fogFar ??= g.scene.fog.far;
  g.__fogNear ??= g.scene.fog.near;
  g.lighting.apply(g.dayClock.daylight()); // fresh fog / sky colours (the area fog changes them)
  g.scene.fog.near = g.__fogNear;
  g.scene.fog.far = fogFar || g.__fogFar;
  g.forest.terrain.setView(fogFar || g.__fogFar);
  g.gfx.renderer.setAnimationLoop(null);
  const cam = g.camera.clone();
  cam.far = 2500;
  const y = (p) => (p[1] === null ? g.forest.ground(p[0], p[2]) + p[3] : p[1]);
  cam.position.set(from[0], y(from), from[2]);
  cam.lookAt(to[0], y(to), to[2]);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  g.forest.terrain.update(cam.position.x, cam.position.z, Infinity);
  g.forest.trees.update(cam.position.x, cam.position.z, true);
  g.forest.decor.update(cam.position.x, cam.position.z, true);
  if (!fogFar) g.areaFog.apply(cam, 0);
  const info = g.gfx.renderer.info;
  info.autoReset = false;
  info.reset();
  g.gfx.render(g.scene, cam);
  const r = { calls: info.render.calls, triangles: info.render.triangles };
  info.autoReset = true;
  return { ...g.forest.terrain.counts, trees: g.forest.trees.count, decor: g.forest.decor.counts, area: g.forest.areaAt(cam.position.x, cam.position.z), fog: +g.areaFog.factor.toFixed(2), ...r };
}, { from, to, fogFar });

await start();
const info0 = await page.evaluate(() => ({ ...window.__tree.forest.terrain.counts, trees: window.__tree.forest.trees.count }));
console.log('clearing view', JSON.stringify(info0));
if (!(info0.tiles > 0 && info0.trees > 0)) problems.push(`nothing built: ${JSON.stringify(info0)}`);
await shot('w1-clearing');

// What the open world adds to the clearing view: the same frame without its terrain and trees.
const base = await page.evaluate(() => {
  const g = window.__tree;
  const info = g.gfx.renderer.info;
  const run = (on) => {
    g.forest.terrain.group.visible = on;
    g.forest.trees.group.visible = on;
    info.autoReset = false;
    info.reset();
    g.gfx.render(g.scene, g.camera);
    info.autoReset = true;
    return { calls: info.render.calls, triangles: info.render.triangles };
  };
  const off = run(false);
  const on = run(true);
  return { off, on };
});
console.log('clearing view cost without / with the open world', JSON.stringify(base));
const eye = await page.evaluate(() => [window.__tree.camera.position.toArray(), window.__tree.camera.getWorldDirection(new window.__tree.camera.position.constructor()).toArray()]);
const views = [
  ['w1b-clearing-cost', eye[0], [eye[0][0] + eye[1][0] * 10, eye[0][1] + eye[1][1] * 10, eye[0][2] + eye[1][2] * 10]],
  ['w2-overview', [0, 650, 900], [0, 0, -150], 4000],
  ['w3-hollow', [0, 70, 230], [0, 0, 0]],
  ['w4-greenwood', [260, null, 40, 2.5], [400, null, 60, 6]],
  ['w5-border', [0, null, 800, 20], [0, null, 980, 110]],
  ['w6-from-walls', [150, null, 0, 6], [0, null, 0, 2]],
  ['wa0-areas-overview', [0, 1000, 1150], [0, 0, -50], 4000],
  ['wa1-mistveil-from-greenwood', [0, null, -300, 25], [0, null, -620, 60]],
  ['wa2-mistveil-heart', [0, null, -640, 3], [70, null, -690, 3]],
  ['wa3-mire', [240, null, -240, 14], [390, null, -390, 2]],
  ['wa4-glowdeep-mouth', [237, null, 20, 4], [267, null, 22, 6]],
  ['wa4b-glowdeep-from-above', [215, null, 75, 45], [275, null, 20, 4]],
  ['wa5-monkey-crown-hawk-cliffs', [60, null, 330, 30], [40, null, 660, 90]],
  ['wa6-silkhollow', [-415, null, -170, 8], [-470, null, 40, -12]],
  ['wa6b-silkhollow-webs', [-470, 75, -230], [-470, 15, -40]],
  ['wa7-elder-grove', [-300, null, 320, 6], [-430, null, 460, 22]],
];
const expectArea = { 'wa2-mistveil-heart': 'mistveil', 'wa3-mire': null, 'wa7-elder-grove': null };
for (const [name, from, to, fogFar] of views) {
  const info = await aerial(from, to, fogFar);
  console.log(name, JSON.stringify(info));
  if (name in expectArea && info.area !== expectArea[name]) problems.push(`${name}: camera area ${info.area}, expected ${expectArea[name]}`);
  if (name === 'wa2-mistveil-heart' && !(info.fog < 0.5)) problems.push(`no thick mist in the heart of Mistveil (fog end x${info.fog})`);
  if (name === 'wa3-mire' && !(info.decor.Reeds > 0)) problems.push('no reeds by the mire');
  if (name === 'wa4-glowdeep-mouth' && !(info.decor.Crystals > 0)) problems.push('no crystals in Glowdeep');
  if (name === 'wa7-elder-grove' && !(info.decor.Giants > 0)) problems.push('no giant trees in the Elder Grove');
  await wait(200);
  await shot(name);
}

// Step C water: the Mire lake and the Glowdeep stream, seen from above their shores.
const wat = await page.evaluate(() => {
  const w = window.__tree.forest.water;
  const st = w.stream.points;
  return { lake: w.lake && { x: w.lake.floor.x, z: w.lake.floor.z, level: w.lake.level }, s0: st[0], sm: st[Math.floor(st.length / 2)], sn: st.length, len: w.stream.length };
});
console.log('water', JSON.stringify(wat));
if (!wat.lake) problems.push('no lake');
if (!(wat.sn > 10 && wat.len > 60)) problems.push(`stream too short: ${JSON.stringify(wat)}`);
for (const [name, from, to] of [
  ['wc1-mire-lake', [wat.lake.x - 70, wat.lake.level + 28, wat.lake.z + 70], [wat.lake.x, wat.lake.level, wat.lake.z]],
  ['wc2-glowdeep-stream', [wat.sm[0] + 25, wat.sm[1] + 30, wat.sm[2] + 25], [wat.s0[0], wat.s0[1], wat.s0[2]]],
]) {
  await aerial(from, to);
  await wait(200);
  await shot(name);
}

// A possessed hare walks out of the clearing (it used to stop at its edge), then on through the
// Greenwood. The game loop runs again for this part.
await page.evaluate(() => {
  const g = window.__tree;
  g.scene.fog.far = g.__fogFar;
  g.forest.terrain.setView(g.__fogFar);
  g.lastFrame = performance.now();
  g.gfx.renderer.setAnimationLoop((now) => g.frame(now));
});
const pet = await page.evaluate(() => {
  const g = window.__tree;
  const i = g.forest.interactables.findIndex((it) => it.id === 'animal_hare' && it.isAvailable());
  const it = g.forest.interactables[i];
  g.bonds.restore({ [it.index]: { trust: 3, friendly: true } });
  g.beast.noteFriendly();
  g.beast.grant('possession');
  g.resources.restore({ Mana: g.resources.capacity('Mana') });
  for (const o of g.forest.interactables) if (o !== it && o.levelDef() && o.isCreatureForm()) o.setLevel(1);
  g.interaction.select(it);
  return i;
});
if (pet < 0) throw new Error('no hare');
await wait(900);
await page.locator('#panel').getByText('Possess', { exact: true }).first().tap();
await wait(1500);
// Puts the hare `r` m from the centre in the direction the camera faces, so W walks it outward.
const placeOut = (r) => page.evaluate(({ i, r }) => {
  const g = window.__tree;
  const d = new g.camera.position.constructor();
  g.camera.getWorldDirection(d);
  const len = Math.hypot(d.x, d.z);
  const p = g.forest.props[i].root.position;
  p.set((d.x / len) * r, 0, (d.z / len) * r);
  p.y = g.forest.ground(p.x, p.z);
  g.resources.restore({ Mana: g.resources.capacity('Mana') });
}, { i: pet, r });
const fromCentre = () => page.evaluate((i) => {
  const p = window.__tree.forest.props[i].root.position;
  return Math.hypot(p.x, p.z);
}, pet);
const walk = async (ms) => {
  await page.keyboard.down('w');
  await wait(ms);
  await page.keyboard.up('w');
  await wait(400);
};
await placeOut(12);
await wait(600);
await placeOut(12);
await walk(12000); // long enough at the headless browser's few frames a second (it only has to pass 15 m; card-only trees and the grass field cost frames, and auto quality now thins grass before it drops bloom)
const out1 = await fromCentre();
console.log(`hare ${out1.toFixed(1)} m from the centre after walking out`);
if (!(out1 > 15)) problems.push(`possessed hare stopped at the clearing edge: ${out1.toFixed(1)} m`);
await shot('w7-hare-leaves-clearing');
await placeOut(230);
await wait(1500);
await placeOut(230);
await walk(3500);
const out2 = await fromCentre();
const tc = await page.evaluate(() => window.__tree.forest.terrain.counts);
console.log(`hare ${out2.toFixed(1)} m out in the Greenwood; terrain ${JSON.stringify(tc)}`);
if (!(out2 > 231)) problems.push(`possessed hare did not walk in the Greenwood: ${out2.toFixed(1)} m`);
if (!(tc.visibleChunks > 0)) problems.push('no terrain chunks under the hare');
const hareShown = await page.evaluate((i) => window.__tree.forest.props[i].root.visible, pet);
if (!hareShown) problems.push('possessed hare culled out in the Greenwood');
await shot('w8-hare-greenwood');

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('world e2e OK');
