// Headless check (npm run build first): while the Spirit Servant's model downloads, her HUD row says
// "arriving N%" (only her glow shows); once loaded it shows her health again. The test server sends the
// .vrm slowly in chunks so the percentage can be seen climbing. Shots: tests/e2e/shots/sl*.png; exits 1 on a problem.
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
const CHUNKS = 40; // the model arrives in this many pieces…
const CHUNK_MS = 150; // …this far apart (about 6 s in all)
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(join(dist, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': body.length });
    if (extname(path) !== '.vrm') return res.end(body);
    const step = Math.ceil(body.length / CHUNKS);
    for (let at = 0; at < body.length; at += step) {
      res.write(body.subarray(at, at + step));
      await new Promise((r) => setTimeout(r, CHUNK_MS));
    }
    res.end();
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
const row = () => page.evaluate(() => document.querySelector('#spirit-open .res-value')?.textContent ?? '');

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(6000);
  await page.evaluate(() => window.__tree.summonSpirit());
  const seen = [];
  for (let k = 0; k < 120; k++) {
    await wait(250);
    const t = await row();
    if (!seen.includes(t)) seen.push(t);
    if (k === 12) await page.screenshot({ path: join(out, 'sl1-arriving.png') });
    if (await page.evaluate(() => window.__tree.spiritBody.loaded)) break;
  }
  await wait(800);
  const after = await row();
  await page.screenshot({ path: join(out, 'sl2-arrived.png') });
  const pcts = seen.map((t) => /arriving (\d+)%/.exec(t)?.[1]).filter(Boolean).map(Number);
  console.log(JSON.stringify({ seen: seen.slice(0, 6), count: seen.length, pcts: pcts.slice(0, 12), after }));
  if (pcts.length < 3) problems.push(`no climbing "arriving N%" while loading: ${JSON.stringify(seen)}`);
  if (pcts.some((p, i) => i > 0 && p < pcts[i - 1])) problems.push(`percentage went down: ${pcts}`);
  if (!/^Lv \d+ · \d+ \/ \d+$/.test(after)) problems.push(`row did not go back to health once loaded: "${after}"`);
} catch (e) {
  problems.push(`exception: ${e.message}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('spirit loading OK');
