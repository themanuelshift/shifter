// GPU + CPU cost of the look per tier and quality: node tools/look-perf.mjs   (real GPU via ANGLE/D3D11)
// Uses EXT_disjoint_timer_query_webgl2 around look.post.render (all GPU work of a frame); rounds are interleaved
// and the minimum median is reported, so another app loading the GPU only adds noise, not bias.
import { chromium } from 'playwright-core';
const port = process.env.PORT ?? 5184, W = +(process.env.W ?? 1280), H = +(process.env.H ?? 720), DPR = +(process.env.DPR ?? 1);
const SW = process.env.SW === '1';   // SwiftShader: a fill-rate-starved stand-in for a weak GPU (frame ms from rAF)
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: SW ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-frame-rate-limit'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
await page.goto(`http://localhost:${port}/`); await page.waitForTimeout(1500);
const ok = await page.evaluate(() => {
  const l = window.__shifter.look, gl = l.renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  window.__perf = { gpu: [], cpu: [] };
  let last = performance.now();
  const tick = now => { window.__perf.frame?.push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  if (!ext) return false;
  const p = l.post, orig = p.render.bind(p), pend = [];
  p.render = () => {
    for (let i = pend.length - 1; i >= 0; i--) if (gl.getQueryParameter(pend[i], gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) window.__perf.gpu.push(gl.getQueryParameter(pend[i], gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(pend[i]); pend.splice(i, 1);
    }
    const q = gl.createQuery(), t = performance.now();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q); orig(); gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q);
    window.__perf.cpu.push(performance.now() - t);
  };
  return true;
});
console.log('timer query:', ok, `${W}x${H}@${DPR}`, ok ? '(gpu = GPU time per frame)' : '(gpu = whole frame time from rAF)');
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? NaN; };
const configs = [['low', false], ['low', true], ['medium', true], ['high', true]];
for (const [lvl, name] of [[0, 'Sandbox'], [7, 'Backyard'], [10, 'Job Site']]) {
  await page.evaluate(i => window.__shifter.startLevel(i), lvl); await page.waitForTimeout(800);
  const best = {};
  for (let round = 0; round < (SW ? 1 : 3); round++) for (const [q, sc] of configs) {
    await page.evaluate(([q, sc]) => { const l = window.__shifter.look; l.setMode(q); l.showScenery(sc); }, [q, sc]);
    await page.waitForTimeout(400);
    await page.evaluate(() => { window.__perf.gpu = []; window.__perf.cpu = []; window.__perf.frame = []; });
    await page.waitForTimeout(SW ? 4000 : 1500);
    const r = await page.evaluate(() => window.__perf);
    const k = `${q}${sc ? '' : ' (no scenery)'}`;
    const g = r.gpu.length ? med(r.gpu) : med(r.frame), c = med(r.cpu);
    best[k] = { gpu: Math.min(best[k]?.gpu ?? 1e9, g), cpu: Math.min(best[k]?.cpu ?? 1e9, c) };
  }
  console.log(name.padEnd(9), Object.entries(best).map(([k, v]) => `${k}: gpu ${v.gpu.toFixed(2)} ms, js ${v.cpu.toFixed(2)} ms`).join(' | '));
}
await page.evaluate(() => window.__shifter.look.setMode('auto'));
await browser.close();
