// Look drag directions, measured on the real rendered camera (user 2026-12-12: "when I drag down it looks down, when I
// drag up it looks up, when I drag right it looks right, when I drag left it looks left. 10 times in a row"). For every
// camera (tree view, branch, root, vine, the spirit's body, a possessed creature) it runs 10 rounds of right / left /
// up / down one-finger drags and checks the camera's view moved toward its own screen-right / -left / -up / -down.
// Also checks an "Invert vertical look" saved under the old rule is reset. npm run build first. Writes
// tests/e2e/shots/ld-*.png; exits 1 on any problem.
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



const ROUNDS = 10;
const SETTINGS_KEY = 'tree-evolution.save.v1.settings';
const view = () =>
  page.evaluate(() => {
    const c = window.__tree.camera;
    c.updateMatrixWorld();
    const e = c.matrixWorld.elements;
    return { right: [e[0], e[1], e[2]], up: [e[4], e[5], e[6]], fwd: [-e[8], -e[9], -e[10]] };
  });
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
let cdp = null;
const drag = async (dx, dy) => {
  // A one-finger drag on the right half of the screen (the look area): CDP touch events.
  cdp ??= await context.newCDPSession(page);
  const x0 = 650 - dx / 2;
  const y0 = 205 - dy / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let k = 1; k <= 8; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * k) / 8, y: y0 + (dy * k) / 8 }] });
    await wait(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(450);
};
const DRAGS = [
  ['right', 90, 0, 'right', 1],
  ['left', -90, 0, 'right', -1],
  ['up', 0, -60, 'up', 1],
  ['down', 0, 60, 'up', -1],
];
const checkCamera = async (name, keep = null) => {
  let ok = 0;
  const bad = [];
  for (let round = 1; round <= ROUNDS; round++) {
    if (round === 1) console.log(`${name}: starting`);
    for (const [label, dx, dy, axis, sign] of DRAGS) {
      if (keep) await page.evaluate(keep);
      const a = await view();
      await drag(dx, dy);
      const b = await view();
      const moved = dot(sub(b.fwd, a.fwd), a[axis]) * sign;
      if (moved > 0.01) ok++;
      else bad.push(`round ${round} drag ${label}: view moved ${moved.toFixed(3)} toward screen-${label}`);
    }
  }
  console.log(`${name}: ${ok} / ${ROUNDS * DRAGS.length} drags looked the way the finger moved`);
  if (bad.length) problems.push(`${name}: ${bad.length} wrong drags, e.g. ${bad.slice(0, 3).join('; ')}`);
  await shot(`ld-${name}`);
};

try {
  // An "Invert vertical look" saved under the old rule (no lookVersion) is reset to off.
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ sensitivity: 1, invertY: true, quality: 'medium' })), SETTINGS_KEY);
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  console.log('loaded');
  const inv = await page.evaluate(() => window.__tree.rig.invertY);
  console.log(`old saved invert -> rig.invertY ${inv}`);
  if (inv !== false) problems.push('an Invert vertical look saved under the old rule was not reset');

  await page.evaluate(() => {
    const g = window.__tree;
    for (const o of g.forest.interactables) if (o.levelDef() && o.isCreatureForm()) { o.setLevel(1); o.heal(); }
  });
  await checkCamera('tree');
  for (const kind of ['branch', 'root', 'vine']) {
    const has = await page.evaluate((k) => {
      const L = window.__tree.limbs;
      const l = L.network.ofKind(k)[0] ?? (k === 'vine' ? L.network.addVine(L.ctx.space('vine')) : null);
      if (!l) return false;
      window.__tree.limbs.control(l);
      return true;
    }, kind);
    if (!has) {
      console.log(`${kind}: none at the start, skipped`);
      continue;
    }
    await wait(1500);
    await checkCamera(kind);
    await page.evaluate(() => window.__tree.limbs.exitControl());
    await wait(1200);
  }

  // The spirit's own body.
  await page.evaluate(() => window.__tree.beast.grant('spirit_servant'));
  let loaded = false;
  for (let i = 0; i < 60 && !loaded; i++) {
    const st = await page.evaluate(() => window.__tree.debugSpirit());
    loaded = !!st.loaded || !!st.failed;
    if (!loaded) await wait(1000);
  }
  await page.evaluate(() => {
    const g = window.__tree;
    g.spirit.setMode('guard');
    const tr = g.forest.sapling.trunk;
    g.spirit.x = tr[0] + 20;
    g.spirit.z = tr[2];
    g.spirit.goal = null;
    g.possession.startSpirit();
  });
  await wait(2500);
  await checkCamera('spirit');
  if (!(await page.evaluate(() => window.__tree.possession.steeringSpirit))) problems.push('the spirit run ended outside her body');
  await page.evaluate(() => window.__tree.possession.exit());
  await wait(1500);

  // A possessed creature.
  const pet = await page.evaluate(() => {
    const g = window.__tree;
    const it = g.forest.interactables.find((o) => o.id === 'animal_hare' && o.isAvailable());
    if (!it) return -1;
    g.bonds.restore({ [it.index]: { trust: 3, friendly: true } });
    g.beast.noteFriendly();
    g.beast.grant('possession');
    g.resources.restore({ Mana: g.resources.capacity('Mana') });
    g.interaction.select(it);
    return it.index;
  });
  if (pet < 0) problems.push('no hare to possess');
  else {
    await wait(900);
    await page.locator('#panel').getByText('Possess', { exact: true }).first().tap();
    await wait(1500);
    const st = await page.evaluate(() => window.__tree.debugPossession());
    if (st.kind !== 'possess') problems.push(`possess did not start: ${JSON.stringify(st)}`);
    else {
      await checkCamera('creature', () => window.__tree.resources.restore({ Mana: window.__tree.resources.capacity('Mana') }));
      const after = await page.evaluate(() => window.__tree.debugPossession());
      if (after.kind !== 'possess') problems.push(`the creature run ended outside the creature (${JSON.stringify(after)})`);
    }
  }
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('lookDirections OK');
