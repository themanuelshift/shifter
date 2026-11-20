// Procedural sound, three packs that follow the tier:
//   kid   — Sandbox: a kid doing the machine noises with their mouth ("brrrrm", "nyeow", "beep beep")
//   small — Backyard: buzzy little single-cylinder engines, chirpy reverse beeper
//   big   — Job Site: deep diesel, turbo whistle, hydraulic whine, air horn, reverse alarm
// Any one-shot can be replaced by a recorded file: list it in public/audio/manifest.json as
// { "kid": ["horn", "win"], ... } and drop public/audio/kid/horn.mp3 next to it.

export type Pack = 'kid' | 'small' | 'big';
type Ev = 'shift' | 'clunk' | 'stall' | 'plop' | 'horn' | 'slide' | 'win' | 'tip' | 'place' | 'reverse' | 'engine';

let ctx: BaseAudioContext | null = null;
let master: GainNode;
let pack: Pack = 'kid';

// big diesel
let dOsc1: OscillatorNode, dOsc2: OscillatorNode, dFilt: BiquadFilterNode, dGain: GainNode, dLfo: OscillatorNode, dLfoGain: GainNode;
let turbo: OscillatorNode, turboGain: GainNode;
// small single-cylinder
let sOsc: OscillatorNode, sSub: OscillatorNode, sFilt: BiquadFilterNode, sGain: GainNode;
// hydraulic whine (small + big)
let hyd: OscillatorNode, hydGain: GainNode;
// kid's voice: glottal buzz → three formant filters → lip-trill tremolo
let kOsc: OscillatorNode, kGain: GainNode, kTrill: OscillatorNode, kTrillGain: GainNode, kForm: BiquadFilterNode[] = [];
let breathAt = 0, breathing = 0;
// reverse alarm
let nextBeep = 0;
// recorded engine loop (per pack): pitch follows the revs
let loopGain: GainNode | null = null, loopPack: Pack | null = null;

// recordings per pack and event; several takes of one event (horn, horn_2…) are picked at random
const overrides: Partial<Record<Pack, Partial<Record<Ev, AudioBuffer[]>>>> = {};
let manifest: Record<string, string[]> | null = null;

const VOWEL: Record<string, [number, number, number]> = {
  u: [450, 1200, 3000], o: [620, 1100, 3000], a: [1000, 1650, 3300],
  e: [520, 2600, 3500], i: [400, 3100, 3900], ae: [900, 2100, 3300],
};

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended' && ctx instanceof AudioContext) ctx.resume(); return; }
  attachContext(new AudioContext());
}

/** build the sound graph on a context (a real one, or an OfflineAudioContext for rendering demos) */
export function attachContext(c0: BaseAudioContext) {
  ctx = c0;
  kForm = [];
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  const c = ctx;
  const osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
  const g0 = () => { const g = c.createGain(); g.gain.value = 0; return g; };

  // big diesel: saw+square through a resonant lowpass, chugged by an LFO at the firing rate
  dOsc1 = osc('sawtooth', 40); dOsc2 = osc('square', 20);
  dFilt = c.createBiquadFilter(); dFilt.type = 'lowpass'; dFilt.Q.value = 4;
  dGain = g0(); dOsc1.connect(dFilt); dOsc2.connect(dFilt); dFilt.connect(dGain); dGain.connect(master);
  dLfo = osc('sine', 8); dLfoGain = g0(); dLfo.connect(dLfoGain); dLfoGain.connect(dGain.gain);
  turbo = osc('sine', 2000); turboGain = g0(); turbo.connect(turboGain); turboGain.connect(master);

  // small engine: buzzy square + sub, bandpassed
  sOsc = osc('square', 60); sSub = osc('sawtooth', 30);
  sFilt = c.createBiquadFilter(); sFilt.type = 'bandpass'; sFilt.Q.value = 1.4; sFilt.frequency.value = 1100;
  sGain = g0(); sOsc.connect(sFilt); sSub.connect(sFilt); sFilt.connect(sGain); sGain.connect(master);

  hyd = osc('triangle', 700); hydGain = g0(); hyd.connect(hydGain); hydGain.connect(master);

  // kid voice
  kOsc = osc('sawtooth', 220);
  kGain = g0();
  for (const [i, f] of VOWEL.u.entries()) {
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 7;
    const fg = c.createGain(); fg.gain.value = [1, 0.55, 0.2][i];
    kOsc.connect(bp); bp.connect(fg); fg.connect(kGain);
    kForm.push(bp);
  }
  kGain.connect(master);
  kTrill = osc('sine', 28); kTrillGain = g0(); kTrill.connect(kTrillGain); kTrillGain.connect(kGain.gain);

  if (ctx instanceof AudioContext) loadManifest();
}

