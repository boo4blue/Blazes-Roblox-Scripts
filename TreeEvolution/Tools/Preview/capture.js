// Renders viewer.html views headlessly and saves PNGs.
// Usage: node capture.js <servedDirUrl> <outDir>   (viewer.html, *.bin and node_modules/three served there)
const { chromium } = require('playwright');

const shots = [
  ['eye_north', 'file=scene.bin&view=eye&yaw=0&pitch=-10'],
  ['eye_east', 'file=scene.bin&view=eye&yaw=90&pitch=-10'],
  ['eye_south', 'file=scene.bin&view=eye&yaw=180&pitch=-10'],
  ['eye_west', 'file=scene.bin&view=eye&yaw=270&pitch=-10'],
  ['eye_down', 'file=scene.bin&view=eye&yaw=40&pitch=-55'],
  ['canopy', 'file=scene.bin&view=canopy&yaw=30&pitch=-25'],
  ['overview', 'file=scene.bin&view=overview&yaw=35'],
  ['lineup', 'file=lineup.bin&view=lineup'],
];

(async () => {
  const [base, out] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 600 }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  for (const [name, query] of shots) {
    await page.goto(`${base}/viewer.html?${query}`);
    await page.waitForFunction(() => document.title.startsWith('done'), null, { timeout: 180000 });
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(name, await page.title());
  }
  await browser.close();
})();
