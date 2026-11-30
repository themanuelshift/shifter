// Procedural sound, three packs that follow the tier:
//   kid   — Sandbox: a kid doing the machine noises with their mouth ("brrrrm", "nyeow", "beep beep")
//   small — Backyard: buzzy little single-cylinder engines, chirpy reverse beeper
//   big   — Job Site: deep diesel, turbo whistle, hydraulic whine, air horn, reverse alarm
// Any one-shot can be replaced by a recorded file: list it in public/audio/manifest.json as
// { "kid": ["horn", "win"], ... } and drop public/audio/kid/horn.mp3 next to it.

export type Pack = 'kid' | 'small' | 'big' | 'wagon';
type Ev = 'shift' | 'clunk' | 'stall' | 'plop' | 'horn' | 'slide' | 'win' | 'tip' | 'place' | 'reverse' | 'engine' | 'struggle' | 'rock' | 'grind' | 'load';

let ctx: BaseAudioContext | null = null;
let master: GainNode;
let pack: Pack = 'kid';
/** pitch shift for the kid pack's recordings (>1 = younger). Applied once at load, timing unchanged. */
let voicePitch = 1.3;
export function setVoicePitch(x: number) { voicePitch = x; }
/** the shared audio context (null until the first gesture) — music.ts builds its own bus on it */
export const audioCtx = () => ctx;
const vp = () => 1;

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
  // nodes from a previous context can't be reused: drop every cached loop and bus
  resetNodes();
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

/** which machine is being driven: a wagon has no engine, gears or beeper, just wheels and metal */
let vehicle: 'engine' | 'wagon' = 'engine';
export function setVehicle(v: 'engine' | 'wagon') { vehicle = v; }
const WAGON_EVS = new Set<Ev>(['shift', 'clunk', 'stall', 'horn', 'tip', 'reverse']);
/** the pack whose sound an event uses right now */
const packFor = (ev: Ev): Pack => (vehicle === 'wagon' && WAGON_EVS.has(ev) ? 'wagon' : pack);

// Recorded engine: overlapping, crossfaded "grains" drawn from the steady part of the clip.
// A spoken "brrrrrm" has an attack and a breath at the end, so a plain loop stutters; grains
// started at random spots in the sustain and faded into each other give one long unbroken noise.
const GRAIN = 2.6, XF = 0.4;
const sustain = new WeakMap<AudioBuffer, [number, number]>();
let grains: { src: AudioBufferSourceNode; g: GainNode; end: number; buf: AudioBuffer }[] = [];
let nextGrain = 0, loopRate = 1, lastLoad = 0;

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
  const lp: Pack = vehicle === 'wagon' ? 'wagon' : pack;
  const strain = lastLoad > 0.9 && overrides[lp]?.struggle?.length;
  const buf = (strain ? overrides[lp]!.struggle![0] : overrides[lp]?.engine?.[0]) ?? null;
  if (loopPack !== lp) {
    for (const g of grains) { try { g.src.stop(); } catch { /* done */ } }
    grains = []; nextGrain = 0; loopPack = lp;
    if (loopGain) loopGain.disconnect();
    loopGain = null;
  }
  if (!buf) return null;
  if (!loopGain) { loopGain = ctx.createGain(); loopGain.gain.value = 0; loopGain.connect(master); }
  const t = ctx.currentTime;
  grains = grains.filter(g => g.end > t);
  // a recorded voice should be one voice: the kid pack plays the whole take straight through and only
  // overlaps briefly at the seam; switching between "engine" and "struggle" crossfades right away
  const solo = lp === 'kid';
  const live = grains[grains.length - 1];
  if (solo && live && live.buf !== buf && t < live.end - 0.3) {
    live.g.gain.cancelScheduledValues(t); live.g.gain.setValueAtTime(live.g.gain.value, t); live.g.gain.linearRampToValueAtTime(0, t + 0.25);
    try { live.src.stop(t + 0.3); } catch { /* */ }
    live.end = t + 0.3; nextGrain = t;
  }
  if (t >= nextGrain - 0.05) {
    const [a, b] = solo ? [0.02, buf.duration - 0.02] : sustainOf(buf);
    const len = solo ? b - a : Math.min(GRAIN, b - a);
    const start = Math.max(t, nextGrain);
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = loopRate * vp();
    const g = ctx.createGain();
    const real = len / loopRate, xf = Math.min(solo ? 0.2 : XF, real / 3);
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(1, start + xf);
    g.gain.setValueAtTime(1, start + real - xf); g.gain.linearRampToValueAtTime(0, start + real);
    src.connect(g); g.connect(loopGain);
    src.start(start, solo ? a : a + Math.random() * Math.max(0, b - a - len), len);
    grains.push({ src, g, end: start + real + 0.05, buf });
    nextGrain = start + real - xf;
  }
  return loopGain;
}