export function setPack(p: Pack) {
  pack = p;
  breathAt = 0;
}

// Recorded engine: overlapping, crossfaded "grains" drawn from the steady part of the clip.
// A spoken "brrrrrm" has an attack and a breath at the end, so a plain loop stutters; grains
// started at random spots in the sustain and faded into each other give one long unbroken noise.
const GRAIN = 2.6, XF = 0.4;
const sustain = new WeakMap<AudioBuffer, [number, number]>();
let grains: { src: AudioBufferSourceNode; end: number }[] = [];
let nextGrain = 0, loopRate = 1;

function sustainOf(b: AudioBuffer): [number, number] {
  const hit = sustain.get(b); if (hit) return hit;
  // longest run of 0.25 s windows whose loudness is near the median
  const d = b.getChannelData(0), W = Math.floor(b.sampleRate * 0.25), rms: number[] = [];
  for (let s = 0; s + W <= d.length; s += W) { let a = 0; for (let i = s; i < s + W; i++) a += d[i] * d[i]; rms.push(Math.sqrt(a / W)); }
  const med = [...rms].sort((x, y) => x - y)[Math.floor(rms.length * 0.6)] || 0;
  let best: [number, number] = [0, rms.length], run = -1;
  for (let i = 0; i <= rms.length; i++) {
    const ok = i < rms.length && rms[i] > med * 0.6 && rms[i] < med * 1.5;
    if (ok && run < 0) run = i;
    if (!ok && run >= 0) { if (i - run > best[1] - best[0] || best[1] - best[0] === rms.length) best = [run, i]; run = -1; }
  }
  const r: [number, number] = best[1] - best[0] >= 4 ? [(best[0] + 0.5) * 0.25, (best[1] - 0.5) * 0.25] : [b.duration * 0.15, b.duration * 0.85];
  sustain.set(b, r);
  return r;
}

function engineLoop(): GainNode | null {
  if (!ctx) return null;
  const buf = overrides[pack]?.engine?.[0] ?? null;
  if (loopPack !== pack) {
    for (const g of grains) { try { g.src.stop(); } catch { /* done */ } }
    grains = []; nextGrain = 0; loopPack = pack;
    if (loopGain) loopGain.disconnect();
    loopGain = null;
  }
  if (!buf) return null;
  if (!loopGain) { loopGain = ctx.createGain(); loopGain.gain.value = 0; loopGain.connect(master); }
  const t = ctx.currentTime;
  grains = grains.filter(g => g.end > t);
  if (t >= nextGrain - 0.05) {
    const [a, b] = sustainOf(buf);
    const len = Math.min(GRAIN, b - a);
    const start = Math.max(t, nextGrain);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = loopRate;
    const g = ctx.createGain();
    const real = len / loopRate, xf = Math.min(XF, real / 3);
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(1, start + xf);
    g.gain.setValueAtTime(1, start + real - xf); g.gain.linearRampToValueAtTime(0, start + real);
    src.connect(g); g.connect(loopGain);
    src.start(start, a + Math.random() * Math.max(0, b - a - len), len);
    grains.push({ src, end: start + real + 0.05 });
    nextGrain = start + real - xf;
  }
  return loopGain;
}

