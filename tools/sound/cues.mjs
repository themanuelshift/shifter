// Check recorded cues on their own: the raw file, then exactly what the game does to it (audio.ts's own crunchAudio:
// trim + normalise, the +30% pitch shift, loudness levelling, splitting; and seamOf for a loop), each as a WAV.
// usage: node tools/sound/cues.mjs <audio.ts | HEAD> <outPrefix> <name,name...> [port]
//   e.g. node tools/sound/cues.mjs HEAD media/sound/before- march,bugle,hup,letssee
// Needs a preview of the game on the port (for public/audio). Writes <outPrefix><name>-raw.wav, -k1.wav (no pitch
// shift), -game.wav (as played; split takes back to back), and for loops -loop.wav (the seamed bed, 4 times round).
// A recording the game refuses (clipped all through) gets -synth.wav instead: the synth line it plays, as heard.
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { dirname } from 'path';
import { stripTypeScriptTypes } from 'node:module';
const [src = 'src/audio.ts', prefix = 'media/sound/', names = 'march,bugle,hup,letssee', port = '5701'] = process.argv.slice(2);

// audio.ts, types stripped, with the private crunching exported (it has no imports of its own)
const ts = src === 'HEAD' ? execFileSync('git', ['show', 'HEAD:src/audio.ts'], { encoding: 'utf8' }) : readFileSync(src, 'utf8');
const js = stripTypeScriptTypes(ts) + '\nexport { crunchAudio, seamOf, BED_RMS, SPLIT, LOOP_VOL, FX_VOL, voicePitch };\n';

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/`);
const res = await page.evaluate(async ([js, names]) => {
  const A = await import(URL.createObjectURL(new Blob([js], { type: 'text/javascript' })));
  const sr = 48000, oc = new OfflineAudioContext(1, sr, sr);
  A.attachContext(oc);
  const man = await (await fetch('audio/manifest.json')).json();
  const b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const cat = (xs, gap) => { const n = xs.reduce((a, x) => a + x.length + gap, 0), y = new Float32Array(n); let o = 0; for (const x of xs) { y.set(x, o); o += x.length + gap; } return y; };
  const out = {};
  for (const name of names) {
    const files = man.kid.filter(f => f.replace(/\.[a-z0-9]+$/, '').replace(/_\d+$/, '') === name);
    const raw = [], k1 = [], game = [], refused = [];
    for (const f of files) {
      const b = await oc.decodeAudioData(await (await fetch('audio/kid/' + f)).arrayBuffer());
      const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).slice());
      raw.push(ch[0]);
      const k = f.endsWith('.m4a') ? A.voicePitch : 1, rms = A.BED_RMS[name] ?? 0, split = A.SPLIT.has(name);
      for (const t of A.crunchAudio([ch[0].slice()], sr, 1, rms, split)) k1.push(t[0]);
      // (as the game does: its own recordings strictly; an older audio.ts just ignores the extra argument)
      const takes = A.crunchAudio([ch[0].slice()], sr, k, rms, split, f.endsWith('.m4a'));
      if (!takes.length) refused.push(f);
      for (const t of takes) game.push(t[0]);
    }
    const r = { files, raw: b64(cat(raw, sr * 0.3)), k1: b64(cat(k1, sr * 0.3)), game: b64(cat(game, sr * 0.3)),
      takes: game.map(t => +(t.length / sr).toFixed(3)), rawLen: raw.map(t => +(t.length / sr).toFixed(3)), refused };
    if (!game.length) {
      // refused: the game says its synth line instead. Rendered through the master bus, so at the level it's heard at
      const oc2 = new OfflineAudioContext(1, sr * 1.5, sr); A.attachContext(oc2); A.say(name);
      r.synth = b64((await oc2.startRendering()).getChannelData(0)); A.attachContext(oc);
      out[name] = r; continue;
    }
    // a loop: the seamed bed as loop() plays it, four times round (the seam is where one ends and the next begins)
    const b = oc.createBuffer(1, game[0].length, sr); b.copyToChannel(game[0], 0);
    const s = A.seamOf(b).getChannelData(0);
    r.loop = b64(cat([s, s, s, s], 0)); r.loopLen = +(s.length / sr).toFixed(3);
    out[name] = r;
  }
  return { sr, out };
}, [js, names.split(',')]);
await browser.close();

const f32 = s => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const wav = (path, x, sr) => {
  const data = Buffer.alloc(x.length * 4); for (let i = 0; i < x.length; i++) data.writeFloatLE(x[i], i * 4);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, Buffer.concat([h, data]));
};
for (const [name, r] of Object.entries(res.out)) {
  console.log(name, 'files', r.files.join(' '), 'raw s', r.rawLen.join(' '), '-> takes s', r.takes.join(' '), r.loopLen ? 'loop s ' + r.loopLen : '', r.refused.length ? 'REFUSED (clipped): ' + r.refused.join(' ') : '');
  for (const k of ['raw', 'k1', 'game', 'loop', 'synth']) if (r[k] && f32(r[k]).length) wav(`${prefix}${name}-${k}.wav`, f32(r[k]), res.sr);
}
