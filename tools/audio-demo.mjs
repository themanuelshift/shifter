import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'fs';
const port = process.env.PORT ?? 5181;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(`http://localhost:${port}/tools/audio-demo.html`);
await page.waitForFunction(() => window.ready);
mkdirSync('media', { recursive: true });
await page.evaluate(([r, vp, nn]) => { window.recorded = r; window.voicePitch = vp; window.noNorm = nn; }, [!!process.env.RECORDED, +(process.env.PITCH ?? 1.3), !!process.env.NONORM]);
await page.evaluate(v => { window.vehicle = v; }, process.env.VEHICLE ?? 'engine');
for (const p of (process.env.PACKS ?? 'kid,small,big').split(',')) {
  const b64 = await page.evaluate(p => window.renderPack(p), p);
  writeFileSync(`media/sound-${p}${process.env.RECORDED ? '-rec' : ''}${process.env.TAG ?? ''}.wav`, Buffer.from(b64, 'base64'));
  console.log('wrote', p);
}
console.log('errors', errs);
await browser.close();