/** continuous engine voice; call every frame */
export function engine(rpm: number, load: number, on: boolean, reversing = false) {
  if (!ctx) return;
  const t = ctx.currentTime, L = Math.min(load, 1.5);
  const set = (p: AudioParam, v: number, tc = 0.06) => p.setTargetAtTime(v, t, tc);
  // a recorded loop, when there is one, replaces the synth engine for this pack
  const lg = engineLoop();
  const recorded = !!lg;
  if (lg) {
    loopRate = pack === 'kid' ? 0.85 + rpm * 0.45 + L * 0.08 : pack === 'small' ? 0.8 + rpm * 0.6 - L * 0.08 : 0.75 + rpm * 0.5 - L * 0.1;
    for (const g of grains) set(g.src.playbackRate, loopRate, 0.08);
    const kidQuiet = pack === 'kid' && rpm < 0.2;   // kids only make the noise while it's moving
    set(lg.gain, on && !kidQuiet ? (pack === 'kid' ? 0.45 + rpm * 0.4 : 0.35 + rpm * 0.45 + L * 0.1) : 0, 0.08);
  }
  if (recorded) on = false;

  // ── big diesel
  const big = on && pack === 'big';
  const fb = (30 + rpm * 48 - L * 7) * 0.78;
  set(dOsc1.frequency, fb); set(dOsc2.frequency, fb * 0.5 + 1.5);
  set(dFilt.frequency, (230 + rpm * 620 + L * 180) * 0.88);
  const bBase = big ? 0.06 + rpm * 0.05 : 0;
  set(dGain.gain, bBase, 0.1);
  set(dLfoGain.gain, bBase * (0.7 - rpm * 0.3), 0.1);
  set(dLfo.frequency, (5 + rpm * 18 - L * 3) * 0.78);
  set(turbo.frequency, 1700 + rpm * 2600); set(turboGain.gain, big ? rpm * rpm * 0.012 : 0, 0.3);

  // ── small single-cylinder
  const small = on && pack === 'small';
  const fs = 48 + rpm * 110 - L * 14;
  set(sOsc.frequency, fs, 0.03); set(sSub.frequency, fs * 0.5, 0.03);
  set(sFilt.frequency, 900 + rpm * 1400);
  set(sGain.gain, small ? 0.07 + rpm * 0.07 : 0, 0.08);

  // ── hydraulics strain under load (not the kid — they do it with their voice)
  set(hyd.frequency, 600 + L * 500 + rpm * 200);
  set(hydGain.gain, (on || recorded) && pack !== 'kid' ? Math.min(0.02, L * 0.013) : 0, 0.15);

  // ── kid: "brrrrrm" — pitch climbs with the revs, strains up under load, stops for breath now and then
  const kid = on && pack === 'kid';
  const voicing = kid && rpm > 0.2;
  if (voicing) {
    if (!breathAt) breathAt = t + 3 + Math.random() * 2;
    if (t > breathAt) { breathing = t + 0.22 + Math.random() * 0.1; breathAt = t + 3 + Math.random() * 2.5; }
  } else breathAt = 0;
  const kv = voicing && t > breathing ? 0.05 + rpm * 0.1 + L * 0.03 : 0;
  set(kOsc.frequency, 190 + rpm * 170 + L * 60 + Math.sin(t * 6) * 6, 0.04);
  set(kGain.gain, kv, 0.05);
  set(kTrillGain.gain, kv * 0.75, 0.05);
  set(kTrill.frequency, 24 + rpm * 8);
  const vw = L > 0.8 ? VOWEL.e : rpm > 0.75 ? VOWEL.o : VOWEL.u;   // "nnngh" when it's working hard
  kForm.forEach((bp, i) => set(bp.frequency, vw[i], 0.08));

  // ── reverse alarm
  if ((on || recorded) && reversing && t > nextBeep) {
    nextBeep = t + (pack === 'kid' ? 1.1 : 0.9);
    if (overrides[pack]?.reverse) play('reverse');
    else if (pack === 'big') beep(1000, 0.45, 0.07, 'square');
    else if (pack === 'small') beep(2600, 0.25, 0.035, 'sine');
    else voice(330, 360, 0.16, 'i', 0.12);          // kid going "beep… beep…"
  }
  if (!reversing) nextBeep = 0;
}

// ───────── one-shots ─────────

function env(g: GainNode, t: number, a: number, peak: number, hold: number, rel: number) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0005, t + a + hold + rel);
}