/** continuous engine voice; call every frame */
export function engine(rpm: number, load: number, on: boolean, reversing = false) {
  if (!ctx) return;
  const t = ctx.currentTime, L = Math.min(load, 1.5);
  lastLoad = L;
  const set = (p: AudioParam, v: number, tc = 0.06) => p.setTargetAtTime(v, t, tc);
  // a recorded loop, when there is one, replaces the synth engine for this pack
  const lg = engineLoop();
  const recorded = !!lg;
  if (lg && vehicle === 'wagon') {
    // wheels: silent at a standstill, rattling louder and quicker the faster it's pulled
    const sp = Math.max(0, (rpm - 0.2) / 0.8);
    loopRate = 0.8 + sp * 0.45;
    for (const g of grains) set(g.src.playbackRate, loopRate, 0.08);
    set(lg.gain, on ? Math.min(0.9, sp * 1.1) : 0, sp > 0.02 ? 0.08 : 0.15);
  } else if (lg) {
    loopRate = pack === 'kid' ? 0.94 + rpm * 0.16 + L * 0.04 : pack === 'small' ? 0.8 + rpm * 0.6 - L * 0.08 : 0.75 + rpm * 0.5 - L * 0.1;
    for (const g of grains) set(g.src.playbackRate, loopRate * vp(), 0.08);
    const kidQuiet = pack === 'kid' && (rpm < 0.2 || voiceBusy(t));   // moving only — and one sound per mouth
    set(lg.gain, on && !kidQuiet ? (pack === 'kid' ? 0.45 + rpm * 0.4 : 0.35 + rpm * 0.45 + L * 0.1) : 0, 0.08);
  }
  if (recorded || vehicle === 'wagon') on = false;
  if (vehicle === 'wagon') reversing = false;   // no beeper on a cart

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

  // ── reverse alarm (the kid's "beep… beep…" is a voice action: see the voice bus)
  if (vehicle === 'wagon') { /* a cart has no reversing beeper */ }
  else if (pack === 'kid' && overrides.kid?.reverse) {
    if (reversing && on !== undefined && (recorded || on)) voiceAction('reverse', true);
    else if (!reversing) voiceRelease('reverse');
  } else if ((on || recorded) && reversing && t > nextBeep) {
    nextBeep = t + (pack === 'kid' ? 1.1 : 0.9);
    if (overrides[pack]?.reverse) {
      if (!revSrc) {
        const b = overrides[pack]!.reverse![0];
        revSrc = ctx.createBufferSource(); revSrc.buffer = b; revSrc.loop = true; revSrc.playbackRate.value = vp();
        revGain = ctx.createGain(); revGain.gain.value = 0.7;
        revSrc.connect(revGain); revGain.connect(master); revSrc.start();
      }
      nextBeep = t + 0.2;
    }
    else if (pack === 'big') beep(1000, 0.45, 0.07, 'square');
    else if (pack === 'small') beep(2600, 0.25, 0.035, 'sine');
    else voice(330, 360, 0.16, 'i', 0.12);          // kid going "beep… beep…"
  }
  if (!reversing) {
    nextBeep = 0;
    if (revSrc && revGain) { const s0 = revSrc; revGain.gain.setTargetAtTime(0, t, 0.08); setTimeout(() => { try { s0.stop(); } catch { /* */ } }, 400); revSrc = null; revGain = null; }
  }
}
let revSrc: AudioBufferSourceNode | null = null, revGain: GainNode | null = null;

