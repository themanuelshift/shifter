// Before/after look check: overhead + cab view per tier, plus frame timing.
// PORT=5184 node tools/look-shots.mjs <tag> [GPU=1 for the real GPU instead of SwiftShader]
// Extra env: LEVELS=0,7,10  TM=4|6|7 (ACES/AgX/Neutral)  EXPO=0.8  SAT=1.1  NOCAB=1  WIDE=1.8 (zoom)   Q=high|low (sets look quality if the build has it)   TURN=1 (also a 'turned' cab shot)
import { chromium } from 'playwright-core';
const tag = process.argv[2] ?? 'shot';
const port = process.env.PORT ?? 5184;
const gpu = process.env.GPU === '1';
const levels = (process.env.LEVELS ?? '0,7,10').split(',').map(Number);
const args = gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-frame-rate-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ channel: 'msedge', headless: true, args });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
await page.goto(`http://localhost:${port}/`); await page.waitForTimeout(1500);
const gl = await page.evaluate(() => {
  const g = document.querySelector('canvas').getContext('webgl2'); const e = g.getExtension('WEBGL_debug_renderer_info');
  return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
});
console.log('GL:', gl);
if (process.env.Q) await page.evaluate(q => window.__shifter.look?.setMode(q), process.env.Q);
const timing = () => page.evaluate(() => new Promise(res => {
  const d = []; let last = performance.now(); const t0 = last;
  const f = now => { d.push(now - last); last = now; if (now - t0 < 2500) requestAnimationFrame(f); else { d.sort((a, b) => a - b); res({ med: d[d.length >> 1].toFixed(1), p95: d[Math.floor(d.length * 0.95)].toFixed(1), n: d.length }); } };
  requestAnimationFrame(f);
}));
const names = { 0: 'sandbox', 7: 'backyard', 10: 'jobsite' };
for (const i of levels) {
  const n = names[i] ?? `lvl${i}`;
  await page.evaluate(i => window.__shifter.startLevel(i), i); await page.waitForTimeout(300);
  if (process.env.TM || process.env.EXPO || process.env.SAT) await page.evaluate(([tm, ex, sat]) => {
    const l = window.__shifter.look; if (tm) l.renderer.toneMapping = +tm; if (ex) l.post.grade.exposure = +ex; if (sat) l.post.grade.saturation = +sat;
  }, [process.env.TM, process.env.EXPO, process.env.SAT]);
  if (process.env.WIDE) await page.evaluate(z => window.__shifter.setZoom(+z), process.env.WIDE);
  await page.waitForTimeout(900);
  await page.mouse.move(640, 360);
  const t1 = await timing();
  await page.screenshot({ path: `tools/shots/${tag}-${n}-top.png` });
  if (process.env.NOCAB) { console.log(n, 'top ms', JSON.stringify(t1)); continue; }
  await page.keyboard.press('KeyC'); await page.waitForTimeout(1200);
  const t2 = await timing();
  await page.screenshot({ path: `tools/shots/${tag}-${n}-cab.png` });
  if (process.env.TURN) {
    await page.keyboard.down('KeyA'); await page.waitForTimeout(900); await page.keyboard.up('KeyA'); await page.waitForTimeout(800);
    await page.screenshot({ path: `tools/shots/${tag}-${n}-cab2.png` });
  }
  await page.keyboard.press('KeyC'); await page.waitForTimeout(300);
  console.log(n, 'top ms', JSON.stringify(t1), 'cab ms', JSON.stringify(t2));
}
console.log('errors:', errs.slice(0, 8));
await browser.close();
