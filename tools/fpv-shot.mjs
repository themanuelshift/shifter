// node tools/fpv-shot.mjs [port] — cab-view screenshots of every machine with a cab, controls deflected
import { chromium } from 'playwright-core';
const port = process.argv[2] ?? '5182';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
for (const tier of ['Backyard', 'Job Site']) for (const k of ['dozer', 'excavator', 'skid', 'truck']) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(`http://localhost:${port}/tools/models.html?tier=${encodeURIComponent(tier)}&kind=${k}&fpv=1&tip=1`);
  await p.waitForFunction(() => window.__ready); await p.waitForTimeout(600);
  await p.screenshot({ path: `tools/shots/fpv_${tier.toLowerCase().replace(' ', '')}_${k}.png` }); await p.close();
}
console.log('errors:', errs); await b.close();