// ───────── kid voice bus: one mouth, one sound at a time ─────────
// The engine "brrr" is the bed. Any action takes the mouth over (the engine ducks out) and is guaranteed
// a minimum hold; after that, something at least as important can cut in. Lower-priority actions that
// arrive while a higher one is still holding are simply not said.
const VOICE_EVS = new Set<Ev>(['shift', 'clunk', 'stall', 'horn', 'tip', 'place', 'win', 'reverse']);
const PRIO: Partial<Record<Ev, number>> = { win: 9, stall: 6, clunk: 4, reverse: 3, place: 3, horn: 2, shift: 2, tip: 2 };
const HOLD: Partial<Record<Ev, number>> = { reverse: 1.7, win: 99, stall: 99 };
let cur: { ev: string; prio: number; src: AudioBufferSourceNode; g: GainNode; minEnd: number; end: number; releasing: boolean } | null = null;

function voiceBusy(t: number) { return !!cur && t < cur.end; }

function voiceStop(t: number) {
  if (!cur) return;
  const c = cur; cur = null;
  c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + 0.06);
  try { c.src.stop(t + 0.08); } catch { /* */ }
}

/** returns true if the action got the mouth */
function voiceAction(ev: Ev, loop = false): boolean { return voiceTake(ev, overrides[pack]?.[ev], PRIO[ev] ?? 1, loop); }

/** any recorded take on the voice bus (a machine noise, or a toy's line: see say()) */
function voiceTake(ev: string, takes: AudioBuffer[] | undefined, prio: number, loop = false): boolean {
  if (!ctx) return false;
  const t = ctx.currentTime;
  if (cur && t >= cur.end) cur = null;
  if (cur && cur.ev === ev && loop) { cur.releasing = false; return true; }   // still beeping
  if (cur && t < cur.minEnd && prio <= cur.prio) return false;
  const buf = takes?.length ? takes[Math.floor(Math.random() * takes.length)] : null;
  if (!buf) return false;
  voiceStop(t);
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = loop;
  const g = ctx.createGain(); g.gain.value = ev === 'reverse' ? 0.75 : 0.9;
  src.connect(g); g.connect(master); src.start(t);
  const hold = Math.min(buf.duration, HOLD[ev as Ev] ?? 0.7);
  cur = { ev, prio, src, g, minEnd: t + hold, end: loop ? Infinity : t + buf.duration, releasing: false };
  src.onended = () => { if (cur && cur.src === src) cur = null; };
  return true;
}

/** a held action (reversing) let go: stop now, or once its minimum hold is up */
function voiceRelease(ev: Ev) {
  if (!ctx || !cur || cur.ev !== ev) return;
  const t = ctx.currentTime;
  if (t >= cur.minEnd) voiceStop(t);
  else if (!cur.releasing) {
    cur.releasing = true;
    const c = cur, at = cur.minEnd;
    c.g.gain.setValueAtTime(c.g.gain.value, at); c.g.gain.linearRampToValueAtTime(0, at + 0.08);
    try { c.src.stop(at + 0.1); } catch { /* */ }
    c.end = at + 0.1;
  }
}

