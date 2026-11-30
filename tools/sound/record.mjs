// Record what the game actually outputs: every connection to the speakers is routed through a tap that records it,
// so this is the final mix (sound effects + music), before the sound card clips it.
// usage: node tools/sound/record.mjs <levelId> <secs> <out.wav> [test|watch] [port]
//   test  = start the level and press G untouched;  watch = the bot builds it, then presses G. The WAV starts 0.3 s before G
//   pile  = a stress test: ten loud cues at once, twice (the moment they fire stands in for G; PILE_GAIN=3 for louder)
// Prints the soundLog around G (times relative to G) and a JSON summary line (RESULT {...}) for tools/sound/stats.py.
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
const [id = 'armymoat', secs = '8', out = 'media/sound/rec.wav', mode = 'test', port = '5701'] = process.argv.slice(2);

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', e => errs.push(String(e.stack ?? e).slice(0, 300)));
await page.addInitScript(() => {
  // the tap: anything connected to a context's destination goes into one gain node, which feeds the speakers and a recorder
  const conn = AudioNode.prototype.connect, disc = AudioNode.prototype.disconnect, taps = new WeakMap();
  const tapOf = c => {
    let t = taps.get(c); if (t) return t;
    const g = new GainNode(c), sp = c.createScriptProcessor(4096, 2, 2);
    conn.call(g, c.destination); conn.call(g, sp); conn.call(sp, c.destination);
    t = { g, sp, chunks: [], on: false, start: 0 };
    sp.onaudioprocess = e => {
      if (!t.on) return;
      const L = e.inputBuffer.getChannelData(0).slice(), R = e.inputBuffer.getChannelData(1).slice();
      t.chunks.push({ at: e.playbackTime, L, R });
    };
    taps.set(c, t); window.__tap = t; window.__tapCtx = c;
    return t;
  };
  AudioNode.prototype.connect = function (d, ...a) { return conn.call(this, d instanceof AudioDestinationNode ? tapOf(d.context).g : d, ...a); };
  AudioNode.prototype.disconnect = function (d, ...a) { return d instanceof AudioDestinationNode ? disc.call(this, tapOf(d.context).g, ...a) : disc.call(this, d, ...a); };
});
await page.goto(`http://localhost:${port}/`); await page.waitForTimeout(1500);
// a click wakes the sound up; wait until every recording has loaded
await page.evaluate(() => { const b = document.createElement('button'); document.body.appendChild(b); b.click(); b.remove(); });
for (let i = 0; i < 120; i++) { if (await page.evaluate(() => window.__shifter.audioLoadStats().allReadyS !== null)) break; await page.waitForTimeout(500); }
console.log('load', JSON.stringify(await page.evaluate(() => window.__shifter.audioLoadStats())));
const idx = await page.evaluate(id => window.__shifter.levelIndex(id), id);
// G is the moment the toy run starts: the toy's start() is wrapped to note the time (the bot presses G itself)
const hookToy = () => page.evaluate(() => {
  const T = window.__shifter.toy();
  if (T && !T.__g) { T.__g = 1; const s = T.start.bind(T); T.start = (...a) => { window.__g0 ??= performance.now() / 1000; return s(...a); }; }
  return window.__g0 ?? null;
});
if (mode === 'watch') await page.evaluate(i => window.__shifter.watch(i), idx);
else { await page.evaluate(i => window.__shifter.startLevel(i), idx); await page.waitForTimeout(1200); }
await page.evaluate(() => { window.__g0 = undefined; window.__tap.on = true; window.__tap.chunks = []; window.__shifter.sfx.meter?.(); });
let g0 = null;
if (mode === 'watch') {
  for (let i = 0; i < 2400 && !g0; i++) {
    g0 = await hookToy();
    await page.waitForTimeout(100);
    // keep only the last few seconds while the bot builds
    await page.evaluate(() => { const t = window.__tap; if (t.chunks.length > 80) t.chunks.splice(0, t.chunks.length - 80); });
  }
  if (!g0) console.log('the bot never pressed G');
} else if (mode === 'pile') {
  // a pile-up: ten loud cues on one frame plus a line (fx lets ten overlap), then the same again half a second later
  g0 = await page.evaluate(G => { const S = window.__shifter.sfx, t = performance.now() / 1000;
    const hit = () => { for (const n of ['kaboom', 'crash', 'bigsplash', 'boom', 'roar', 'clang', 'stomp', 'thwack', 'yay', 'splat']) S.fx(n, { gain: G, gap: 0 }); S.say('hoorah', { prio: 9 }); };
    hit(); setTimeout(hit, 500); return t; }, +(process.env.PILE_GAIN ?? 1.2));
} else { await hookToy(); await page.waitForTimeout(600); await page.evaluate(() => window.__shifter.test()); g0 = await hookToy(); }
await page.waitForTimeout(+secs * 1000 + 600);
// the game's own output meter (after its limiter, sound effects only), where there is one
const met = await page.evaluate(() => window.__shifter.sfx.meter?.() ?? null);
const r = await page.evaluate(([secs, g0]) => {
  const t = window.__tap, c = window.__tapCtx, sr = c.sampleRate;
  // ctx time of G: the performance clock mapped onto the audio clock
  const ts = c.getOutputTimestamp(), log = window.__shifter.soundLog, gPerf = g0 ?? performance.now() / 1000 - secs;
  const toCtx = p => ts.contextTime + (p - ts.performanceTime / 1000);
  const gCtx = toCtx(gPerf) - 0.3;   // (a little before G)
  const n = Math.floor(sr * secs), L = new Float32Array(n), R = new Float32Array(n);
  for (const ch of t.chunks) {
    const o = Math.round((ch.at - gCtx) * sr);
    for (let i = 0; i < ch.L.length; i++) { const k = o + i; if (k >= 0 && k < n) { L[k] = ch.L[i]; R[k] = ch.R[i]; } }
  }
  const b64 = a => { const u = new Uint8Array(a.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const ev = log.filter(s => s.t >= gPerf - 0.5 && s.t <= gPerf + secs).map(s => ({ ...s, t: +(s.t - gPerf + 0.3).toFixed(3) }));
  return { sr, L: b64(L), R: b64(R), ev, chunks: t.chunks.length };
}, [+secs, g0]);
const f32 = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const L = f32(r.L), R = f32(r.R);
// 32-bit float WAV (keeps anything over 1.0, the clipping, as it is)
const n = L.length, data = Buffer.alloc(n * 8);
for (let i = 0; i < n; i++) { data.writeFloatLE(L[i], i * 8); data.writeFloatLE(R[i], i * 8 + 4); }
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
h.writeUInt16LE(3, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 8, 28); h.writeUInt16LE(8, 32); h.writeUInt16LE(32, 34);
h.write('data', 36); h.writeUInt32LE(data.length, 40);
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, Buffer.concat([h, data]));
console.log('wrote', out, (n / r.sr).toFixed(2) + 's', 'chunks', r.chunks);
if (met) console.log('game meter (sound effects after the limiter):', JSON.stringify(met));
console.log('soundLog (s after the start of the WAV; G at 0.3):');
for (const e of r.ev) console.log(' ', e.t.toFixed(2).padStart(6), e.kind.padEnd(10), e.name + (e.take !== undefined ? ' #' + e.take : ''));
writeFileSync(out.replace(/\.wav$/, '.log.json'), JSON.stringify(r.ev));
console.log('errors', errs.slice(0, 3));
await browser.close();
