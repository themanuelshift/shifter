// node tools/probe-audio.mjs audio/kid-own/engine.m4a ...  → duration + loudness envelope (0.5 s windows)
import { chromium } from 'playwright-core';
const files = process.argv.slice(2);
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await b.newPage(); await p.goto(`http://localhost:${process.env.PORT ?? 5181}/`);
for (const f of files) {
  const r = await p.evaluate(async f => {
    const ab = await (await fetch('/' + f)).arrayBuffer();
    const c = new OfflineAudioContext(1, 44100, 44100); const buf = await c.decodeAudioData(ab);
    const d = buf.getChannelData(0), W = Math.floor(buf.sampleRate / 2), out = [];
    for (let s = 0; s < d.length; s += W) { let a = 0; for (let i = s; i < s + W && i < d.length; i++) a += d[i] * d[i]; out.push(Math.sqrt(a / W).toFixed(2)); }
    return `${buf.duration.toFixed(1)}s  ${out.join(' ')}`;
  }, f);
  console.log(f.padEnd(32), r);
}
await b.close();
