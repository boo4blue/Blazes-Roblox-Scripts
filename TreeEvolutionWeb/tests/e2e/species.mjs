// Headless check of Advanced Tree Evolution (npm run build first): Tier 1 breakthrough opens the species
// pick on the Evolution tab, a pick spends materials and changes stats, it survives a reload, rebirth clears it.
// Writes tests/e2e/shots/sp*.png; exits 1 on any problem.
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
const start = async (p) => {
  await p.getByText('Tap to start').waitFor({ timeout: 60000 });
  await p.touchscreen.tap(400, 300);
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.__tree.debugQuestPopupClear());
};
const url = `http://127.0.0.1:${server.address().port}/`;

try {
  await page.goto(url);
  await start(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await start(page);
  await page.evaluate(() => {
    const t = window.__tree;
    t.evolution.add(100, 'quest');
    t.debugQuestEvent({ type: 'absorb', resource: 'Mana', amount: 60 }); // reveals the Spirit path
    for (let i = 0; i < 2; i++) t.debugQuestEvent({ type: 'kill', target: 'animal_glowmoth', by: 'tree', level: 1 }); // 2 Spirit Cores
  });
  await wait(4000); // toasts
  let sp = await page.evaluate(() => window.__tree.debugSpecies());
  console.log(`before: ${JSON.stringify(sp)}`);
  if (!sp.revealed.includes('spirit') || sp.materials.amounts.SpiritCore !== 2) problems.push(`reveal / drops wrong: ${JSON.stringify(sp)}`);
  const manaBefore = sp.manaRegen;

  await tapSel('#clock');
  await wait(600);
  await tapSel('#status [data-tab="evolution"]');
  await wait(500);
  await shot('sp1-evolution-summary');
  const summary = await page.locator('#evolution-summary').innerText();
  if (!/None yet/.test(summary) || !(await page.locator('#open-evolution').isVisible())) problems.push(`Evolution summary wrong: ${summary}`);
  await tapSel('#status [data-tab="status"]');
  await wait(400);
  await tapSel('#breakthrough');
  await wait(800);
  sp = await page.evaluate(() => window.__tree.debugSpecies());
  if (!sp.pending) problems.push('no species pick open after the Tier 1 breakthrough');
  if (!(await page.locator('#evo-screen.open #evolution-tab').isVisible())) problems.push('breakthrough did not open the evolution screen');
  if (await page.locator('#status.open').count()) problems.push('Tree Status still open under the evolution screen');
  for (const id of ['spiritleaf', 'thornfang', 'worldroot', 'lifebloom', 'hollowheart', 'stormbark'])
    if ((await page.locator(`#evolution-tab [data-species="${id}"]`).count()) === 0) problems.push(`no option row for ${id}`);
  if ((await page.locator('#evolution-tab [data-species="hollowheart"] .st-buy').count()) !== 0) problems.push('a locked path has an Evolve button');
  const rowText = await page.locator('#evolution-tab [data-species="thornfang"]').innerText();
  if (!/Skill — Thorn Barrage/.test(rowText) || !/Beast Cores \+1 per Tier 1\+ kill/.test(rowText)) problems.push(`Thornfang row lacks its skill / perk: ${rowText}`);
  await shot('sp2-pick-open');
  await page.locator('#evolution-tab [data-species="lifebloom"]').scrollIntoViewIfNeeded();
  await shot('sp3-pick-more');

  await page.locator('#evolution-tab [data-species="spiritleaf"]').scrollIntoViewIfNeeded();
  await tapSel('#evolution-tab [data-species="spiritleaf"] .st-buy');
  await wait(800);
  sp = await page.evaluate(() => window.__tree.debugSpecies());
  console.log(`after pick: ${JSON.stringify(sp)}`);
  if (sp.picks.join() !== 'spiritleaf' || sp.pending) problems.push(`pick failed: ${JSON.stringify(sp)}`);
  if (sp.materials.amounts.SpiritCore) problems.push('Spirit Cores not spent');
  if (!(sp.manaRegen > manaBefore * 1.5)) problems.push(`Mana regen did not rise: ${manaBefore} -> ${sp.manaRegen}`);
  if (await page.locator('#evo-screen.open').count()) problems.push('Evolve did not close the evolution screen');
  await wait(600);
  if (await page.locator('#cinematic-skip').isVisible()) await tapSel('#cinematic-skip');
  await wait(600);
  await tapSel('#clock');
  await wait(500);
  await tapSel('#status [data-tab="evolution"]');
  await wait(300);
  await tapSel('#open-evolution');
  await wait(800);
  await page.locator('#evolution-tab').evaluate((e) => (e.scrollTop = 0));
  await wait(300);
  await shot('sp4-species-chosen');
  await page.locator('#evolution-tab [data-path="spirit"]').scrollIntoViewIfNeeded();
  await shot('sp5-path-map');
  await page.locator('#evolution-tab [data-material="AbyssalFragment"]').scrollIntoViewIfNeeded();
  await shot('sp6-materials');
  await tapSel('button[aria-label="Close evolution"]');
  await wait(500);
  await tapSel('#clock');
  await wait(500);
  await shot('sp7-status');
  const race = await page.locator('#status').innerText();
  if (!/Spiritleaf Tree/.test(race)) problems.push('Status tab does not show the species');
  await tapSel('button[aria-label="Close status"]');
  await wait(800);
  // Species skill on the skill bar (no hurt friend nearby: greyed with the reason).
  const btn = page.locator('#skillbar [data-skill="spirit_pulse"]');
  if (!(await btn.isVisible())) problems.push('Spirit Pulse is not on the skill bar');
  else {
    const txt = await btn.innerText();
    console.log(`skill button: ${txt.replace(/\n/g, ' | ')}`);
    if (!/Spirit Pulse/.test(txt) || !/Nobody hurt in 14 m/.test(txt)) problems.push(`Spirit Pulse button text wrong: ${txt}`);
  }
  await shot('sp8-skillbar');
  // Live fire: a hurt friend next to the trunk, then Spirit Pulse. Placed and cast in the same JS tick (the
  // handler the button calls): a hare in mid-hop would overwrite a moved position on the next frame.
  const before = await page.evaluate(() => {
    const t = window.__tree;
    const f = t.forest;
    const i = f.interactables.findIndex((x) => x.isCreatureForm() && x.isAvailable());
    const it = f.interactables[i];
    t.bonds.addTrust(it, 99);
    it.applyDamage(it.maxHealth() * 0.6, true);
    t.resources.add('Mana', 50);
    window.__friend = it;
    const hp = it.getHealth();
    const tr = f.sapling.trunk;
    f.props[i].restoreCreature({ x: tr[0] + 3, y: f.ground(tr[0] + 3, tr[2]), z: tr[2], heading: 0 });
    t.useSkill('spirit_pulse');
    // Read at once: a wild creature may attack the friend by the trunk a moment later.
    const toast = document.body.innerText.match(/Spirit Pulse: [^\n]*/)?.[0] ?? '';
    return { hp, max: it.maxHealth(), after: it.getHealth(), toast };
  });
  const after = { hp: before.after, toast: before.toast };
  console.log(`spirit pulse: ${JSON.stringify(before)}`);
  if (!(after.hp > before.hp + 1e-6)) problems.push(`Spirit Pulse did not heal the friend: ${before.hp} -> ${after.hp}`);
  if (!/healed 1 friend 40%/.test(after.toast)) problems.push(`Spirit Pulse toast wrong: ${after.toast}`);
  await wait(300);
  await shot('sp9-spirit-pulse');
  await page.evaluate(() => window.__tree.saveNow());
  await page.close(); // no autosave from here on

  const p2 = await context.newPage();
  p2.on('console', (m) => {
    if (/GL Driver Message .*ReadPixels/.test(m.text())) return;
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`reload ${m.type()}: ${m.text()}`);
  });
  await p2.goto(url);
  await start(p2);
  const back = await p2.evaluate(() => window.__tree.debugSpecies());
  console.log(`after reload: ${JSON.stringify(back)}`);
  if (back.picks.join() !== 'spiritleaf' || Math.abs(back.manaRegen - sp.manaRegen) > 1e-9) problems.push(`reload lost the species: ${JSON.stringify(back)}`);

  const tap2 = async (sel) => {
    const b = await p2.locator(sel).first().boundingBox();
    if (!b) throw new Error(`not visible: ${sel}`);
    await p2.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  };
  await tap2('#clock');
  await p2.waitForTimeout(500);
  await tap2('#rebirth-open');
  await p2.waitForTimeout(500);
  await tap2('#rebirth [data-option="0"] .st-buy');
  await p2.waitForTimeout(400);
  await Promise.all([p2.waitForEvent('load'), tap2('#rebirth-confirm')]);
  await start(p2);
  const reborn = await p2.evaluate(() => window.__tree.debugSpecies());
  console.log(`after rebirth: ${JSON.stringify(reborn)}`);
  if (reborn.picks.length || Object.keys(reborn.materials.amounts).length || Object.keys(reborn.record).length) problems.push(`rebirth kept evolution state: ${JSON.stringify(reborn)}`);
  await p2.close();
} catch (e) {
  problems.push(`exception: ${e.message}`);
  await shot('sp-fail').catch(() => {});
}
await browser.close();
server.close();
if (problems.length) {
  console.log('PROBLEMS:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('species e2e OK');
