// Usage: node tools/shot.mjs <levelIndex> '<json steps>'   steps: [["key","KeyD",ms] | ["shot","name"] | ["js","code"]]
import { chromium } from 'playwright-core';
const [lvl = '0', stepsJson = '[]'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e.stack ?? e).slice(0, 400)));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://localhost:5181/');
await page.waitForTimeout(1200);
if (lvl !== 'menu') { await page.evaluate(i => window.__shifter.startLevel(i), +lvl); await page.waitForTimeout(500); }
for (const s of JSON.parse(stepsJson)) {
  if (s[0] === 'shot') await page.screenshot({ path: `tools/shots/${s[1]}.png` });
  else if (s[0] === 'wait') await page.waitForTimeout(s[1]);
  else if (s[0] === 'js') console.log(JSON.stringify(await page.evaluate(s[1])));
  else if (s[0] === 'key') { const keys = s[1].split('+'); for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(s[2]); for (const k of keys) await page.keyboard.up(k); }
}
console.log('errors:', errs.slice(0, 5));
await browser.close();
