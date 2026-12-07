// Breaking scenery (digging overhaul phase E): a limb tip touching a Greenwood tree's trunk topples it (photographed
// mid-fall and as it bursts into wood and leaves), a skill strike shatters a boulder. npm run build first.
// Writes tests/e2e/shots/scenery*.png; exits 1 on any problem.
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
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => (window.__tree.gfx.holdQuality = true));
  await freeze();
  // The Greenwood tree nearest the trunk, and the boulder nearest it.
  const pick = await page.evaluate(() => {
    const t = window.__tree;
    const o = t.limbs.network.origin;
    const near = (list) => list.reduce((b, i) => (!b || Math.hypot(i.x - o.x, i.z - o.z) < Math.hypot(b.x - o.x, b.z - o.z) ? i : b), null);
    const tree = near(t.forest.trees.treesIn(o.x - 120, o.x + 120, o.z - 120, o.z + 120).filter((x) => x.kind !== 2));
    const rock = near(t.forest.decor.itemsIn('Boulders', o.x - 160, o.x + 160, o.z - 160, o.z + 160));
    window.__sc = { tree, rock, o: o.toArray() };
    return { tree, rock: rock && { x: rock.x, z: rock.z, size: rock.size } };
  });
  console.log(`pick: ${JSON.stringify(pick)}`);
  if (!pick.tree) throw new Error('no tree near the clearing');
  // Look at the tree from the side of its fall line (it falls away from the trunk).
  const view = async (what, back, up) =>
    page.evaluate(
      ({ what, back, up }) => {
        const t = window.__tree;
        const { o } = window.__sc;
        const it = window.__sc[what];
        const g = t.forest.ground;
        const dx = it.x - o[0];
        const dz = it.z - o[2];
        const l = Math.hypot(dx, dz);
        const [fx, fz] = [dx / l, dz / l];
        const h = it.height ?? it.size;
        // Beside the fall line, a little back towards the clearing.
        const cx = it.x + fz * h * back - fx * h * 0.25;
        const cz = it.z - fx * h * back - fz * h * 0.25;
        t.camera.position.set(cx, g(cx, cz) + h * up, cz);
        t.camera.lookAt(it.x + fx * h * 0.45, it.y + h * 0.3, it.z + fz * h * 0.45);
      },
      { what, back, up },
    );
  await view('tree', 1.7, 0.6);
  await wait(2500);
  await shot('scenery1-standing');
  const hit = await page.evaluate(() => {
    const t = window.__tree;
    const { tree, o } = window.__sc;
    const tip = t.limbs.network.origin.clone().set(tree.x - 0.3, tree.y + 1.5, tree.z);
    const back = tip.clone().set(o[0], tip.y, o[2]);
    const before = t.forest.trees.count;
    t.limbs.scenery.update([{ id: 990001, withered: false, tip: () => tip.clone(), points: [back, tip] }]);
    return { broken: t.limbs.scenery.isBroken('tree', tree.x, tree.z), before };
  });
  console.log(`hit: ${JSON.stringify(hit)}`);
  if (!hit.broken) problems.push('the tip on the trunk did not break the tree');
  await wait(350);
  const mid = await page.evaluate(() => ({ falling: window.__tree.limbs.sceneryView.fallingNow, count: window.__tree.forest.trees.count }));
  console.log(`mid-fall: ${JSON.stringify(mid)}`);
  if (mid.falling !== 1) problems.push(`expected one falling tree, got ${mid.falling}`);
  await shot('scenery2-falling');
  await page.waitForFunction(() => window.__tree.limbs.sceneryView.fallingNow === 0, null, { timeout: 8000 });
  await wait(250);
  const burst = await page.evaluate(() => window.__tree.limbs.sceneryView.live);
  console.log(`burst pieces: ${burst}`);
  if (!(burst > 20)) problems.push('the fallen tree burst into too few pieces');
  await shot('scenery3-burst');
  // Frames can be slower than real time here (dt is capped per frame): wait for the pieces, then check.
  await page.waitForFunction(() => window.__tree.limbs.sceneryView.live === 0, null, { timeout: 20000 }).catch(() => {});
  const after = await page.evaluate(() => ({ live: window.__tree.limbs.sceneryView.live, saved: window.__tree.limbs.toSave().scenery }));
  console.log(`after: ${JSON.stringify(after)}`);
  if (after.live !== 0) problems.push('pieces still flying long after');
  if (!after.saved?.length) problems.push('the broken tree is not saved');
  await shot('scenery4-gone');
  if (pick.rock) {
    await view('rock', 2.2, 0.9);
    await wait(2000);
    await shot('scenery5-rock');
    const n = await page.evaluate(() => {
      const { rock } = window.__sc;
      return window.__tree.limbs.scenery.strike(rock.x, rock.y + 0.3, rock.z);
    });
    if (!(n >= 1)) problems.push('the strike broke no rock');
    await wait(350);
    await shot('scenery6-shatter');
  } else problems.push('no boulder near the clearing');
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('scenery-fail').catch(() => {});
}

await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('scenery shots OK');
