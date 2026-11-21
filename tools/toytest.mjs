// usage: node tools/_toytest.mjs <levelIndex> <seconds> [carveJsFile] [shotName]
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
const [idx, secs = '30', carve, shot] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', e => errs.push(String(e.stack ?? e).slice(0, 400)));
await page.goto('http://localhost:5181/'); await page.waitForTimeout(1500);
await page.evaluate(i => window.__shifter.startLevel(i), +idx); await page.waitForTimeout(1200);
if (carve && carve !== '-') console.log('carve:', JSON.stringify(await page.evaluate(readFileSync(carve, 'utf8'))));
await page.waitForTimeout(400);
await page.evaluate(() => { const T = window.__shifter.toy(); const o = T.update.bind(T); window.__last = ''; T.update = dt => { const r = o(dt); if (r !== 'running' && !window.__last) window.__last = r + ': ' + (r === 'fail' ? T.failMsg : T.winMsg); return r; }; window.__shifter.test(); });
const t0 = Date.now(); let shotDone = false;
while ((Date.now() - t0) / 1000 < +secs) {
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => window.__last);
  if (shot && !shotDone && (Date.now() - t0) > 2500) { await page.screenshot({ path: `tools/shots/${shot}.png` }); shotDone = true; }
  if (r) { console.log('RESULT after', ((Date.now() - t0) / 1000).toFixed(1), 's:', r.replace(/<[^>]+>/g, ' ')); break; }
}
if (!(await page.evaluate(() => window.__last))) console.log('no result in', secs, 's');
console.log('errors', errs.slice(0, 3));
await browser.close();