// ───────── sand: a quiet, continuous texture that follows how much sand is moving ─────────
let sandSrc: AudioBufferSourceNode | null = null, sandGain: GainNode | null = null, sandPack: Pack | null = null, sandLevel = 0;
/** call every frame with the amount of sand moved per second (terrain units) */
export function sand(rate: number, on: boolean) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (sandPack !== pack) {
    if (sandSrc) { try { sandSrc.stop(); } catch { /* */ } }
    sandSrc = null; sandPack = pack;
    let buf = overrides[pack]?.slide?.[0] ?? null;
    if (!buf) {   // synth fallback: soft filtered noise
      const n = ctx.sampleRate * 2; buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    }
    sandSrc = ctx.createBufferSource(); sandSrc.buffer = buf; sandSrc.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = pack === 'big' ? 700 : 2500; f.Q.value = 0.6;
    if (!sandGain) { sandGain = ctx.createGain(); sandGain.gain.value = 0; sandGain.connect(master); }
    sandSrc.connect(f); f.connect(sandGain); sandSrc.start();
  }
  const want = on ? (pack === 'big' ? 0.3 : pack === 'small' ? 0.22 : 0.14) * (1 - Math.exp(-rate / 300)) : 0;
  sandLevel += (want - sandLevel) * (want > sandLevel ? 0.25 : 0.06);   // quick in, slow tail
  sandGain!.gain.setTargetAtTime(sandLevel, t, 0.05);
}

// ───────── stone: impacts by energy, and a grinding bed while rocks are being shoved ─────────
let grindSrc: AudioBufferSourceNode | null = null, grindGain: GainNode | null = null, grindPack: Pack | null = null, grindLevel = 0;
/** a rock hit something: energy ~ mass x speed^2 */
export function rockHit(energy: number) {
  if (!ctx || energy < 0.002) return;
  const now = ctx.currentTime;
  if (now - (lastPlayed.rock ?? -9) < 0.07) return;
  lastPlayed.rock = now;
  const takes = overrides[pack]?.rock;
  const buf = takes?.length ? takes[Math.floor(Math.random() * takes.length)] : null;
  const vol = Math.min(1, Math.sqrt(energy / (pack === 'big' ? 0.25 : pack === 'small' ? 0.12 : 0.05)));
  if (!buf) { noise(0.25, 160, vol, 'lowpass'); return; }
  const src = ctx.createBufferSource(); src.buffer = buf;
  src.playbackRate.value = 0.9 + Math.random() * 0.2 - Math.min(0.15, energy * 0.2);   // bigger hits sound lower
  const g = ctx.createGain(); g.gain.value = vol * (pack === 'kid' ? 0.6 : 0.95);
  src.connect(g); g.connect(master); src.start();
}
/** call every frame with how hard rocks are being scraped along the ground */
export function grind(level: number, on: boolean) {
  if (!ctx) return;
  if (grindPack !== pack) {
    if (grindSrc) { try { grindSrc.stop(); } catch { /* */ } }
    grindSrc = null; grindPack = pack;
    const buf = overrides[pack]?.grind?.[0];
    if (buf) {
      grindSrc = ctx.createBufferSource(); grindSrc.buffer = buf; grindSrc.loop = true;
      if (!grindGain) { grindGain = ctx.createGain(); grindGain.gain.value = 0; grindGain.connect(master); }
      grindSrc.connect(grindGain); grindSrc.start();
    }
  }
  if (!grindGain) return;
  const want = on ? Math.min(pack === 'kid' ? 0.35 : 0.7, level * (pack === 'big' ? 2.2 : 3)) : 0;
  grindLevel += (want - grindLevel) * (want > grindLevel ? 0.3 : 0.08);
  grindGain.gain.setTargetAtTime(grindLevel, ctx.currentTime, 0.05);
  if (grindSrc) grindSrc.playbackRate.setTargetAtTime(0.85 + Math.min(0.3, level), ctx.currentTime, 0.1);
}

