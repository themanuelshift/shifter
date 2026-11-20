// node tools/models-shot.mjs [port] — screenshots of every machine in every tier into tools/shots/models_*.png
import { chromium } from 'playwright-core';
const port = process.argv[2] ?? '5182';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const tiers = ['Sandbox', 'Backyard', 'Job Site'];
const kinds = (process.argv[3] ?? '').split(',').filter(Boolean);
const extra = process.argv[4] ? '&' + process.argv[4] : '';
for (const tier of tiers) {
  const slug = tier.toLowerCase().replace(' ', '');
  const jobs = kinds.length ? kinds.map(k => [`kind=${k}`, `models_${slug}_${k}`]) : [['', `models_${slug}`], ['tip=1', `models_${slug}_work`]];
  for (const [qs, name] of jobs) {
    const page = await browser.newPage({ viewport: kinds.length ? { width: 800, height: 600 } : { width: 1600, height: 700 } });
    page.on('pageerror', e => errs.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    await page.goto(`http://localhost:${port}/tools/models.html?tier=${encodeURIComponent(tier)}&${qs}${extra}`);
    await page.waitForFunction(() => window.__ready); await page.waitForTimeout(700);
    await page.screenshot({ path: `tools/shots/${name}.png` });
    await page.close();
  }
}
console.log('errors:', errs.slice(0, 8));
await browser.close();
