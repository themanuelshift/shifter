// Capture candidate frames of a toy scene for the itch.io page.
// The bot builds the scene with the real machines and presses G; during the run the game loop is frozen at each
// sample point (every --every seconds of toy time) so every frame is a clean 1920x1080 still.
//
// usage: node tools/itch/capture.mjs <levelId> [--out dir] [--every 0.3] [--from 0] [--to 30] [--hud 0|1]
//        [--zoom 1] [--orbit 0] [--build 0] [--buildZoom 0.8] [--port 5601] [--w 1920] [--h 1080] [--jpg 0]
//   --orbit n   press Z n times (negative: X) once the run starts: each is a 45 degree turn of the camera
//   --build s   also grab a frame every s real seconds while the bot is building (the machines at work)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'fs';

const argv = process.argv.slice(2);
const id = argv[0];
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const out = opt('out', `.scratch/itchframes/${id}`);
const every = +opt('every', 0.3), from = +opt('from', 0), to = +opt('to', 30);
const hud = opt('hud', '0') === '1', zoom = +opt('zoom', 1), orbit = +opt('orbit', 0);
const build = +opt('build', 0), buildZoom = +opt('buildZoom', 0.8), buildOrbit = +opt('buildOrbit', 0);
const port = opt('port', '5601'), W = +opt('w', 1920), H = +opt('h', 1080), jpg = opt('jpg', '0') === '1';
const runZoomAt = +opt('zoomAt', -1), runZoom2 = +opt('zoom2', zoom);
// --when '<js using T>': only grab a frame while this holds (T is the toy), at most every --every seconds
const when = opt('when', '');
// --buildEvery s: grab a build frame every s seconds of GAME time while the bot builds (frozen like the run frames)
const buildEvery = +opt('buildEvery', 0);
// --focus x,y,z: hold the camera on this point during the run (a still camera: a GIF compresses far better)
const focus = opt('focus', '');
// --hudKeep sel: once the run starts, show just these HUD bits (e.g. "#hudMsg" for LET'S SEE! and the toy's notes)
const hudKeep = opt('hudKeep', '');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errs = []; page.on('pageerror', e => errs.push(String(e.stack ?? e).slice(0, 300)));
await page.addInitScript(() => {
  try { localStorage.setItem('shifter.gfx', 'high'); } catch { }
  // a freezable game loop: while frozen, every requestAnimationFrame callback is held (the canvas keeps the last frame)
  const orig = window.requestAnimationFrame.bind(window);
  let frozen = false, held = [];
  window.__freeze = () => { frozen = true; };
  window.__thaw = () => { frozen = false; const h = held; held = []; for (const cb of h) orig(cb); };
  window.requestAnimationFrame = cb => orig(t => { if (frozen) held.push(cb); else cb(t); });
});
await page.goto(`http://localhost:${port}/`);
await page.waitForFunction(() => window.__shifter && window.__shifter.levelIndex, null, { timeout: 30000 });
await page.waitForTimeout(1500);
// always hide the bot's banner and the graphics tag; the game HUD goes too unless --hud 1 (--buildHud 1: shown
// while the bot builds, hidden once the toy runs)
const buildHud = opt('buildHud', '0') === '1';
await page.addStyleTag({ content: `body > div:not([id]):not([class]), #result, #brief, #pause { display: none !important; }` });
await page.evaluate(() => { const st = document.createElement('style'); st.id = 'itchHideHud'; st.textContent = '.hud, #musicBtn { display: none !important; }'; document.head.appendChild(st); });
// on: hide the HUD
const hudCss = on => page.evaluate(on => { document.getElementById('itchHideHud').disabled = !on; }, on);
await hudCss(!(hud || buildHud));
const idx = await page.evaluate(lid => { const S = window.__shifter; S.save.unlockAll = true; return S.levelIndex(lid); }, id);
if (idx < 0) { console.log('no level', id); process.exit(1); }
await page.evaluate(async i => { await window.__shifter.watch(i); }, idx);
await page.evaluate(({ every, from, to, zoom, buildZoom, when, buildEvery, focus }) => {
  const fx = focus ? focus.split(',').map(Number) : null;
  const cond = when ? new Function('T', 'return (' + when + ')') : null;
  const S = window.__shifter, T = S.toy(); const o = T.update.bind(T);
  S.setZoom(buildZoom);
  window.__rt = 0; window.__verdict = ''; window.__frozenAt = null; window.__next = from; window.__started = false;
  window.__log = [];
  window.__bt = 0; window.__bnext = 0;
  if (buildEvery > 0) {
    const io = T.idle.bind(T);
    T.idle = dt => {
      io(dt);
      if (window.__started) return;
      window.__bt += dt;
      if (window.__bt >= window.__bnext) { window.__bnext = window.__bt + buildEvery; window.__frozenAt = { bt: +window.__bt.toFixed(2), build: true }; window.__freeze(); }
    };
  }
  const so = T.start.bind(T);
  T.start = () => { window.__started = true; S.setZoom(zoom); const r = so(); if (fx) T.focus.set(fx[0], fx[1], fx[2]); return r; };
  T.update = dt => {
    const r = o(dt); window.__rt += dt;
    if (fx) T.focus.set(fx[0], fx[1], fx[2]);
    if (r !== 'running' && !window.__verdict) window.__verdict = r + ': ' + String(r === 'fail' ? T.failMsg : T.winMsg).replace(/<[^>]+>/g, ' ');
    let ok = false; if (cond) { try { ok = !!cond(T); } catch { } }
    if (window.__rt >= window.__next && window.__rt <= to && (!cond || ok)) {
      window.__next = window.__rt + every;
      const st = {}; for (const k of ['phase', 'ph', 'T', 't', 'pt', 'st']) if (k in T && typeof T[k] !== 'object') st[k] = T[k];
      window.__frozenAt = { rt: +window.__rt.toFixed(2), st };
      window.__freeze();
    }
    return r;
  };
}, { every, from, to, zoom, buildZoom, when, buildEvery, focus });