// ───────── water: rain hiss, sloshing when a machine wades, running water while a flood is on ─────────
type WLoop = { g: GainNode; level: number };
let wLoops: { rain: WLoop; wade: WLoop; flow: WLoop } | null = null;
function noiseLoop(filters: [BiquadFilterType, number, number][], lfoHz = 0, lfoDepth = 0): WLoop {
  const c = ctx!, n = c.sampleRate * 3, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  let node: AudioNode = src;
  for (const [type, f, q] of filters) { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; node.connect(b); node = b; }
  const wob = c.createGain(); wob.gain.value = 1 - lfoDepth;
  if (lfoHz) { const o = c.createOscillator(), og = c.createGain(); o.frequency.value = lfoHz; og.gain.value = lfoDepth; o.connect(og); og.connect(wob.gain); o.start(); }
  const g = c.createGain(); g.gain.value = 0;
  node.connect(wob); wob.connect(g); g.connect(master); src.start();
  return { g, level: 0 };
}
/** call every frame: rain 0..1, wade 0..1 (how hard a machine is ploughing through water), flow 0..1 */
export function waterSound(rain: number, wade: number, flow: number, on: boolean) {
  if (!ctx) return;
  if (!wLoops) {
    if (!on || rain + wade + flow <= 0) return;
    wLoops = {
      rain: noiseLoop([['highpass', 1400, 0.5], ['lowpass', 7500, 0.5]], 0.3, 0.15),
      wade: noiseLoop([['lowpass', pack === 'big' ? 420 : 700, 0.8]], 2.3, 0.6),
      flow: noiseLoop([['bandpass', pack === 'kid' ? 1800 : 900, 0.6]], 0.7, 0.35),
    };
  }
  const big = pack === 'big' ? 1.3 : 1;
  const set = (l: WLoop, want: number) => { l.level += (want - l.level) * 0.08; l.g.gain.setTargetAtTime(l.level, ctx!.currentTime, 0.05); };
  set(wLoops.rain, on ? rain * 0.13 : 0);
  set(wLoops.wade, on ? wade * 0.32 * big : 0);
  set(wLoops.flow, on ? flow * 0.06 : 0);
}
/** something hit the water: size 0..1 */
export function splash(size: number) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - (lastPlayed.splash ?? -9) < 0.09) return;
  lastPlayed.splash = now;
  const v = Math.min(1, size), low = pack === 'big' ? 0.6 : pack === 'small' ? 0.8 : 1;
  noise(0.18 + v * 0.35, (900 + Math.random() * 700) * low, 0.12 + v * 0.3, 'bandpass', 0.9);
  if (v > 0.35) noise(0.3 + v * 0.3, 260 * low, v * 0.35, 'lowpass', 0.7);   // the deeper "plunk" of a big load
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
  // a hand-pulled cart: no motor, no gearbox, no beeper — just metal and wheels
  wagon: {
    shift: () => {}, stall: () => noise(0.12, 900, 0.3), plop: (v = 0.3) => noise(0.12, 700, v),
    clunk: () => { noise(0.1, 1400, 0.6); noise(0.2, 600, 0.4, 'bandpass', 4, 0.02); },
    horn: () => { beep(2100, 0.25, 0.05, 'sine'); beep(2100, 0.25, 0.05, 'sine', 0.18); },
    slide: (a = 0.5) => noise(0.25, 500, Math.min(0.25, a * 0.4)), win: () => jingle(0.6),
    tip: () => noise(0.6, 1800, 0.2, 'bandpass', 3), place: () => noise(0.12, 260, 0.7),
    reverse: () => {}, engine: () => {}, struggle: () => {}, rock: () => noise(0.25, 160, 0.9, 'lowpass'), grind: () => {},
    load: () => { noise(0.15, 300, 0.7, 'lowpass'); noise(0.3, 1500, 0.2, 'bandpass', 2, 0.03); },
  },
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
    struggle: () => {},
    rock: () => noise(0.25, 160, 0.9, 'lowpass'),
    grind: () => {},
    load: () => noise(0.15, 500, 0.5),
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
    struggle: () => {},
    rock: () => noise(0.25, 160, 0.9, 'lowpass'),
    grind: () => {},
    load: () => noise(0.15, 500, 0.5),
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
    struggle: () => {},
    rock: () => noise(0.25, 160, 0.9, 'lowpass'),
    grind: () => {},
    load: () => noise(0.15, 500, 0.5),
  },
};