function noise(dur: number, freq: number, vol: number, type: BiquadFilterType = 'bandpass', q = 1, delay = 0, trill = 0) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const tt = i / ctx.sampleRate;
    d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 1.5 * (trill ? 0.5 + 0.5 * Math.sin(tt * trill * Math.PI * 2) : 1);
  }
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start(ctx.currentTime + delay);
}

function beep(freq: number, dur: number, vol: number, type: OscillatorType, delay = 0) {
  if (!ctx) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.type = type; o.frequency.value = freq;
  env(g, t, 0.01, vol, dur - 0.03, 0.02);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}

/** a little formant-filtered voice syllable: pitch slides f0 → f1 */
function voice(f0: number, f1: number, dur: number, vowel: keyof typeof VOWEL, vol: number, delay = 0, trill = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const out = ctx.createGain(); env(out, t, 0.015, vol, dur * 0.6, dur * 0.4);
  VOWEL[vowel].forEach((ff, i) => {
    const bp = ctx!.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 7;
    const fg = ctx!.createGain(); fg.gain.value = [1, 0.55, 0.22][i];
    o.connect(bp); bp.connect(fg); fg.connect(out);
  });
  if (trill) {
    const l = ctx.createOscillator(); l.frequency.value = trill;
    const lg = ctx.createGain(); lg.gain.value = vol * 0.7; l.connect(lg); lg.connect(out.gain); l.start(t); l.stop(t + dur + 0.1);
  }
  out.connect(master); o.start(t); o.stop(t + dur + 0.1);
}

function chord(freqs: number[], dur: number, vol: number, type: OscillatorType, delay = 0) {
  freqs.forEach(f => beep(f, dur, vol / freqs.length, type, delay));
}

const SYNTH: Record<Pack, Record<Ev, (a?: number) => void>> = {
  kid: {
    shift: () => voice(220, 420, 0.22, 'ae', 0.22),                          // "nyeow!"
    clunk: () => voice(170, 110, 0.14, 'o', 0.25),                           // "bonk"
    stall: () => { noise(0.45, 300, 0.5, 'lowpass', 1, 0, 30); voice(260, 120, 0.4, 'u', 0.15, 0.05); }, // "pfffbbbt…"
    plop: (v = 0.3) => noise(0.18, 3800, v * 0.6, 'bandpass', 1.2),          // "psh"
    horn: () => { voice(330, 345, 0.13, 'i', 0.22); voice(330, 345, 0.13, 'i', 0.22, 0.2); }, // "beep beep!"
    slide: (a = 0.5) => noise(0.4, 4200, Math.min(0.18, a * 0.3), 'bandpass', 0.8), // "shhhh"
    win: () => { voice(300, 520, 0.5, 'ae', 0.25); jingle(0.35); },         // "yaaay!"
    reverse: () => voice(330, 360, 0.16, 'i', 0.12),
    engine: () => {},
    tip: () => voice(320, 560, 0.45, 'i', 0.18),                            // "wheee"
    place: () => voice(150, 100, 0.12, 'u', 0.25),                          // "dunk"
  },
  small: {
    shift: () => { noise(0.05, 2400, 0.5); noise(0.06, 900, 0.3, 'bandpass', 1, 0.04); },
    clunk: () => noise(0.14, 350, 0.7),
    stall: () => { for (let i = 0; i < 5; i++) noise(0.05, 500 - i * 50, 0.5 - i * 0.08, 'bandpass', 1, i * 0.11); },
    plop: (v = 0.3) => noise(0.12, 700, v),
    horn: () => { beep(900, 0.14, 0.06, 'square'); beep(900, 0.14, 0.06, 'square', 0.2); },
    slide: (a = 0.5) => noise(0.25, 500, Math.min(0.25, a * 0.4)),
    win: () => jingle(0.6),
    tip: () => beep(1400, 0.4, 0.015, 'triangle'),
    place: () => noise(0.12, 260, 0.7),
    reverse: () => beep(2600, 0.25, 0.035, 'sine'),
    engine: () => {},
  },
  big: {
    shift: () => { noise(0.12, 160, 0.9, 'lowpass'); noise(0.25, 5200, 0.12, 'highpass', 0.7, 0.05); }, // clunk + air "psst"
    clunk: () => { noise(0.2, 140, 1.0, 'lowpass'); noise(0.08, 900, 0.3); },
    stall: () => { for (let i = 0; i < 4; i++) noise(0.09, 180 - i * 25, 0.9 - i * 0.15, 'lowpass', 1, i * 0.16); noise(0.5, 4500, 0.08, 'highpass', 0.7, 0.1); },
    plop: (v = 0.3) => noise(0.18, 260, v * 1.2, 'lowpass'),
    horn: () => chord([155, 196, 233], 0.7, 0.16, 'sawtooth'),               // air horn
    slide: (a = 0.5) => noise(0.35, 260, Math.min(0.35, a * 0.5), 'lowpass'),
    win: () => { chord([155, 196, 233], 0.4, 0.12, 'sawtooth'); jingle(0.45, 0.35); },
    tip: () => beep(420, 0.7, 0.02, 'triangle'),
    place: () => { noise(0.25, 120, 1.0, 'lowpass'); noise(0.12, 600, 0.3, 'bandpass', 1, 0.03); },
    reverse: () => beep(1000, 0.45, 0.07, 'square'),
    engine: () => {},
  },
};