const t0 = Date.now(); let n = 0, bn = 0, lastBuild = 0, orbited = false, zoomed = false, vAt = 0, hudDone = false;
const log = [];
const ext = jpg ? 'jpg' : 'png';
const shot = p => page.screenshot({ path: p, type: jpg ? 'jpeg' : 'png', ...(jpg ? { quality: 88 } : {}) });
if (buildOrbit) for (let k = 0; k < Math.abs(buildOrbit); k++) { await page.keyboard.press(buildOrbit > 0 ? 'KeyZ' : 'KeyX'); await page.waitForTimeout(120); }
while (true) {
  const s = await page.evaluate(() => ({ started: window.__started, fz: window.__frozenAt, v: window.__verdict, rt: window.__rt, state: window.__shifter.state() }));
  if ((Date.now() - t0) > 400000) { console.log('timeout'); break; }
  if (s.fz && s.fz.build) {
    await page.waitForTimeout(40);
    await shot(`${out}/b_${String(bn++).padStart(4, '0')}_${s.fz.bt.toFixed(2)}.${ext}`);
    await page.evaluate(() => { window.__frozenAt = null; window.__thaw(); });
    continue;
  }
  if (!s.started) {
    if (build && Date.now() - lastBuild > build * 1000 && Date.now() - t0 > 3000) {
      lastBuild = Date.now();
      await shot(`${out}/build_${String(bn++).padStart(3, '0')}.${ext}`);
    }
    await page.waitForTimeout(100); continue;
  }
  if (!hudDone && buildHud && !hud) { hudDone = true; await hudCss(true); }
  if (!hudDone && hudKeep) { hudDone = true; await page.evaluate(k => { document.getElementById('itchHideHud').textContent = `.hud:not(${k}), #musicBtn { display: none !important; }`; }, hudKeep); }
  if (!orbited && orbit) {
    orbited = true;
    for (let k = 0; k < Math.abs(orbit); k++) { await page.keyboard.press(orbit > 0 ? 'KeyZ' : 'KeyX'); await page.waitForTimeout(60); }
  }
  if (!zoomed && runZoomAt >= 0 && s.rt >= runZoomAt) { zoomed = true; await page.evaluate(z => window.__shifter.setZoom(z), runZoom2); }
  if (s.fz) {
    await page.waitForTimeout(60);
    const name = `f_${String(n++).padStart(3, '0')}_${s.fz.rt.toFixed(2)}.${ext}`;
    await shot(`${out}/${name}`);
    log.push({ name, ...s.fz, v: s.v });
    await page.evaluate(() => { window.__frozenAt = null; window.__thaw(); });
    continue;
  }
  if (s.v && !vAt) { vAt = Date.now(); console.log('verdict', s.v, 'at', s.rt.toFixed(2)); }
  if (vAt && Date.now() - vAt > 1500) break;
  if (s.rt > to + 0.5) break;
  await page.waitForTimeout(25);
}
const v = await page.evaluate(() => window.__verdict);
writeFileSync(`${out}/log.json`, JSON.stringify({ id, verdict: v, frames: log }, null, 1));
console.log(id, 'frames', n, 'build', bn, 'verdict', v, 'errors', errs.slice(0, 3));
await browser.close();
