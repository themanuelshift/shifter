// Render tools/itch/compose.html to a PNG: the itch.io cover (630x500, and 1260x1000 at 2x) and the page banner.
// usage: node tools/itch/compose.mjs <out.png> <mode cover|banner> <bg image> [x%] [y%] [zoom] [scale] [tag|-] [sticker x%,y%,scale,left,width] [sticker image]
import { chromium } from 'playwright-core';
import { resolve } from 'path';
import { pathToFileURL } from 'url';

const [out, mode = 'cover', bg, x = '50', y = '50', zoom = '1', scale = '1', tag, st, stbg] = process.argv.slice(2);
const W = mode === 'banner' ? 960 : 630, H = mode === 'banner' ? 200 : 500;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: +scale });
const url = new URL(pathToFileURL(resolve('tools/itch/compose.html')).href);
url.searchParams.set('mode', mode); url.searchParams.set('bg', pathToFileURL(resolve(bg)).href);
url.searchParams.set('x', x); url.searchParams.set('y', y); url.searchParams.set('zoom', zoom);
if (tag !== undefined && tag !== '-') url.searchParams.set('tag', tag);
if (st) url.searchParams.set('st', st);
if (stbg) url.searchParams.set('stbg', pathToFileURL(resolve(stbg)).href);
await page.goto(url.href);
await page.waitForFunction(() => window.__imgReady && document.fonts.status === 'loaded');
await page.evaluate(() => document.fonts.ready);
const ok = await page.evaluate(() => document.fonts.check('104px Bungee'));
await page.waitForTimeout(300);
await page.locator('#stage').screenshot({ path: out });
console.log(out, 'bungee loaded:', ok);
await browser.close();
