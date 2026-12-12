// Headless check of the "Entering <Area>" banner (npm run build first): steering the spirit into Old Jaw Mire
// shows "Entering / Old Jaw Mire" after Banner.EnterSeconds; the plain forest shows none; a quick return to
// the mire within Banner.RepeatSeconds shows none. Writes tests/e2e/shots/ab*.png; exits 1 on any problem.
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
const act = (id) => page.evaluate((i) => window.__tree.spiritLink.act(i), id);
// The control view reads the keyboard / joystick every frame: hold W to go forward.
const move = async (go) => (go ? page.keyboard.down('w') : page.keyboard.up('w'));
const banner = () => page.evaluate(() => ({ text: window.__tree.areaBanner.text, opacity: Number(getComputedStyle(document.querySelector('#area-banner')).opacity) }));
// Puts her (own body) at (x, z) of the open world and hands control to the player.
const putSpirit = (x, z) => page.evaluate(({ x, z }) => {
  const g = window.__tree;
  const s = g.spirit;
  if (!s.summoned) g.beast.grant('spirit_servant');
  s.x = x;
  s.z = z;
  s.goal = null;
  if (!g.possession.steeringSpirit) g.possession.startSpirit();
  return g.forest.areaAt(x, z);
}, { x, z });

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  const b0 = await banner();
  if (b0.text || b0.opacity > 0.01) problems.push(`banner in the clearing: ${JSON.stringify(b0)}`);
  const mire = await page.evaluate(() => window.__tree.forest.areas.find((a) => a.t.Id === 'mire').t.Centre);
  const at = await putSpirit(mire[0], mire[1]);
  if (at !== 'mire') problems.push(`mire centre reads as ${at}`);
  await wait(300);
  if ((await banner()).text) problems.push('banner before EnterSeconds');
  // Headless frames are slow (and real dt is clamped), so poll rather than trust wall time.
  let b1 = await banner();
  for (let i = 0; i < 40 && !(b1.text && b1.opacity > 0.5); i++) {
    await wait(250);
    b1 = await banner();
  }
  if (b1.text !== 'Old Jaw Mire' || !(b1.opacity > 0.5)) problems.push(`mire banner: ${JSON.stringify(b1)}`);
  if (!/ENTERING/i.test(await page.locator('#area-banner').innerText())) problems.push('no "Entering" line');
  await shot('ab1-entering-mire');
  let b2 = await banner();
  for (let i = 0; i < 60 && b2.text; i++) {
    await wait(250);
    b2 = await banner();
  }
  if (b2.text || b2.opacity > 0.01) problems.push(`banner did not fade: ${JSON.stringify(b2)}`);
  // The plain forest: no banner; back to the mire soon after: none (RepeatSeconds).
  const plain = await putSpirit(300, 300);
  if (plain !== null) problems.push(`(300, 300) is in ${plain}, expected the plain forest`);
  await wait(8000);
  if ((await banner()).text) problems.push('banner in the plain forest');
  await putSpirit(mire[0], mire[1]);
  await wait(8000);
  if ((await banner()).text) problems.push('mire announced again within RepeatSeconds');
  await shot('ab2-no-repeat');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('area banner e2e OK');