function jingle(vol: number, delay = 0) {
  [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.35, 0.15 * vol, 'triangle', delay + i * 0.12));
}

// ───────── the toys' lines (sound.say): the kid doing the voices ─────────
// A recording wins if the manifest lists one (public/audio/kid/<line>.m4a, see PROMPTS.md); otherwise it's a few
// pitched voice syllables, same mouth as the machine noises: cheap, short and silly.
const SAY: Record<string, () => void> = {
  roar: () => { voice(190, 110, 0.55, 'a', 0.3, 0, 26); noise(0.5, 380, 0.22, 'lowpass', 1, 0.02, 24); },          // "RAWWRR"
  arrr: () => voice(250, 190, 0.55, 'a', 0.26, 0, 22),                                                             // "arrrr!"
  lava: () => { voice(290, 300, 0.1, 'o', 0.18); voice(300, 310, 0.08, 'i', 0.16, 0.12); voice(330, 340, 0.16, 'a', 0.24, 0.24); voice(300, 220, 0.3, 'a', 0.24, 0.42); }, // "floor is LA-VA!"
  hothot: () => { for (let i = 0; i < 3; i++) voice(440 + i * 30, 390 + i * 30, 0.1, 'o', 0.22, i * 0.15); },       // "hot hot hot!"
  wooo: () => { voice(260, 520, 0.35, 'u', 0.2); voice(520, 300, 0.4, 'u', 0.2, 0.33, 6); },                       // "wooo-ooo" (a saucer)
  eep: () => voice(620, 940, 0.12, 'i', 0.2),                                                                      // "eep!"
  boing: () => { voice(200, 520, 0.08, 'o', 0.2); voice(520, 240, 0.3, 'o', 0.18, 0.08, 14); },                    // "boi-oi-oing"
  chomp: () => { voice(270, 160, 0.13, 'o', 0.3); noise(0.08, 900, 0.4, 'bandpass', 2, 0.09); },                   // "CHOMP"
  timber: () => { voice(300, 310, 0.12, 'i', 0.22); voice(270, 170, 0.6, 'e', 0.24, 0.15, 24); },                  // "tim-BERRR"
  beepboop: () => { voice(540, 560, 0.1, 'i', 0.2); voice(380, 360, 0.14, 'u', 0.2, 0.14); },                      // "beep boop"
  kaboom: () => { voice(290, 310, 0.08, 'a', 0.25); noise(0.7, 170, 0.9, 'lowpass', 1, 0.09); voice(170, 85, 0.5, 'u', 0.26, 0.1); }, // "ka-BOOM"
  neeow: () => { voice(380, 900, 0.28, 'i', 0.2); voice(900, 330, 0.45, 'o', 0.2, 0.26); },                        // "nnneeeeow"
  byee: () => { voice(300, 340, 0.12, 'a', 0.2); voice(420, 540, 0.45, 'i', 0.2, 0.12); },                         // "bye-eee!"
  tide: () => { voice(330, 340, 0.1, 'i', 0.17); voice(300, 300, 0.1, 'u', 0.17, 0.12); voice(360, 250, 0.42, 'a', 0.22, 0.26); noise(0.7, 1300, 0.1, 'bandpass', 0.7, 0.2); }, // "here comes the TIDE" + a wave
  bugle: () => { [0, 0.13, 0.26].forEach(d => voice(392, 392, 0.1, 'a', 0.2, d)); voice(523, 523, 0.5, 'a', 0.22, 0.39); }, // "da-da-da-DAA!"
  pchoo: () => { noise(0.12, 2400, 0.3, 'bandpass', 1); voice(300, 170, 0.2, 'u', 0.18, 0.05); },                  // "pchoo!"
  strike: () => { voice(420, 480, 0.3, 'ae', 0.22); voice(480, 380, 0.25, 'i', 0.2, 0.28); noise(0.06, 3000, 0.2, 'highpass', 1, 0.52); }, // "STRIIIKE!"
  shh: () => noise(0.7, 4200, 0.2, 'bandpass', 0.8),                                                               // "shhhh"
};
const saidAt: Record<string, number> = {};
/** a toy shouts a line: the recording if there is one (on the kid's voice bus, quite important), else the synth */
export function say(line: string) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (now - (saidAt[line] ?? -9) < 0.25) return;   // the same line twice in a blink is one shout
  saidAt[line] = now;
  const takes = (overrides.kid as Record<string, AudioBuffer[]> | undefined)?.[line];
  if (takes?.length && voiceTake('say:' + line, takes, 5)) return;
  (SAY[line] ?? (() => voice(330, 440, 0.2, 'o', 0.2)))();                       // anything else: "ooh!"
}

