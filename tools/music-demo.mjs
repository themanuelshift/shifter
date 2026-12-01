// Renders the music offline through headless Edge: media/music-<stage>.wav (20 s; the "working hard" layer comes in at 10 s).
// PORT=5183 node tools/music-demo.mjs            → kid, teenage, adult, switch
// STAGES=adult SOLO=1 node tools/music-demo.mjs  → per-part RMS table for balancing
// STAGES=JET LEN=40 node tools/music-demo.mjs    → any track by its TrackDef name, even one no tier plays yet (PARTS=15 with SOLO)
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'fs';
const port = process.env.PORT ?? 5183;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => m.type() === 'warning' && errs.push(m.text()));
await page.goto(`http://localhost:${port}/tools/music-demo.html`);
await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500); await page.waitForFunction(() => window.ready);
mkdirSync('media', { recursive: true });
for (const st of (process.env.STAGES ?? 'kid,teenage,adult,switch').split(',')) {
  if (process.env.SOLO) {
    for (let i = 0; i < (+process.env.PARTS || 12); i++) {
      const r = await page.evaluate(([st, i]) => window.renderTrack(st, { solo: i, statsOnly: true, len: 40, hypeAt: 0 }), [st, i]);
      console.log(st, 'part', i, 'rms', r.rms.toFixed(4), 'peak', r.peak.toFixed(3));
    }
    continue;
  }
  const r = await page.evaluate(([st, len, hype]) => window.renderTrack(st, { len: len || (st === 'switch' ? 18 : 20), hypeAt: st === 'switch' ? 99 : (hype || 10) }), [st, +(process.env.LEN ?? 0), +(process.env.HYPE ?? 0)]);
  writeFileSync(`media/music-${st}.wav`, Buffer.from(r.b64, 'base64'));
  console.log('wrote', st, 'raw rms', r.rms.toFixed(4), 'peak', r.peak.toFixed(3));
}
console.log('errors', errs);
await browser.close();
