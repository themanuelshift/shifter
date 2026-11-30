// Scan every recording in public/audio/manifest.json for a bad take: overs (decoded |x| > 1), clipped samples,
// loudness, DC offset and brightness (a blown-out, distorted recording is loud, dense and hissy: high "centroid").
// usage: node tools/sound/scan.mjs [port] [audio.ts | HEAD]   (needs a preview of the game on the port, default 5701)
//   with an audio.ts: also each kid take as the game plays it (its own crunchAudio): loudness of the loud part and peak
import { chromium } from 'playwright-core';
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { stripTypeScriptTypes } from 'node:module';
const port = process.argv[2] ?? '5701', src = process.argv[3];
const js = !src ? '' : stripTypeScriptTypes(src === 'HEAD' ? execFileSync('git', ['show', 'HEAD:src/audio.ts'], { encoding: 'utf8' }) : readFileSync(src, 'utf8'))
  + '\nexport { crunchAudio, BED_RMS, SPLIT, voicePitch };\n';
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/`);
const rows = await page.evaluate(async js => {
  const A = js ? await import(URL.createObjectURL(new Blob([js], { type: 'text/javascript' }))) : null;
  const loudOf = d => {
    const W = 2400, w = []; let mx = 0;
    for (let i = 0; i + W <= d.length; i += W) { let a = 0; for (let j = i; j < i + W; j++) a += d[j] * d[j]; w.push(a / W); mx = Math.max(mx, a / W); }
    if (!w.length) { let a = 0; for (const v of d) a += v * v; w.push(a / Math.max(1, d.length)); mx = w[0]; }
    let e = 0, n = 0; for (const a of w) if (a >= mx * 0.01) { e += a; n++; }
    return +(10 * Math.log10(e / Math.max(1, n) + 1e-12)).toFixed(1);
  };
  const man = await (await fetch('audio/manifest.json')).json(), sr = 48000, oc = new OfflineAudioContext(1, sr, sr), out = [];
  for (const [p, list] of Object.entries(man)) for (const f0 of list) {
    const f = f0.includes('.') ? f0 : f0 + '.mp3';
    try {
      const b = await oc.decodeAudioData(await (await fetch(`audio/${p}/${f}`)).arrayBuffer()), d = b.getChannelData(0);
      let pk = 0, over = 0, clip = 0, s = 0, s2 = 0, dd = 0, loud = 0;
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); pk = Math.max(pk, a); if (a > 1) over++; if (a >= 0.99) clip++; s += d[i]; s2 += d[i] * d[i]; if (i) dd += (d[i] - d[i - 1]) ** 2; }
      // loudness of the loud part only (the windows within 20 dB of the loudest), and brightness from it
      const W = 2400; let mx = 0; const w = [];
      for (let i = 0; i + W <= d.length; i += W) { let a = 0, q = 0; for (let j = i; j < i + W; j++) { a += d[j] * d[j]; if (j > i) q += (d[j] - d[j - 1]) ** 2; } w.push([a / W, q / W]); mx = Math.max(mx, a / W); }
      let ea = 0, eq = 0, n = 0; for (const [a, q] of w) if (a > mx * 0.01) { ea += a; eq += q; n++; }
      const cen = ea > 0 ? sr / (2 * Math.PI) * Math.sqrt(eq / ea) : 0;
      const game = A && p === 'kid' ? A.crunchAudio([d.slice()], sr, f.endsWith('.m4a') ? A.voicePitch : 1, A.BED_RMS[f.replace(/\.[a-z0-9]+$/, '').replace(/_\d+$/, '')] ?? 0, A.SPLIT.has(f.replace(/\.[a-z0-9]+$/, '').replace(/_\d+$/, '')), f.endsWith('.m4a'))
        .map(t => { let m = 0; for (const v of t[0]) m = Math.max(m, Math.abs(v)); return `${loudOf(t[0])}/${m.toFixed(2)}`; }).join(' ') || 'REFUSED (clipped)' : '';
      out.push({ game, f: `${p}/${f}`, dur: +b.duration.toFixed(2), pk: +pk.toFixed(3), over, clip, rms: +(10 * Math.log10(ea / Math.max(1, n) + 1e-12)).toFixed(1), dc: +(s / d.length).toFixed(4), cen: Math.round(cen) });
    } catch (e) { out.push({ f: `${p}/${f}`, err: String(e) }); }
  }
  return out;
}, js);
await browser.close();
rows.sort((a, b) => (b.clip - a.clip) || (b.cen - a.cen));
console.log('file'.padEnd(26), 'dur'.padStart(5), 'peak'.padStart(6), 'over'.padStart(5), 'clip'.padStart(5), 'loudRMSdB'.padStart(10), 'DC'.padStart(8), 'centroidHz'.padStart(11), src ? ' as played: loudRMSdB/peak per take' : '');
for (const r of rows) console.log(r.err ? `${r.f} ${r.err}` : `${r.f.padEnd(26)} ${String(r.dur).padStart(5)} ${String(r.pk).padStart(6)} ${String(r.over).padStart(5)} ${String(r.clip).padStart(5)} ${String(r.rms).padStart(10)} ${String(r.dc).padStart(8)} ${String(r.cen).padStart(11)}  ${r.game}`);