function jingle(vol: number, delay = 0) {
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.35, 0.15 * vol, 'triangle', delay + i * 0.12));
}

const lastPlayed: Partial<Record<Ev, number>> = {};
const MIN_GAP: Partial<Record<Ev, number>> = { slide: 1.4, plop: 0.35, tip: 1.2, clunk: 0.15 };
function play(ev: Ev, a?: number) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - (lastPlayed[ev] ?? -9) < (MIN_GAP[ev] ?? 0)) return;
  lastPlayed[ev] = now;
  const takes = overrides[pack]?.[ev];
  const buf = takes?.length ? takes[Math.floor(Math.random() * takes.length)] : null;
  if (buf) {
    const s = ctx.createBufferSource(); s.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = (ev === 'slide' || ev === 'plop' ? Math.min(1, (a ?? 0.5) * 2) : 1) * (ev === 'reverse' ? 0.5 : ev === 'slide' ? 0.6 : 0.9);
    s.connect(g); g.connect(master); s.start();
    return;
  }
  SYNTH[pack][ev](a);
}

/** cut leading/trailing silence so voice clips land on the beat */
function trim(b: AudioBuffer): AudioBuffer {
  if (!ctx) return b;
  const d = b.getChannelData(0);
  let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const th = peak * 0.04;
  let a = 0, e = d.length - 1;
  while (a < e && Math.abs(d[a]) < th) a++;
  while (e > a && Math.abs(d[e]) < th) e--;
  const pad = Math.floor(b.sampleRate * 0.015);
  a = Math.max(0, a - pad); e = Math.min(d.length - 1, e + pad * 3);
  if (a === 0 && e === d.length - 1) return b;
  const out = ctx.createBuffer(b.numberOfChannels, e - a + 1, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(a, e + 1), c);
  return out;
}

export async function loadManifest() {
  try {
    const base: string = (globalThis as any).AUDIO_BASE ?? 'audio/';
    const r = await fetch(base + 'manifest.json');
    if (!r.ok) return;
    manifest = await r.json();
    for (const [p, evs] of Object.entries(manifest ?? {})) {
      for (const ev of evs) {
        const res = await fetch(`${base}${p}/${ev}.mp3`);
        if (!res.ok || !ctx) continue;
        const buf = trim(await ctx.decodeAudioData(await res.arrayBuffer()));
        const key = ev.replace(/_\d+$/, '') as Ev;
        ((overrides[p as Pack] ??= {})[key] ??= []).push(buf);
      }
    }
  } catch { /* no recordings: synth only */ }
}

export const sfx = {
  shift: () => play('shift'),
  clunk: () => play('clunk'),
  stall: () => play('stall'),
  plop: (v = 0.3) => play('plop', v),
  horn: () => play('horn'),
  slide: (amt: number) => play('slide', amt),
  win: () => play('win'),
  tip: () => play('tip'),
  place: () => play('place'),
};
