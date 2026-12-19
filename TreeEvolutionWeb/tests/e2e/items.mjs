// Phase B: the human's hand slots, bag, item menus and HUD Vision. Starts as a man, opens the bag, drags the glasses
// into a hand slot, puts them on, looks at / taps a hare (side menu, tabs, Throw Stone, minimize to an arrow),
// drops and picks up the glasses, talks to the villager, and checks a reload keeps it all. npm run build first.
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

const G = (f, arg) => page.evaluate(f, arg);
const I = () => G(() => window.__tree.debugItems());
const P = () => G(() => window.__tree.debugPlayer());
const centreOf = async (sel) => {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) throw new Error(`not visible: ${sel}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** Drags with a mouse pointer (pointer events) from one element to another. */
const drag = async (fromSel, toSel) => {
  const a = await centreOf(fromSel);
  const b = await centreOf(toSel);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / 8, a.y + ((b.y - a.y) * i) / 8);
  await page.mouse.up();
};

try {
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await tapSel('#main-menu [data-choice="male"]');
  for (let i = 0; i < 120 && !(await P()).loaded; i++) await wait(500);
  await wait(800);

  // 1. The hand bar: worn slot, 4 hand slots, Bag. The glasses start in the bag.
  let it = await I();
  console.log(`start: ${JSON.stringify(it)}`);
  if (!it.bar || it.hand.length !== 4 || it.bag.length !== 20 || it.bag[0] !== 'hud_vision' || it.worn) problems.push(`start items: ${JSON.stringify(it)}`);
  await shot('b1-hand-bar');

  // 2. Bag opens; drag the glasses into hand slot 2.
  await tapSel('#bag-open');
  await wait(300);
  if (!(await I()).bagOpen) problems.push('bag did not open');
  await shot('b2-bag');
  await drag('[data-slot="bag:0"]', '[data-slot="hand:1"]');
  await wait(300);
  it = await I();
  if (it.hand[1] !== 'hud_vision' || it.selected !== 1 || it.bag[0]) problems.push(`drag to hand: ${JSON.stringify(it)}`);

  // 3. Tap the selected slot: the item menu; Put On.
  await tapSel('[data-slot="hand:1"]');
  await wait(300);
  if (!(await I()).itemMenu) problems.push('item menu did not open');
  await shot('b3-item-menu');
  await tapSel('#item-menu [data-item-action="wear"]');
  await wait(300);
  it = await I();
  if (it.worn !== 'hud_vision' || it.hand[1]) problems.push(`put on: ${JSON.stringify(it)}`);
  await tapSel('#bag .bag-close');
  await wait(200);

  // 4. A hare 5 m ahead: looking at it opens its menu.
  const hareIndex = await G(() => {
    const g = window.__tree;
    const p = g.debugPlayer();
    g.placeSpawn('animal_hare', 10, p.x + Math.cos(p.heading) * 5, p.z + Math.sin(p.heading) * 5);
    let best = null;
    let bd = 1e9;
    for (const c of g.forest.interactables) {
      if (!c.isCreatureForm() || !c.isAvailable()) continue;
      const [x, , z] = c.focusPoint();
      const d = Math.hypot(x - p.x - Math.cos(p.heading) * 5, z - p.z - Math.sin(p.heading) * 5);
      if (d < bd) (bd = d), (best = c.index);
    }
    for (const c of g.forest.interactables) if (c.isCreatureForm() && c.isAvailable()) g.debugStun(c, 600); // hold still for the test
    return best;
  });
  for (let i = 0; i < 30 && !(await I()).vision.target; i++) await wait(500); // software GL: a few frames per second
  it = await I();
  console.log(`after looking: ${JSON.stringify(it.vision)} menu ${it.menu}`);
  if (!it.vision.target || !it.menu) {
    problems.push(`looking did not open a menu: ${JSON.stringify(it.vision)}`);
    console.log('look state', JSON.stringify(await G(() => { const g = window.__tree; const st = g.playerVision.state; const r = g.canvas.getBoundingClientRect(); const c0 = g.clock.worldTime; let err = ''; try { g.updatePlayerItems(0.1, 0); } catch (e) { err = String(e.stack || e); } return { err, lk: st.lookKey, lt: String(st.lookTime), looked: g.playerVision.lookedAt(g.camera, r.width, r.height), worn: g.playerItems.inv.worn, clock: c0, steering: g.possession.steeringHuman }; })));
    await wait(1000);
    console.log('clock later', await G(() => window.__tree.clock.worldTime));
  }
  await shot('b4-vision-look');

  // 5. Tap the hare: its menu (by tap). Actions tab: Throw Stone hurts it.
  const sp = await G((i) => window.__tree.debugScreenOf('creature', i), hareIndex);
  if (!sp) problems.push('hare not on screen');
  else {
    await page.touchscreen.tap(sp.x, sp.y - 10);
    await wait(400);
    it = await I();
    if (it.vision.target?.index !== hareIndex || !it.vision.byTap) problems.push(`tap did not open the hare: ${JSON.stringify(it.vision)}`);
  }
  await tapSel('#vision-menu [data-tab="actions"]');
  await wait(400);
  await shot('b5-vision-actions');
  const hp = () => G((i) => window.__tree.forest.interactables.find((c) => c.index === i)?.getHealth() ?? -1, hareIndex);
  const hp0 = await hp();
  await tapSel('#vision-menu [data-vision-action="skill:throw_stone"]');
  await wait(600);
  const hp1 = await hp();
  console.log(`hare health ${hp0} -> ${hp1}`);
  if (!(hp1 < hp0)) problems.push(`Throw Stone did not hurt the hare (${hp0} -> ${hp1})`);

  // 6. Minimize -> arrow; arrow -> menu; × closes.
  await tapSel('#vision-min');
  await wait(300);
  it = await I();
  if (it.menu || !it.arrow || !it.vision.minimized) problems.push(`minimize: ${JSON.stringify(it)}`);
  await shot('b6-vision-minimized');
  await tapSel('#vision-arrow');
  await wait(300);
  it = await I();
  if (!it.menu || it.arrow) problems.push('arrow did not bring the menu back');
  await tapSel('#vision-close');
  await wait(300);
  if ((await I()).vision.target) problems.push('× did not close the menu');
  await G(() => {
    const g = window.__tree;
    for (const c of g.forest.interactables) if (c.isCreatureForm() && c.isAvailable() && c.definition?.Id === 'animal_hare') c.applyDamage(1e6, true);
  });

  // 7. Drop the worn glasses; Pick Up shows; picking up puts them in your hand.
  await tapSel('[data-slot="worn:0"]');
  await wait(300);
  await tapSel('#item-menu [data-item-action="drop"]');
  await wait(500);
  it = await I();
  if (it.worn || it.world.length !== 1 || it.nearby !== 'hud_vision') problems.push(`drop: ${JSON.stringify(it)}`);
  await shot('b7-dropped');
  await tapSel('#possess [data-action="item:pickup"]');
  await wait(400);
  it = await I();
  if (it.world.length !== 0 || it.hand[it.selected] !== 'hud_vision') problems.push(`pick up: ${JSON.stringify(it)}`);
  // drag from the hand onto the worn slot = put on
  await drag(`[data-slot="hand:${it.selected}"]`, '[data-slot="worn:0"]');
  await wait(300);
  if ((await I()).worn !== 'hud_vision') problems.push('drag onto the worn slot did not put them on');

  // 8. The villager: tap them, Talk tab, talk.
  await G(() => {
    const g = window.__tree;
    g.human.callNow();
    const p = g.debugPlayer();
    const c = g.human.character;
    c.x = p.x + Math.cos(p.heading) * 3;
    c.z = p.z + Math.sin(p.heading) * 3;
    c.goal = null;
    g.human.arrival.phase = 'waiting';
  });
  await wait(1500);
  const vp = await G(() => window.__tree.debugScreenOf('villager'));
  console.log('villager diag', JSON.stringify(vp), JSON.stringify(await G(() => { const g = window.__tree; const c = g.human.character; const p = g.debugPlayer(); return { present: c.present, d: Math.hypot(c.x - p.x, c.z - p.z), phase: g.human.arrival.phase }; })));
  if (!vp) problems.push('villager not on screen');
  else {
    await page.touchscreen.tap(vp.x, vp.y + 15);
    await wait(400);
    it = await I();
    if (it.vision.target?.kind !== 'villager') problems.push(`tap did not open the villager: ${JSON.stringify(it.vision)}`);
    const fps = await G(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; f(); }));
    for (let i = 0; i < 30 && !(await I()).menu; i++) await wait(500);
    it = await I();
    console.log('villager state fps', fps, JSON.stringify(it.vision), it.menu);
    await shot('b8a-villager');
    await shot('b8a-villager');
    await tapSel('#vision-menu [data-tab="talk"]');
    await wait(300);
    await tapSel('#vision-menu [data-vision-action="talk:next"]');
    await wait(400);
    const note = await page.locator('#vision-menu .vm-note').textContent();
    console.log(`talk: ${note}`);
    if (!/“/.test(note ?? '')) problems.push(`no talk line: ${note}`);
    await shot('b8-villager-talk');
  }

  // 9. Reload keeps the items.
  await G(() => window.__tree.saveNow());
  await page.reload();
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(2500);
  it = await I();
  console.log(`after reload: worn ${it.worn} bar ${it.bar}`);
  if (it.worn !== 'hud_vision' || !it.bar) problems.push(`reload lost items: ${JSON.stringify(it)}`);
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('items OK');
