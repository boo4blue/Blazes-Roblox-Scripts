// Connected underground phase 3: creatures in the walk space. The spirit in a hare walks it down a dug shaft and along
// a tunnel and climbs out; a wild hare curious about the hole goes in and comes back out; a wild moth visits a cave
// mouth and hovers down inside. npm run build first. Writes tests/e2e/shots/cu*.png; exits 1 on any problem.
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
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));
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
  await page.evaluate(() => {
    const g = window.__tree;
    g.gfx.holdQuality = true;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) o.setLevel(1);
    g.beast.grant('spirit_servant');
  });
  let st0 = await S();
  for (let i = 0; i < 60 && !(st0.loaded || st0.failed); i++) {
    await wait(1000);
    st0 = await S();
  }
  // Body sizes the walk space uses, per kind.
  const sizes = await page.evaluate(() => {
    const g = window.__tree;
    const out = {};
    g.forest.interactables.forEach((it, i) => {
      const b = g.forest.props[i];
      if (!b?.under || out[it.id]) return;
      const s = b.under.body();
      out[it.id] = `r ${s.r.toFixed(2)} h ${s.h.toFixed(2)}`;
    });
    return out;
  });
  console.log('bodies', JSON.stringify(sizes));
  // The glowmoth for case 3: home by a cave mouth from the start, away from the dig (and the spirit there).
  await page.evaluate(() => {
    const g = window.__tree;
    const m = g.limbs.caves.mouths()[0];
    const i = g.forest.interactables.findIndex((o) => o.id === 'animal_glowmoth' && o.isCreatureForm() && o.isAvailable());
    window.__moth = i;
    if (m && i >= 0) g.forest.props[i].moveHome(m.x + 1.5, g.forest.ground(m.x + 1.5, m.z) + 1.2, m.z);
  });
  // The dig, clear of nests and caves: a shaft (0.5 m radius, opening torn in the ground) down 1.6 m, then a root-sized
  // tunnel (0.5 m radius) on along +x for 4 m.
  const P = await page.evaluate(() => {
    const g = window.__tree;
    const L = g.limbs;
    const V = Object.getPrototypeOf(g.camera.position).constructor;
    const tr = g.forest.sapling.trunk;
    let best = null;
    for (let a = 0; a < 16; a++) {
      const x = tr[0] + Math.cos((a / 16) * Math.PI * 2) * 7.5;
      const z = tr[2] + Math.sin((a / 16) * Math.PI * 2) * 7.5;
      let near = Infinity;
      for (let dx = -3; dx <= 6; dx += 1) for (const p of g.forest.props) near = Math.min(near, Math.hypot(p.root.position.x - (x + dx), p.root.position.z - z));
      for (let dx = -1; dx <= 6; dx += 0.5) for (let dz = -1.5; dz <= 1.5; dz += 0.5) if (L.dirt.specialAt(new V(x + dx, g.forest.ground(x, z) - 1.6, z + dz))) near = -1;
      if (!best || near > best.near) best = { x, z, near };
    }
    const dig = (x, y, z, r) => {
      const v = new V(x, y, z);
      L.dirt.ensureSoil(v, r);
      L.dirt.dig(v, r);
    };
    const { x, z } = best;
    const g0 = g.forest.ground(x, z);
    for (let y = g0; y >= g0 - 1.6; y -= 0.12) dig(x, y, z, 0.5);
    for (let dx = 0; dx <= 4; dx += 0.12) dig(x + dx, g0 - 1.6, z, 0.5);
    L.groundDamage.holeAt(x, z, 0.5);
    return { x, z, g0 };
  });
  console.log('dig', JSON.stringify(P));

  // 1. The spirit in a hare walks it down the opening and along the tunnel; the camera follows it under.
  const took = await page.evaluate(({ x, z }) => {
    const g = window.__tree;
    const s = g.spirit;
    s.setMode('guard');
    s.x = x - 2.6;
    s.z = z;
    s.goal = null;
    const hare = g.forest.interactables.find((o) => o.id === 'animal_hare' && o.isCreatureForm() && o.isAvailable());
    const i = g.forest.interactables.indexOf(hare);
    window.__hare = i;
    const b = g.forest.props[i];
    b.under.reset();
    b.root.position.set(x - 2, g.forest.ground(x - 2, z), z);
    b.root.rotation.y = 0;
    const r = s.possess(hare, true);
    g.possession.startSpirit();
    return r;
  }, P);
  if (took) problems.push(`possess: ${took}`);
  await wait(2500);
  // Face +x: the joystick moves it where the camera looks.
  await page.evaluate(() => window.__tree.possession.cam.resetLook(0));
  const hareAt = () =>
    page.evaluate(() => {
      const g = window.__tree;
      const b = g.forest.props[window.__hare];
      const c = g.camera.position;
      const p = b.root.position;
      return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), under: b.under.under, camDepth: +(g.forest.ground(c.x, c.z) - c.y).toFixed(2), back: +Math.hypot(c.x - p.x, c.z - p.z).toFixed(2) };
    });
  await move(true);
  for (let i = 0; i < 100; i++) {
    const h = await hareAt();
    if (h.x > P.x + 2.5) break;
    await wait(150);
  }
  await move(false);
  await wait(700);
  let h = await hareAt();
  console.log('driven hare', JSON.stringify(h));
  if (!h.under) problems.push('the driven hare did not go down the opening');
  if (!(h.x > P.x + 1.5)) problems.push(`the driven hare did not walk the tunnel: ${(h.x - P.x).toFixed(2)}`);
  if (!(h.camDepth > 0.5)) problems.push(`camera not underground with the hare: ${h.camDepth}`);
  if (!(h.back > 0.3)) problems.push(`camera not behind the hare: ${h.back}`);
  await shot('cu1-driven-hare');
  // Back to the shaft and push on: it climbs out under the opening.
  await page.evaluate(() => window.__tree.possession.cam.resetLook(180));
  await move(true);
  for (let i = 0; i < 120; i++) {
    h = await hareAt();
    if (!h.under) break;
    await wait(150);
  }
  await move(false);
  console.log('climbed out', JSON.stringify(h));
  if (h.under) problems.push('the driven hare did not climb out under the opening');
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.release();
    g.possession.exit?.();
  });
  await wait(1500);

  // 2. A wild hare is curious about the hole (EnterChance 1 for the test), goes in, stays, and comes back out.
  const wild = await page.evaluate(({ x, z }) => {
    const g = window.__tree;
    const T = g.forest.creatureWorld.under.t;
    window.__T = { ...T };
    T.EnterChance = 1;
    T.StaySeconds = 8;
    T.MaxSeconds = 30;
    const i = window.__hare;
    const b = g.forest.props[i];
    b.moveHome(x - 1.2, g.forest.ground(x - 1.2, z), z);
    return i;
  }, P);
  let wentIn = false;
  let came = null;
  for (let i = 0; i < 90; i++) {
    const w = await hareAt();
    if (w.under) wentIn = true;
    if (wentIn && !came && w.under && w.y < P.g0 - 1) {
      came = w;
      await freeze();
      await page.evaluate(({ x, z, g0 }) => {
        const g = window.__tree;
        const b = g.forest.props[window.__hare].root.position;
        g.camera.position.set(b.x + 1.3, g0 - 1.45, z);
        g.camera.lookAt(b.x, b.y + 0.15, z);
      }, P);
      await wait(600);
      await shot('cu2-wild-hare-in');
    }
    if (wentIn && !w.under) break;
    await wait(500);
  }
  const end = await hareAt();
  console.log('wild hare', JSON.stringify({ wentIn, under: end.under }));
  if (!wentIn) problems.push('the wild hare never went down the hole');
  if (end.under) problems.push('the wild hare did not come back out');

  // 3. A wild moth visits a cave mouth near its home and hovers down inside.
  await freeze();
  const cave = await page.evaluate(() => {
    const g = window.__tree;
    const T = g.forest.creatureWorld.under.t;
    Object.assign(T, window.__T, { VisitChance: 1, VisitCheckSeconds: 1 });
    const m = g.limbs.caves.mouths()[0];
    if (!m) return null;
    const i = window.__moth;
    const moth = g.forest.interactables[i];
    if (!moth || !moth.isCreatureForm()) return { m, none: true };
    const b = g.forest.props[i];
    b.moveHome(m.x + 1.5, g.forest.ground(m.x + 1.5, m.z) + 1.2, m.z);
    return { m };
  });
  if (!cave) problems.push('no cave');
  else if (cave.none) problems.push('no glowmoth');
  else {
    let inside = null;
    for (let i = 0; i < 80 && !inside; i++) {
      await wait(500);
      const q = await page.evaluate(() => {
        const g = window.__tree;
        const b = g.forest.props[window.__moth];
        const p = b.root.position;
        return { y: +p.y.toFixed(2), g: +g.forest.ground(p.x, p.z).toFixed(2), visit: !!b.under.visit, air: g.limbs.walk.air(p.x, p.y, p.z) };
      });
      if (!q.air) problems.push(`moth in the dirt: ${JSON.stringify(q)}`);
      if (q.y < q.g - 0.4) inside = q;
    }
    console.log('moth', JSON.stringify(inside));
    if (!inside) problems.push('the moth never went down into the cave');
    else {
      // For the picture: wait until it hovers well down the mouth, then hold it still there.
      for (let i = 0; i < 40; i++) {
        const deep = await page.evaluate(() => {
          const g = window.__tree;
          const b = g.forest.props[window.__moth];
          const p = b.root.position;
          if (p.y > g.forest.ground(p.x, p.z) - 0.8) return false;
          b.update = () => {};
          return true;
        });
        if (deep) break;
        await wait(250);
      }
      const view = await page.evaluate(({ m }) => {
        const g = window.__tree;
        const w = g.limbs.walk;
        const p = g.forest.props[window.__moth].root.position;
        // Up the mouth's shaft it came down (open to the sky), a little off to the side, looking down at it.
        let best = null;
        for (const up of [0.9, 0.7, 0.5])
          for (let a = 0; a < 8 && !best; a++) {
            const x = p.x + 0.25 * Math.cos((a * Math.PI) / 4);
            const z = p.z + 0.25 * Math.sin((a * Math.PI) / 4);
            let open = true;
            for (let k = 0; k <= 12; k++) {
              const t = k / 12;
              if (!w.air(x + (p.x - x) * t, p.y + up * (1 - t), z + (p.z - z) * t)) open = false;
            }
            if (open) best = [x, p.y + up, z];
          }
        if (best) g.camera.position.set(...best);
        else g.camera.position.set(m.x - m.r * 1.1, g.forest.ground(m.x, m.z) + 2.4, m.z - m.r * 0.4);
        g.camera.lookAt(p.x, p.y, p.z);
        return { found: !!best, depth: +(g.forest.ground(p.x, p.z) - p.y).toFixed(2), visible: g.forest.props[window.__moth].root.visible };
      }, cave);
      console.log('moth view', JSON.stringify(view));
      if (!view.visible) problems.push('the moth down the cave mouth is not drawn');
      await wait(600);
      await shot('cu3-moth-cave');
    }
  }
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
  await shot('cu-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + [...new Set(problems)].slice(0, 20).join('\n'));
  process.exit(1);
}
console.log('OK');
