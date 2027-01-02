// Quick headless check of the visual effects (particles, motions, numbers, bloom) (npm run build first).
// Writes tests/e2e/shots/v*.png; exits 1 on any problem.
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
let fxSteppedDown = false; // the slow headless browser can trip auto quality (bloom off) before holdQuality is set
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
const tapSel = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
};

const V = () => page.evaluate(() => {
  const g = window.__tree;
  return { particles: g.particles.count, numbers: g.debugAbilities().numbers, bloom: g.gfx.bloomOn };
});

async function setup() {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.evaluate(() => { window.__tree.gfx.holdQuality = true; window.__tree.fxTimeScale = 0.3; }); // keep bloom; slow effects for photos
  await page.touchscreen.tap(400, 300);
  await wait(6000); // first-quest popup fades
  return page.evaluate(() => {
    const g = window.__tree;
    g.gfx.holdQuality = true;
    const list = g.forest.interactables.map((it, i) => ({ it, i })).filter((x) => x.it.isCreatureForm() && x.it.isAvailable());
    const hares = list.filter((x) => x.it.id === 'animal_hare');
    const moth = list.find((x) => x.it.id === 'animal_glowmoth');
    const [pet, prey] = hares;
    g.bonds.restore({ [pet.it.index]: { trust: 3, friendly: true }, [moth.it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    for (const x of list) {
      x.it.setLevel(x === pet || x === moth ? 12 : x === prey ? 6 : 1);
      x.it.heal();
    }
    // A spot in front of the eye-view camera, on the ground.
    const cam = g.camera;
    const dir = new cam.position.constructor();
    cam.getWorldDirection(dir);
    const len = Math.hypot(dir.x, dir.z);
    const at = (d, side) => {
      const x = cam.position.x + (dir.x / len) * d - (dir.z / len) * side;
      const z = cam.position.z + (dir.z / len) * d + (dir.x / len) * side;
      return { x, z };
    };
    const others = list.filter((x) => x !== pet && x !== moth && x !== prey);
    return { pet: pet.i, prey: prey.i, moth: moth.i, others: others.map((x) => x.i), spots: { pet: at(4.2, 0.4), prey: at(5, -0.2), moth: at(4.5, 1.6), far: at(-14, 0) } };
  });
}
const waitNumber = (test) =>
  page.waitForFunction((src) => window.__tree.debugAbilities().numbers.some(eval(src)), test.toString(), { timeout: 8000 }).catch(() => {});
const put = (i, s) => page.evaluate(({ i, s }) => {
  const g = window.__tree;
  const p = g.forest.props[i];
  p.root.position.set(s.x, g.forest.ground(s.x, s.z), s.z);
  if (p.home) p.home.set(s.x, g.forest.ground(s.x, s.z) + 1.2, s.z);
}, { i, s });
const place = async (i, s) => {
  await put(i, s);
  await wait(700);
  await put(i, s);
};
const use = (i, id) => page.evaluate(({ i, id }) => {
  const g = window.__tree;
  const it = g.forest.interactables[i];
  g.abilities.forget(it); // no cooldown
  g.energy.restore({});
  g.combat.forget(it);
  return g.abilities.use(it, id);
}, { i, id });
// The prey hare flees a hostile neighbour, so put both back right before a targeted ability (kick, glow dust).
const regroup = async (user, userSpot, prey, preySpot) => {
  await put(prey, preySpot);
  await put(user, userSpot);
};
const calm = (list) => page.evaluate((list) => { for (const i of list) { const it = window.__tree.forest.interactables[i]; it.heal(); window.__tree.combat.forget(it); } }, list);

try {
  const ids = await setup();
  const { pet, prey, moth, spots } = ids;
  for (const [k, i] of ids.others.entries()) await put(i, { x: spots.far.x + k * 0.4, z: spots.far.z });
  await place(pet, spots.pet);
  await place(prey, spots.prey);
  await place(moth, spots.moth);
  await wait(1500);
  await shot('v0-scene');

  // 1. Kick: sparks + ring at the target, dust at the kicker's feet, a lunge, red flash, "−n" number.
  await regroup(pet, spots.pet, prey, spots.prey);
  const k = await use(pet, 'kick');
  if (!k.ok) problems.push(`kick: ${k.message}`);
  await wait(120);
  const v1 = await V();
  await shot('v1-kick');
  if (!(v1.particles > 10)) problems.push(`kick particles: ${v1.particles}`);
  await waitNumber((t) => t.startsWith('−'));
  const v1b = await V();
  if (!v1b.numbers.some((t) => t.startsWith('−'))) problems.push(`no damage number: ${JSON.stringify(v1b.numbers)}`);
  await shot('v1b-kick-number');
  console.log(`kick: ${v1.particles} particles, numbers ${JSON.stringify(v1b.numbers)}`);
  await calm([pet, prey]);
  await place(prey, spots.prey);

  // 2. Dash: wind + dust burst, stretched body, a dust trail.
  await use(pet, 'dash');
  await wait(150);
  await shot('v2-dash');
  await wait(400);
  await shot('v2b-dash-trail');
  await calm([pet, prey]);
  await place(pet, spots.pet);

  // 3. Burrow: dirt spray, puffs while underground, then it comes out with a spray and a pop.
  await use(pet, 'burrow');
  await wait(150);
  await shot('v3-burrow');
  // 4 s of world time; world time is clamped per frame, so on the slow headless browser this takes ~20 s or more.
  await page.waitForFunction((i) => !window.__tree.abilities.hidden(window.__tree.forest.interactables[i]), pet, { timeout: 60000 });
  await wait(150);
  await shot('v3b-emerge');

  // 4. Glow Dust (moth): a glowing cloud + sparkles; the prey drowsy.
  await place(prey, spots.prey);
  await page.evaluate(({ m, s }) => { const p = window.__tree.forest.props[m]; p.root.position.set(s.x, p.root.position.y, s.z); }, { m: moth, s: spots.prey });
  await wait(300);
  await regroup(moth, spots.moth, prey, spots.prey);
  const g4 = await use(moth, 'glow_dust');
  if (!g4.ok) problems.push(`glow dust: ${g4.message}`);
  await wait(250);
  await shot('v4-glow-dust');
  await wait(900);
  await shot('v4b-drowsy');

  // 5. Soar.
  await use(moth, 'soar');
  await wait(300);
  await shot('v5-soar');

  // 6. Lure Light: burst, halo and rising motes.
  await page.evaluate((m) => window.__tree.abilities.forget(window.__tree.forest.interactables[m]), moth);
  await wait(1000);
  await use(moth, 'lure_light');
  await wait(900);
  await shot('v6-lure-light');

  // 7. Stunned (stars) and asleep (z's).
  await calm([prey, pet]);
  await place(prey, spots.prey);
  await page.evaluate((i) => { const g = window.__tree; g.debugStun(g.forest.interactables[i], 4); }, prey);
  await waitNumber((t) => t === 'Stunned');
  const v7 = await V();
  if (!v7.numbers.includes('Stunned')) problems.push(`stun word: ${JSON.stringify(v7.numbers)}`);
  await shot('v7-stunned');

  // 8. A heal: green number, motes and leaves, green flash.
  await page.evaluate((i) => { const it = window.__tree.forest.interactables[i]; it.applyDamage(1, true); }, prey);
  await wait(700);
  await page.evaluate((i) => window.__tree.forest.interactables[i].healBy(0.8), prey);
  await waitNumber((t) => t.startsWith('+'));
  const v8 = await V();
  if (!v8.numbers.some((t) => t.startsWith('+'))) problems.push(`heal number: ${JSON.stringify(v8.numbers)}`);
  await shot('v8-heal');
  console.log(`numbers after heal: ${JSON.stringify(v8.numbers)}`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('v-fail').catch(() => {});
}

// 9. High quality: bloom on, glow particles bloom.
try {
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ quality: 'high' })), 'tree-evolution.save.v1.settings');
  fxSteppedDown = false;
  const ids = await setup();
  const v9 = await V();
  // Bloom is on by default; only auto quality (logged "[quality] … bloom off") may have dropped it first.
  if (!v9.bloom && !fxSteppedDown) problems.push('bloom is off on High');
  if (!v9.bloom) await page.evaluate(() => window.__tree.gfx.setPostFx(true)); // the shots show the High look
  if (!(await page.evaluate(() => window.__tree.gfx.bloomOn && window.__tree.gfx.dofOn))) problems.push('High screen effects (bloom + depth of field) did not turn on');
  await place(ids.moth, ids.spots.pet);
  await use(ids.moth, 'lure_light');
  await wait(900);
  await shot('v9-bloom-lure');
  await place(ids.pet, ids.spots.pet);
  await place(ids.prey, ids.spots.prey);
  await regroup(ids.pet, ids.spots.pet, ids.prey, ids.spots.prey);
  await use(ids.pet, 'kick');
  await wait(120);
  await shot('v9b-bloom-kick');
} catch (e) {
  problems.push(`bloom exception: ${e.message}`);
  await shot('v9-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('visuals e2e OK');
