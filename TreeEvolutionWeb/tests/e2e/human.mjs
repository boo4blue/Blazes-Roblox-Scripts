// The lost villager (human character phase 1b): calls one in, checks they walk in from the map's edge to the wait
// point and the villager model loads, then takes close-up shots (front, side, walking) in the world.
// npm run build first. Writes tests/e2e/shots/hu-*.png; exits 1 on any problem.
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



const H = () => page.evaluate(() => window.__tree.debugHuman());
// Puts the villager `dist` m in front of the camera (on the ground), facing the camera turned by `turn` radians.
const pose = (dist, turn, side = 0) =>
  page.evaluate(({ dist, turn, side }) => {
    const g = window.__tree;
    const cam = g.camera;
    const d = cam.getWorldDirection(cam.position.clone());
    const f = Math.hypot(d.x, d.z) || 1;
    const fx = d.x / f, fz = d.z / f;
    const c = g.human.character;
    c.x = cam.position.x + fx * dist - fz * side;
    c.z = cam.position.z + fz * dist + fx * side;
    c.goal = null;
    c.heading = Math.atan2(-fz, -fx) + turn;
    g.human.arrival.phase = 'waiting';
  }, { dist, turn, side });
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  let h = await H();
  if (h.phase !== 'away' || h.present) problems.push(`a villager is here at the start: ${JSON.stringify(h)}`);
  if (!(h.dueIn > 0)) problems.push(`no arrival scheduled: ${JSON.stringify(h)}`);
  console.log(`first villager due in ${h.dueIn.toFixed(0)} world s`);
  await page.evaluate(() => window.__tree.human.callNow());
  h = await H();
  console.log(`called: ${h.name} at (${h.x.toFixed(1)}, ${h.z.toFixed(1)}), ${h.toTrunk.toFixed(1)} m from the trunk, phase ${h.phase}`);
  if (h.phase !== 'walking' || !h.present || !h.name) problems.push(`did not arrive: ${JSON.stringify(h)}`);
  const d0 = h.toTrunk;
  for (let i = 0; i < 90; i++) {
    h = await H();
    if (h.loaded || h.failed) break;
    await wait(1000);
  }
  if (!h.loaded) problems.push(`villager model did not load: ${JSON.stringify(h)}`);
  h = await H();
  if (!(h.toTrunk < d0 - 0.5)) problems.push(`not walking in (${d0.toFixed(1)} -> ${h.toTrunk.toFixed(1)} m)`);
  if (!(h.walk > 0.2)) problems.push(`walk pose not playing while walking in (${h.walk})`);
  console.log(`walking in: ${d0.toFixed(1)} -> ${h.toTrunk.toFixed(1)} m · walk pose ${h.walk.toFixed(2)}`);
  // Speed the walk up to check the wait point (12 m from the trunk).
  await page.evaluate(() => { const c = window.__tree.human.character; const p = c.goal; if (p) { c.x = p.x + 0.2; c.z = p.z + 0.2; } });
  await wait(1500);
  h = await H();
  console.log(`at the wait point: phase ${h.phase}, ${h.toTrunk.toFixed(1)} m from the trunk`);
  if (h.phase !== 'waiting' || Math.abs(h.toTrunk - 12) > 1) problems.push(`not waiting 12 m from the trunk: ${JSON.stringify(h)}`);

  // Close-ups with a test-only camera around the villager (render hook): `ang` 0 = in front of her face, `dist` m away.
  const camAt = (ang, dist, h = 1.25, look = 0.95) =>
    page.evaluate(({ ang, dist, h, look }) => {
      const t = window.__tree;
      const r = t.gfx.renderer;
      r.__orig ??= r.render.bind(r);
      r.render = (scene, cam) => {
        const b = t.human.body.group.position;
        const hd = t.human.character.heading + ang;
        cam.position.set(b.x + Math.cos(hd) * dist, b.y + h, b.z + Math.sin(hd) * dist);
        cam.lookAt(b.x, b.y + look, b.z);
        cam.updateMatrixWorld();
        r.__orig(scene, cam);
      };
    }, { ang, dist, h, look });
  await wait(2500); // hair and cloth settle after the jump to the wait point
  await camAt(0, 2.4);
  await wait(800);
  await shot('hu1-front');
  await camAt(0, 1.1, 1.38, 1.3);
  await wait(600);
  await shot('hu2-face');
  await camAt(Math.PI / 2, 2.4);
  await wait(600);
  await shot('hu3-side');
  await camAt(Math.PI * 0.8, 2.6);
  await wait(600);
  await shot('hu4-back');
  // Walking: a goal 8 m to her side; the camera keeps beside her.
  await page.evaluate(() => {
    const c = window.__tree.human.character;
    const a = c.heading + Math.PI / 2;
    c.goal = { x: c.x + Math.cos(a) * 8, z: c.z + Math.sin(a) * 8 };
    c.goalSpeed = 1.4;
  });
  await camAt(-Math.PI / 2, 3, 1.2, 0.9);
  await wait(1800);
  h = await H();
  if (!(h.walk > 0.2)) problems.push(`walk pose not playing in the walking shot (${h.walk})`);
  await shot('hu5-walking');
  if (h.look !== 'villager_m') problems.push(`the first villager (Aren) should be the man: ${h.look}`);
  // The next villager's look: Mira, a woman (the body reloads).
  await page.evaluate(() => { const c = window.__tree.human.character; c.name = 'Mira'; c.goal = null; });
  for (let i = 0; i < 60; i++) {
    h = await H();
    if (h.look === 'villager' && h.loaded) break;
    await wait(500);
  }
  if (!(h.look === 'villager' && h.loaded)) problems.push(`Mira's look did not load: ${JSON.stringify(h)}`);
  await wait(1500);
  await camAt(0, 2.4);
  await wait(600);
  await shot('hu6-woman-front');
  await page.evaluate(() => { window.__tree.human.character.name = 'Aren'; });
  for (let i = 0; i < 60; i++) {
    h = await H();
    if (h.look === 'villager_m' && h.loaded) break;
    await wait(500);
  }
  await wait(1500);
  await camAt(0.5, 2.2);
  await wait(600);
  await shot('hu7-man-three-quarter');
  await camAt(0, 1.0, 1.36, 1.28);
  await wait(600);
  await shot('hu8-man-face');
  await page.evaluate(() => { const r = window.__tree.gfx.renderer; r.render = r.__orig; });
  // The HUD row and the card (ui/humanCard.ts): trust numbers, then a Life Essence gift adds trust.
  await page.evaluate(() => { const g = window.__tree; g.essence.add(5); const c = g.human.character; const p = g.human.arrival.waitPoint(c.x, c.z); c.x = p.x; c.z = p.z; c.goal = null; });
  await wait(400);
  const row = await page.locator('#human-open').innerText();
  console.log(`HUD row: ${row.replace(/\s+/g, ' ')}`);
  if (!/Aren/.test(row) || !/Trust 0 \/ 3/.test(row)) problems.push(`human row text: ${row}`);
  await shot('hu9-hud-row');
  await tapSel('#human-open');
  await wait(500);
  if (!(await page.locator('#human.open').count())) problems.push('villager card did not open');
  await shot('hu10-card');
  const trustBefore = (await H()).trust;
  await tapSel('#human [data-gift="essence"]');
  await wait(400);
  const trustAfter = (await H()).trust;
  console.log(`trust ${trustBefore} -> ${trustAfter}; card trust: ${await page.locator('#human-trust').innerText()}`);
  if (!(trustAfter > trustBefore)) problems.push(`essence gift added no trust (${trustBefore} -> ${trustAfter})`);
  await shot('hu11-card-after-gift');
  await tapSel('#human .s-header .round');
  await wait(300);
  if (await page.locator('#human.open').count()) problems.push('villager card did not close');
  // Save and reload: the villager is still there.
  await page.evaluate(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(4000);
  const h2 = await H();
  console.log(`after reload: ${h2.name} phase ${h2.phase} present ${h2.present}`);
  if (!h2.present || h2.name !== h.name) problems.push(`villager not restored: ${JSON.stringify(h2)}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('human OK');
