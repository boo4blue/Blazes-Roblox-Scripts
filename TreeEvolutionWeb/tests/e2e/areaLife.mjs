// Headless check of the open world's area animals and bosses (npm run build first): a new game has a
// reigning boss in every area with 1–40 followers above whom it stands (level), its wild animals are out,
// and every model renders. Shots: al0a..al0g (each animal beside its boss, where the boss lives), al1..al7 (each area's boss among its followers). Writes tests/e2e/shots/al*.png; exits 1 on any problem.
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

// Renders one frame from `from` looking at `to` (the game loop is stopped first), props culled for that camera.
const view = (from, to) =>
  page.evaluate(({ from, to }) => {
    const g = window.__tree;
    g.gfx.renderer.setAnimationLoop(null);
    g.scene.fog.far = 2000;
    const cam = g.camera.clone();
    cam.far = 2500;
    cam.position.set(...from);
    cam.lookAt(...to);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    g.forest.terrain.update(cam.position.x, cam.position.z, Infinity);
    g.forest.trees.update(cam.position.x, cam.position.z, true);
    g.forest.decor.update(cam.position.x, cam.position.z, true);
    g.forest.updateView(cam);
    g.gfx.render(g.scene, cam);
  }, { from, to });

try {
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.getByText('Tap to start').waitFor({ timeout: 60000 });
  await page.touchscreen.tap(400, 300);
  await wait(4000);

  const report = await page.evaluate(() => {
    const g = window.__tree;
    const b = g.areaBosses;
    return g.forest.population.groups.map((grp) => {
      const id = grp.area.t.Id;
      const boss = b.reigning(id);
      const fol = boss ? b.following(boss.it) : [];
      const h = boss?.creature.root.position;
      return {
        id,
        kind: grp.kind.Id,
        boss: boss && { index: boss.it.index, name: boss.it.definition.DisplayName, level: boss.it.getLevel(), hp: boss.it.maxHealth(), at: [h.x, h.y, h.z], strength: b.followersOf(boss.it) },
        followers: fol.length,
        followerLevels: fol.map((f) => f.getLevel()),
        followerHp: fol.length ? fol[0].maxHealth() : 0,
        dry: !!h && !g.forest.water.near(h.x, h.z, 0) && fol.every((f) => !g.forest.water.near(f.origin()[0], f.origin()[2], 0)),
        wild: grp.wild.filter((s) => s.it.isAvailable() && s.it.isCreatureForm()).length,
        inArea: fol.every((f) => {
          const [x, , z] = f.origin();
          return g.forest.areaAt(x, z) === id || Math.hypot(x - grp.area.cx, z - grp.area.cz) < Math.max(grp.area.rx, grp.area.rz);
        }),
      };
    });
  });
  for (const r of report) {
    console.log(JSON.stringify({ ...r, followerLevels: undefined, maxFollowerLevel: Math.max(...r.followerLevels) }));
    if (!r.boss) {
      problems.push(`${r.id}: no reigning boss`);
      continue;
    }
    if (!(r.followers >= 1 && r.followers <= 40)) problems.push(`${r.id}: ${r.followers} followers`);
    if (r.boss.strength !== r.followers) problems.push(`${r.id}: boss rose with ${r.boss.strength} but leads ${r.followers}`);
    if (!(r.boss.level > Math.max(...r.followerLevels))) problems.push(`${r.id}: boss Lv ${r.boss.level} not above its followers`);
    if (!(r.boss.hp > r.followerHp)) problems.push(`${r.id}: boss health ${r.boss.hp} not above a follower's ${r.followerHp}`);
    if (r.wild !== 6) problems.push(`${r.id}: ${r.wild} wild animals out`);
    if (!r.dry) problems.push(`${r.id}: the boss or a follower stands in water`);
    if (!r.inArea) problems.push(`${r.id}: a follower stands outside its area`);
  }

  // Close-ups where each boss lives: one of its kind's animals (left) beside it, both turned toward the camera.
  const kinds = await page.evaluate(() => window.__tree.forest.population.groups.map((g) => g.kind.Id));
  if (kinds.length !== 7) problems.push(`${kinds.length} kinds`);
  for (const [i, id] of kinds.entries()) {
    const cam = await page.evaluate((i) => {
      const g = window.__tree;
      const grp = g.forest.population.groups[i];
      const k = grp.kind;
      const fly = k.Gait === 'fly';
      const b = g.areaBosses.reigning(grp.area.t.Id).creature;
      const a = grp.wild[0].creature;
      const B = b.root.position.clone();
      const s = k.BossSize;
      // Camera on the downhill side of the boss, looking back at it.
      let best = 0;
      let bestY = Infinity;
      for (let j = 0; j < 8; j++) {
        const t = (j / 8) * Math.PI * 2;
        const y = g.forest.ground(B.x + Math.cos(t) * s * 3, B.z + Math.sin(t) * s * 3);
        if (y < bestY) [best, bestY] = [t, y];
      }
      const dx = Math.cos(best);
      const dz = Math.sin(best);
      const side = [-dz, dx];
      const gb = g.forest.ground(B.x, B.z);
      const by = gb + (fly ? s * 0.8 : 0);
      b.moveHome(B.x, by, B.z);
      const ax = B.x + side[0] * s * 1.1 + dx * s * 0.6;
      const az = B.z + side[1] * s * 1.1 + dz * s * 0.6;
      a.moveHome(ax, g.forest.ground(ax, az) + (fly ? s * 0.6 : 0), az);
      const face = Math.atan2(dz, dx) + 0.7; // heading toward the camera, a little turned
      for (const c of [a, b]) {
        c.root.rotation.set(0, -face, 0);
        c.root.updateMatrixWorld(true);
      }
      const d = s * 3.4;
      return { from: [B.x + dx * d, gb + s * 1.3 + (fly ? s * 0.8 : 0), B.z + dz * d], to: [B.x + side[0] * s * 0.5, by + s * 0.4, B.z + side[1] * s * 0.5] };
    }, i);
    await view(cam.from, cam.to);
    await wait(150);
    await shot(`al0${String.fromCharCode(97 + i)}-${id}`);
  }

  // Each area's boss among its followers, seen from a few boss sizes away.
  for (const [i, r] of report.entries()) {
    if (!r.boss) continue;
    const [x, y, z] = r.boss.at;
    const d = 16;
    await view([x - d, y + 7, z - d * 0.6], [x, y + 1, z]);
    await wait(150);
    await shot(`al${i + 1}-${r.kind}-boss`);
  }
} catch (e) {
  problems.push(`exception: ${e.message}`);
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('area life OK');
