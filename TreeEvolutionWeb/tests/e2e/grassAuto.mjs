// Auto quality thins the grass first (GrassField.thinForSpeed): the headless browser is always slow, so without
// holdQuality the first low-frame-rate step must be "grass -> NN%" (not bloom), and the saved setting stays 100%.
// npm run build first. Writes tests/e2e/shots/grass-auto.png; exits 1 on any problem.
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
const steps = []; // "[quality] …" lines in order
page.on('console', (m) => {
  if (m.text().startsWith('[quality]')) steps.push(m.text());
  if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
  if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`saved ${name}.png`);
};

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  for (let i = 0; i < 40 && !steps.some((s) => /grass ->/.test(s)); i++) await wait(1000);
  const st = await page.evaluate(() => ({ amount: window.__tree.forest.grass.amount, effective: window.__tree.forest.grass.effectiveAmount }));
  console.log('quality steps:', JSON.stringify(steps), 'grass', JSON.stringify(st));
  if (!steps.length) problems.push('auto quality never stepped down (headless browser too fast?)');
  else if (!/grass -> \d+%/.test(steps[0])) problems.push(`first auto-quality step was not the grass: ${steps[0]}`);
  if (!(st.effective < 1)) problems.push('grass was not thinned');
  if (st.amount !== 1) problems.push(`the saved grass setting changed: ${st.amount}`);
  await shot('grass-auto');
} catch (e) {
  problems.push(`exception: ${e.stack ?? e}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('grass auto-thin OK');