const lastPlayed: Partial<Record<Ev | 'splash', number>> = {};
const MIN_GAP: Partial<Record<Ev, number>> = { slide: 1.4, plop: 0.35, tip: 1.2, clunk: 0.15 };
function play(ev: Ev, a?: number) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (pack === 'kid' && vehicle !== 'wagon' && VOICE_EVS.has(ev) && overrides.kid?.[ev]?.length) { voiceAction(ev); return; }
  if (now - (lastPlayed[ev] ?? -9) < (MIN_GAP[ev] ?? 0)) return;
  lastPlayed[ev] = now;
  const pk = packFor(ev);
  const takes = overrides[pk]?.[ev];
  const buf = takes?.length ? takes[Math.floor(Math.random() * takes.length)] : null;
  if (buf) {
    // long recorded clips shouldn't stack up on top of themselves
    if (ev === 'clunk' || ev === 'place' || ev === 'stall' || ev === 'win') lastPlayed[ev] = now + buf.duration * 0.8 / vp() - (MIN_GAP[ev] ?? 0);
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = vp();
    const g = ctx.createGain();
    g.gain.value = (ev === 'slide' || ev === 'plop' ? Math.min(1, (a ?? 0.5) * 2) : 1) * (ev === 'reverse' ? 0.5 : ev === 'slide' ? 0.6 : ev === 'plop' && pack === 'kid' ? 0.35 : 0.9);
    s.connect(g); g.connect(master); s.start();
    return;
  }
  SYNTH[pk][ev](a);
}

/**
 * Pitch-shift without changing duration: WSOLA time-stretch by k (keeps pitch), then resample by 1/k
 * (raises pitch by k, restores length). Good enough for mouth noises; runs once per clip at load.
 */
function pitchShift(b: AudioBuffer, k: number): AudioBuffer {
  if (!ctx) return b;
  const x = b.getChannelData(0), sr = b.sampleRate;
  const N = 1024 * Math.max(1, Math.round(sr / 44100)), Hs = N / 2, Ha = Hs / k, tol = Math.floor(N / 3);
  const frames = Math.max(1, Math.floor((x.length - N - tol) / Ha));
  const outLen = frames * Hs + N;
  const y = new Float32Array(outLen), wsum = new Float32Array(outLen);
  const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  let prev = 0;
  for (let m = 0; m < frames; m++) {
    const nominal = Math.round(m * Ha);
    let best = nominal;
    if (m > 0) {
      // pick the offset whose start best continues the previous grain's natural successor
      const want = prev + Hs; let bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 4) {
        const c0 = nominal + d; if (c0 < 0 || c0 + N > x.length || want + Hs > x.length) continue;
        let c = 0; for (let i = 0; i < Hs; i += 4) c += x[c0 + i] * x[want + i];
        if (c > bestC) { bestC = c; best = c0; }
      }
    }
    best = Math.max(0, Math.min(x.length - N, best));
    const o = m * Hs;
    for (let i = 0; i < N; i++) { y[o + i] += x[best + i] * w[i]; wsum[o + i] += w[i]; }
    prev = best;
  }
  for (let i = 0; i < outLen; i++) if (wsum[i] > 1e-3) y[i] /= wsum[i];
  // resample: read the stretched signal k× faster
  const n = Math.max(1, Math.floor(outLen / k));
  const out = ctx.createBuffer(1, n, sr), z = out.getChannelData(0);
  for (let i = 0; i < n; i++) { const t = i * k, i0 = Math.floor(t), f = t - i0; z[i] = (y[i0] ?? 0) * (1 - f) + (y[i0 + 1] ?? 0) * f; }
  return out;
}

