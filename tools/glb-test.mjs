// node tools/glb-test.mjs [port] — writes a test public/models/dozer_sandbox.glb, checks the game picks it up, removes it
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const port = process.argv[2] ?? '5182';
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
const logs = []; page.on('console', m => logs.push(m.text())); page.on('pageerror', e => logs.push(String(e)));
await page.goto(`http://localhost:${port}/tools/models.html?tier=Sandbox&kind=dozer`);
await page.waitForFunction(() => window.__ready);
const b64 = await page.evaluate(() => window.__exportTest());
fs.mkdirSync('public/models', { recursive: true });
fs.writeFileSync('public/models/dozer_sandbox.glb', Buffer.from(b64, 'base64'));
await page.goto(`http://localhost:${port}/tools/models.html?tier=Sandbox&kind=dozer&tip=1`);
await page.waitForFunction(() => window.__ready); await page.waitForTimeout(1500);
await page.screenshot({ path: 'tools/shots/glb_override.png' });
if (!process.env.KEEP) fs.rmSync('public/models/dozer_sandbox.glb');
console.log(logs.filter(l => /models|rror/.test(l)));
await browser.close();
