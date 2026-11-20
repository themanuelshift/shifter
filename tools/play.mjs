// Scripted browser play: node tools/play.mjs <level> '<steps>'
// steps: ["key",code,ms] ["move",x,y] ["down",button,ms] ["shot",name] ["wait",ms] ["js",code]
import { chromium } from 'playwright-core';
const [lvl, stepsJson] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(`http://localhost:${process.env.PORT ?? 5181}/`); await page.waitForTimeout(1000);
await page.evaluate(i => window.__shifter.startLevel(i), +lvl); await page.waitForTimeout(400);
for (const s of JSON.parse(stepsJson)) {
  if (s[0] === 'shot') await page.screenshot({ path: `tools/shots/${s[1]}.png` });
  else if (s[0] === 'wait') await page.waitForTimeout(s[1]);
  else if (s[0] === 'move') await page.mouse.move(s[1], s[2]);
  else if (s[0] === 'down') { await page.mouse.down({ button: s[1] }); await page.waitForTimeout(s[2]); await page.mouse.up({ button: s[1] }); }
  else if (s[0] === 'js') console.log(JSON.stringify(await page.evaluate(s[1])));
  else if (s[0] === 'key') { const ks = s[1].split('+'); for (const k of ks) await page.keyboard.down(k); await page.waitForTimeout(s[2]); for (const k of ks) await page.keyboard.up(k); }
}
console.log('errors:', errs.slice(0, 5));
await browser.close();
