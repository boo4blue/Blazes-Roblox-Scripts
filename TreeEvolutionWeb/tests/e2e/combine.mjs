// Combined limbs (user 2026-12-12): steer a branch, tap Combine, tap two other branches on screen, grow the group
// (thicker, combined numbers on the status line), Uncombine. npm run build first. Writes tests/e2e/shots/cb-*.png;
// exits 1 on any problem.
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


const G = () => page.evaluate(() => {
  const l = window.__tree.limbs;
  const c = l.controlled;
  return { size: l.group.size, picking: l.group.picking, lead: c?.id, radius: c?.tipRadius(), group: c?.group, line: document.querySelector('#ctl-status .ctl-line')?.textContent ?? '' };
});
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => {
    const t = window.__tree;
    t.limbs.control(t.limbs.network.ofKind('branch')[0]);
  });
  await wait(1500);
  await tapSel('#ctl-combine');
  await wait(300);
  let g = await G();
  if (!g.picking) problems.push('Combine did not turn tap-to-add on');
  await shot('cb1-picking');
  // Tap the other branches where they are on screen (look around until visible).
  const others = await page.evaluate(() => window.__tree.limbs.network.ofKind('branch').slice(1).map((l) => l.id));
  const startLens = await page.evaluate(() => window.__tree.limbs.network.ofKind('branch').slice(0, 3).map((l) => l.length));
  for (const id of others.slice(0, 2)) {
    let p = null;
    for (let k = 0; k < 12 && !p; k++) {
      // A point of that branch where nothing of the HUD covers the canvas.
      p = await page.evaluate((id) => {
        const t = window.__tree;
        const l = t.limbs.network.byId(id);
        const cam = t.camera;
        cam.updateMatrixWorld();
        for (let i = l.points.length - 1; i >= 0; i--) {
          const v = l.points[i].clone().project(cam);
          const x = (v.x * 0.5 + 0.5) * innerWidth;
          const y = (-v.y * 0.5 + 0.5) * innerHeight;
          if (v.z < 1 && x > 200 && x < 650 && y > 110 && y < 320) return { x, y };
        }
        return null;
      }, id);
      if (!p) await page.evaluate(() => window.__tree.limbs.controlCamera.addLookDrag(120, 0, 800, 90, 1, false));
      await wait(100);
    }
    if (!p) {
      problems.push(`branch ${id} never came on screen`);
      continue;
    }
    await page.touchscreen.tap(p.x, p.y);
    await wait(400);
  }
  g = await G();
  console.log(`group size ${g.size}`);
  if (g.size !== 3) problems.push(`expected 3 combined, got ${g.size}`);
  await tapSel('#ctl-combine'); // Done
  await wait(300);
  // Real strands: the other two grow over to the steered branch on their own (user 2026-12-12).
  const lens0 = startLens;
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => window.__tree.resources.ledger.setValue('NatureEnergy', window.__tree.resources.capacity('NatureEnergy')));
    await wait(800);
  }
  const lens1 = await page.evaluate(() => window.__tree.limbs.group.members().map((l) => l.length));
  console.log(`member lengths ${lens0.map((x) => x.toFixed(2))} -> ${lens1.map((x) => x.toFixed(2))}`);
  if (!(lens1[1] > lens0[1] + 0.2 && lens1[2] > lens0[2] + 0.2)) problems.push('the other members did not grow over to the steered branch');
  const r0 = (await G()).radius;
  const fill = () => page.evaluate(() => window.__tree.resources.ledger.setValue('NatureEnergy', window.__tree.resources.capacity('NatureEnergy')));
  const hold = (dx, dy, ms) =>
    page.evaluate(
      async ([dx, dy, ms]) => {
        const j = document.querySelector('#joystick');
        const r = j.getBoundingClientRect();
        const x = r.left + r.width / 2 + dx * r.width * 0.45;
        const y = r.top + r.height / 2 + dy * r.height * 0.45;
        const fire = (type) => j.dispatchEvent(new PointerEvent(type, { pointerId: 21, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
        fire('pointerdown');
        await new Promise((res) => setTimeout(res, ms));
        fire('pointerup');
      },
      [dx, dy, ms],
    );
  for (let i = 0; i < 4; i++) {
    await fill();
    await hold(0, -1, 1500);
  }
  await wait(600);
  g = await G();
  console.log(`tip radius ${r0?.toFixed(3)} -> ${g.radius?.toFixed(3)} · ${g.line}`);
  if (!(g.radius > r0 + 0.1)) problems.push('the combined part did not get thicker');
  if (!/Combined: 3 limbs/.test(g.line)) problems.push(`status line lacks the group: ${g.line}`);
  await shot('cb2-grown');
  // Close look at the strands: turn the view back toward the trunk.
  await page.evaluate(() => window.__tree.limbs.controlCamera.addLookDrag(400, 40, 800, 90, 1, false));
  await wait(800);
  await shot('cb2b-strands');
  // Side close-up of the combined part: pin the camera beside it for the shot (render hook, test only).
  for (const [name, dist, turn] of [['cb4-braid-side', 0.9, 0], ['cb5-braid-far', 2.2, 1.1]]) {
    await page.evaluate(([dist, turn]) => {
      const t = window.__tree;
      const l = t.limbs.controlled;
      const mid = l.points[Math.floor((l.points.length * 0.7))].clone();
      const dir = l.tip().clone().sub(l.base()).normalize();
      const side = dir.clone().cross({ x: 0, y: 1, z: 0, isVector3: true }).normalize();
      if (side.lengthSq() < 0.5) side.set(1, 0, 0);
      const eye = mid.clone().addScaledVector(side, dist * Math.cos(turn)).addScaledVector(dir, -dist * Math.sin(turn)).add({ x: 0, y: dist * 0.25, z: 0 });
      const r = t.gfx.renderer;
      if (!r.__orig) r.__orig = r.render.bind(r);
      r.render = (scene, cam) => {
        cam.position.copy(eye);
        cam.lookAt(mid);
        cam.updateMatrixWorld();
        r.__orig(scene, cam);
      };
      document.querySelector('#hud, .hud')?.style.setProperty('visibility', 'hidden');
    }, [dist, turn]);
    await wait(700);
    await shot(name);
  }
  await page.evaluate(() => {
    const r = window.__tree.gfx.renderer;
    r.render = r.__orig;
  });
  await page.evaluate(() => document.querySelector('#hud, .hud')?.style.removeProperty('visibility'));
  // Roots & Branches list: tapping a name opens that limb's card even while steering (Control button stays).
  const ids = await page.evaluate(() => window.__tree.limbs.group.members().map((l) => l.id));
  await page.evaluate(() => window.__tree.limbs.openOverview());
  await wait(500);
  await tapSel(`.net-row[data-limb="${ids[1]}"] .net-title`);
  await wait(500);
  const card = await page.evaluate(() => ({ open: window.__tree.limbs.card.isOpen, id: window.__tree.limbs.card.limb?.id, acts: [...document.querySelectorAll('.panel.open .p-grid *')].map((e) => e.textContent).join('|') }));
  if (!card.open || card.id !== ids[1]) problems.push(`list name tap did not open the card: ${JSON.stringify(card)}`);
  if (!/Uncombine/.test(card.acts)) problems.push('member card lacks Uncombine');
  await shot('cb6-member-card');
  // Card Control on a member: steer the whole pile from it.
  await page.evaluate((id) => window.__tree.limbs.control(window.__tree.limbs.network.byId(id)), ids[1]);
  await wait(800);
  const sw = await page.evaluate(() => ({ steer: window.__tree.limbs.group.steer?.id, size: window.__tree.limbs.group.size, btn: document.querySelector('#ctl-uncombine')?.textContent }));
  console.log(`switched: ${JSON.stringify(sw)}`);
  if (sw.steer !== ids[1] || sw.size !== 3) problems.push(`switching did not keep the pile: ${JSON.stringify(sw)}`);
  if (sw.btn !== 'Uncombine') problems.push(`member button should read Uncombine, got ${sw.btn}`);
  await tapSel('#ctl-uncombine');
  await wait(500);
  const one = await page.evaluate((id) => ({ steer: window.__tree.limbs.controlled?.id, size: window.__tree.limbs.group.size, home: window.__tree.limbs.network.byId(id).retractTo, btn: document.querySelector('#ctl-uncombine')?.textContent }), ids[1]);
  console.log(`uncombine one: ${JSON.stringify(one)}`);
  if (one.steer !== ids[0] || one.size !== 2 || !(one.home >= 0)) problems.push(`uncombine on a member went wrong: ${JSON.stringify(one)}`);
  await wait(400);
  await tapSel('#ctl-uncombine'); // on the main: all of them
  await wait(500);
  const all = await page.evaluate((id) => ({ size: window.__tree.limbs.group.size, home: window.__tree.limbs.network.byId(id).retractTo }), ids[2]);
  if (all.size !== 0 || !(all.home >= 0)) problems.push(`uncombine all went wrong: ${JSON.stringify(all)}`);
  for (let i = 0; i < 20; i++) {
    await wait(500);
    if (await page.evaluate((ids) => ids.every((id) => window.__tree.limbs.network.byId(id).retractTo < 0), ids)) break;
  }
  const back = await page.evaluate((ids) => ids.map((id) => window.__tree.limbs.network.byId(id).length), ids);
  console.log(`after going home ${back.map((x) => x.toFixed(2))} (joined at ${lens0.map((x) => x.toFixed(2))})`);
  if (!(Math.abs(back[1] - lens0[1]) < 0.05 && Math.abs(back[2] - lens0[2]) < 0.05)) problems.push('members did not go back home');
  await shot('cb7-home');
  await page.evaluate(() => window.__tree.limbs.exitControl());
  await wait(2500);
  await shot('cb3-tree-view');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('combine OK');
