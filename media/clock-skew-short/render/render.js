// Renders scene.html frame-by-frame to PNGs with headless Chromium.
// usage: node render.js <outDir> [all | 0,45,70 | 60-119]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const outDir = path.resolve(process.argv[2] || 'frames');
  const spec = process.argv[3] || 'all';
  fs.mkdirSync(outDir, { recursive: true });
  let frames = [];
  if (spec === 'all') frames = [...Array(180).keys()];
  else for (const part of spec.split(',')) {
    const [a, b] = part.split('-').map(Number);
    if (b === undefined) frames.push(a); else for (let i = a; i <= b; i++) frames.push(i);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  page.on('console', m => console.log('[page]', m.text()));
  page.on('pageerror', e => { console.error('[pageerror]', e.message); process.exitCode = 1; });
  await page.goto('file://' + path.join(__dirname, 'scene.html'));
  await page.evaluate(() => window.READY);
  const t0 = Date.now();
  for (const i of frames) {
    const url = await page.evaluate(n => window.renderFrame(n), i);
    fs.writeFileSync(path.join(outDir, `f_${String(i).padStart(4, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
    if (frames.length < 20 || i % 15 === 0) console.log(`frame ${i} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
  await browser.close();
})();