function levelRms(b: AudioBuffer, target: number): AudioBuffer {
  const d = b.getChannelData(0);
  let a = 0; for (let i = 0; i < d.length; i++) a += d[i] * d[i];
  const rms = Math.sqrt(a / Math.max(1, d.length));
  if (rms < 1e-5) return b;
  const g = Math.min(6, target / rms);
  for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i] * g)); }
  return b;
}

function resetNodes() {
  grains = []; nextGrain = 0; loopGain = null; loopPack = null;
  wLoops = null;
  sandSrc = null; sandGain = null; sandPack = null; sandLevel = 0;
  grindSrc = null; grindGain = null; grindPack = null; grindLevel = 0;
  revSrc = null; revGain = null; cur = null;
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
  const out = ctx.createBuffer(b.numberOfChannels, e - a + 1, b.sampleRate);
  const norm = peak > 0 ? Math.min(8, 0.8 / peak) : 1;   // phone recordings come in quiet
  for (let c = 0; c < b.numberOfChannels; c++) {
    const seg = b.getChannelData(c).slice(a, e + 1);
    for (let i = 0; i < seg.length; i++) seg[i] *= norm;
    out.copyToChannel(seg, c);
  }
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
        const res = await fetch(`${base}${p}/${ev.includes('.') ? ev : ev + '.mp3'}`);
        if (!res.ok || !ctx) continue;
        let buf = trim(await ctx.decodeAudioData(await res.arrayBuffer()));
        if (p === 'kid' && ev.endsWith('.m4a') && voicePitch !== 1) buf = pitchShift(buf, voicePitch);
        const key = ev.replace(/\.[a-z0-9]+$/, '').replace(/_\d+$/, '') as Ev;
        // continuous beds are levelled by loudness (RMS), not peak, so every pack's engine sits at the same level
        if (key === 'engine' || key === 'struggle' || key === 'grind' || key === 'slide') buf = levelRms(buf, key === 'slide' ? 0.12 : 0.2);
        ((overrides[p as Pack] ??= {})[key] ??= []).push(buf);
      }
    }
  } catch { /* no recordings: synth only */ }
}

export const sfx = {
  /** a bucketful landing in a hauler: the cart's tub rings, a truck bed thuds */
  load: (wagon: boolean) => { if (!ctx) return; const b = wagon ? overrides.wagon?.load?.[0] : null; if (b) { const s0 = ctx.createBufferSource(); s0.buffer = b; const g = ctx.createGain(); g.gain.value = 0.7; s0.connect(g); g.connect(master); s0.start(); } else SYNTH[wagon ? 'wagon' : pack].load(); },
  shift: () => play('shift'),
  clunk: () => play('clunk'),
  stall: () => play('stall'),
  plop: (v = 0.3) => play('plop', v),
  horn: () => play('horn'),
  slide: (amt: number) => play('slide', amt),
  win: () => play('win'),
  tip: () => play('tip'),
  place: () => play('place'),
  /** a toy's line: "roar", "arrr", "kaboom"… (see say) */
  say: (line: string) => say(line),
};
