import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 560 } });
const errs = []; p.on('pageerror', e => errs.push(String(e)));
await p.goto('http://localhost:5181/tools/people.html'); await p.waitForFunction(() => window.done, null, { timeout: 60000 });
await p.screenshot({ path: 'tools/shots/people.png' }); console.log('errors', errs); await b.close();
