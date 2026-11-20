import { chromium } from 'playwright-core';
const q = process.argv[2] ?? ''; const out = process.argv[3] ?? 'people-anim';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 560 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:5181/tools/people-anim.html' + q); await p.waitForFunction(() => window.done, null, { timeout: 90000 });
console.log(await p.evaluate(() => JSON.stringify({ clips: window.clips, bbox: window.bbox })));
await p.screenshot({ path: `tools/shots/${out}.png` }); console.log('errors', errs.slice(0, 5)); await b.close();
