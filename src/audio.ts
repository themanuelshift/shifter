// Procedural sound, three packs that follow the tier:
//   kid   — Sandbox: a kid doing the machine noises with their mouth ("brrrrm", "nyeow", "beep beep")
//   small — Backyard: buzzy little single-cylinder engines, chirpy reverse beeper
//   big   — Job Site: deep diesel, turbo whistle, hydraulic whine, air horn, reverse alarm
// Any one-shot can be replaced by a recorded file: list it in public/audio/manifest.json as
// { "kid": ["horn", "win"], ... } and drop public/audio/kid/horn.mp3 next to it.
// The kid pack also carries the developer's mouth cues (any name in the manifest: "eep", "letssee", "sea"…), played
// three ways: say() on the one-mouth voice bus, fx() as overlapping one-shots, loop() as beds a toy keeps alive.

export type Pack = 'kid' | 'small' | 'big' | 'wagon';
type Ev = 'shift' | 'clunk' | 'stall' | 'plop' | 'horn' | 'slide' | 'win' | 'tip' | 'place' | 'reverse' | 'engine' | 'struggle' | 'rock' | 'grind' | 'load';
const EVS = new Set<string>(['shift', 'clunk', 'stall', 'plop', 'horn', 'slide', 'win', 'tip', 'place', 'reverse', 'engine', 'struggle', 'rock', 'grind', 'load']);

let ctx: BaseAudioContext | null = null;
let master: GainNode, limiter: DynamicsCompressorNode, outBus: GainNode, meter: AnalyserNode | null = null;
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
  // the master bus ends in a gentle limiter, so mouth noises piling up get squeezed under full scale instead of
  // clipping. It only touches peaks over -6 dBFS (normal play stays under that); the browser's built-in make-up gain
  // (+2.1 dB at these settings, measured with tools/sound) is taken back off, so everything else plays as loud as before
  limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.25;
  outBus = ctx.createGain(); outBus.gain.value = 10 ** (-2.1 / 20);
  master = ctx.createGain(); master.gain.value = 0.5;
  master.connect(limiter); limiter.connect(outBus); outBus.connect(ctx.destination);
  meter = null;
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
    if (reversing && on !== undefined && (recorded || on)) {
      const was = !!cur && cur.ev === 'reverse' && t < cur.end;
      if (voiceAction('reverse', true) && !was) note('say', 'reverse');   // (logged when it starts beeping)
    } else if (!reversing) voiceRelease('reverse');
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
// The engine "brrr" is the bed. Anything said takes the mouth over (the engine ducks out). Who gets the mouth:
// - a machine noise ("nyeow", "bonk", "beep beep") is protected for a moment (0.7 s, or its HOLD), then anything can
//   cut in (the old rule, unchanged);
// - a spoken line (say) is protected for its whole length, up to 2 s: in that time only something MORE important
//   cuts in. A long line's tail (past 2 s: a snore, "home sweet home") can be taken over by something AS important,
//   and fades out under it. Something less important never cuts a line: it's dropped, or waits its turn if it
//   asked to (say(name, { wait })).
// A cut fades the old sound out quickly; one replaced on the very frame it started is never heard at all.
const VOICE_EVS = new Set<Ev>(['shift', 'clunk', 'stall', 'horn', 'tip', 'place', 'win', 'reverse']);
const PRIO: Partial<Record<Ev, number>> = { win: 9, stall: 6, clunk: 4, reverse: 3, place: 3, horn: 2, shift: 2, tip: 2 };
const HOLD: Partial<Record<Ev, number>> = { reverse: 1.7, win: 99, stall: 99 };
const LINE_HOLD = 2;
let cur: { ev: string; prio: number; floor: number; line: boolean; src: AudioBufferSourceNode; g: GainNode; vol: number;
  start: number; minEnd: number; end: number; releasing: boolean } | null = null;

function voiceBusy(t: number) { return !!cur && t < cur.end; }

function voiceStop(t: number) {
  if (!cur) return;
  const c = cur; cur = null;
  c.g.gain.cancelScheduledValues(t);
  if (t - c.start < 0.03) { c.g.gain.setValueAtTime(0, t); try { c.src.stop(t); } catch { /* */ } return; }
  const fade = c.line ? 0.12 : 0.06;
  c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.linearRampToValueAtTime(0, t + fade);
  try { c.src.stop(t + fade + 0.02); } catch { /* */ }
}

/** could something this important have the mouth right now? */
function mouthFor(prio: number, t: number) {
  if (cur && t >= cur.end) cur = null;
  return !cur || (t < cur.minEnd ? prio > cur.prio : prio >= cur.floor);
}

/** returns true if the action got the mouth */
function voiceAction(ev: Ev, loop = false): boolean { return voiceTake(ev, overrides[pack]?.[ev], PRIO[ev] ?? 1, loop); }

/** a machine noise's recorded take on the voice bus */
function voiceTake(ev: string, takes: AudioBuffer[] | undefined, prio: number, loop = false): boolean {
  if (!ctx) return false;
  const t = ctx.currentTime;
  if (cur && t >= cur.end) cur = null;
  if (cur && cur.ev === ev && loop) { cur.releasing = false; return true; }   // still beeping
  if (!mouthFor(prio, t)) return false;
  const buf = takes?.length ? takes[Math.floor(Math.random() * takes.length)] : null;
  if (!buf) return false;
  voiceStart(ev, buf, prio, loop, false, ev === 'reverse' ? 0.75 : 0.9);
  return true;
}

function voiceStart(ev: string, buf: AudioBuffer, prio: number, loop: boolean, line: boolean, vol: number, rate = 1) {
  const c = ctx!, t = c.currentTime;
  voiceStop(t);
  const src = c.createBufferSource(); src.buffer = buf; src.loop = loop; src.playbackRate.value = rate;
  const g = c.createGain(); g.gain.value = vol;
  src.connect(g); g.connect(master); src.start(t);
  const len = buf.duration / rate;
  const hold = line ? Math.min(len, LINE_HOLD) : Math.min(buf.duration, HOLD[ev as Ev] ?? 0.7);
  cur = { ev, prio, floor: line ? prio : 0, line, src, g, vol, start: t, minEnd: t + hold, end: loop ? Infinity : t + len, releasing: false };
  src.onended = () => { if (cur && cur.src === src) cur = null; };
}

/** dip whatever's being said (the win cheer under the stars' dings) to `level` for `secs`, then back up */
export function duckVoice(level: number, secs: number) {
  if (!ctx || !cur || ctx.currentTime >= cur.end) return;
  const g = cur.g.gain, t = ctx.currentTime, v = cur.vol;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(v * level, t + 0.15); g.setValueAtTime(v * level, t + secs); g.linearRampToValueAtTime(v, t + secs + 0.35);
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
  // the kid's mouth: "plish!" for a little one, "KER-SPLOOSH!" for a big one (until they've loaded, the synth)
  if (pack === 'kid') {
    const big = size >= 0.5;
    if (fx(big ? 'bigsplash' : 'splash', { gain: big ? 0.6 + Math.min(1, size) * 0.4 : 0.35 + size * 0.9 })) { lastPlayed.splash = now; return; }
    if (now - (fxAt[big ? 'bigsplash' : 'splash'] ?? -9) < 0.4) return;   // (one just played: the throttle, not a gap to fill)
  }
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
  // "da-da-da-DAA!" (as loud as a said line: it stands in for bugle.m4a, which came in clipped, over the march; the
  // short "da"s louder still, or they're lost under the march's steps)
  bugle: () => { [0, 0.13, 0.26].forEach(d => voice(392, 392, 0.1, 'a', 1.0, d)); voice(523, 523, 0.5, 'a', 0.9, 0.39); },
  pchoo: () => { noise(0.12, 2400, 0.3, 'bandpass', 1); voice(300, 170, 0.2, 'u', 0.18, 0.05); },                  // "pchoo!"
  strike: () => { voice(420, 480, 0.3, 'ae', 0.22); voice(480, 380, 0.25, 'i', 0.2, 0.28); noise(0.06, 3000, 0.2, 'highpass', 1, 0.52); }, // "STRIIIKE!"
  shh: () => noise(0.7, 4200, 0.2, 'bandpass', 0.8),                                                               // "shhhh"
};
// ───────── what played: a ring buffer for tests and agents (window.__shifter.soundLog) ─────────
// say / fx / synth / loop-start / loop-stop played (or stopped); wait = queued for the mouth; drop = the mouth was
// busy (or a wait ran out); miss = recorded but not loaded yet (it's loading now); silent = no recording of that name
export type SoundKind = 'say' | 'fx' | 'loop-start' | 'loop-stop' | 'synth' | 'wait' | 'drop' | 'miss' | 'silent';
export const soundLog: { t: number; name: string; kind: SoundKind; take?: number }[] = [];
const counts: Record<string, Partial<Record<SoundKind, number>>> = {};
const quietLogAt: Record<string, number> = {};
function note(kind: SoundKind, name: string, take?: number) {
  const t = performance.now() / 1000;
  if (kind === 'miss' || kind === 'silent') {   // (a loop asked for every frame shouldn't flood the log)
    if (t - (quietLogAt[name] ?? -9) < 1) return;
    quietLogAt[name] = t;
  }
  soundLog.push(take === undefined ? { t: +t.toFixed(3), name, kind } : { t: +t.toFixed(3), name, kind, take });
  if (soundLog.length > 600) soundLog.splice(0, 100);
  const c = (counts[name] ??= {}); c[kind] = (c[kind] ?? 0) + 1;
}
/** how often each sound played (say, fx, synth, loop-start); `all` breaks it down by kind, drops and misses too */
export function soundStats(all = false) {
  if (all) return structuredClone(counts);
  const out: Record<string, number> = {};
  for (const [n, c] of Object.entries(counts)) { const k = (c.say ?? 0) + (c.fx ?? 0) + (c.synth ?? 0) + (c['loop-start'] ?? 0); if (k) out[n] = k; }
  return out;
}

/** a take of a recorded cue: the one asked for (ordered cues: ding low/mid/high, countdown 3-2-1-GO, lap two/last),
 *  else a random one, never the same one twice in a row. Null while it's still loading (and that hurries it along) */
function pick(c: Cue, take?: number): [AudioBuffer, number] | null {
  if (c.st !== READY) { need(c); return null; }
  if (take !== undefined) {
    const i = Math.max(0, Math.min(c.bufs.length - 1, Math.floor(take)));
    return c.bufs[i] ? [c.bufs[i]!, i] : null;
  }
  const ok: number[] = []; c.bufs.forEach((b, i) => { if (b) ok.push(i); });
  if (!ok.length) return null;
  let i = ok[Math.floor(Math.random() * ok.length)];
  if (ok.length > 1 && i === c.last) i = ok[(ok.indexOf(i) + 1 + Math.floor(Math.random() * (ok.length - 1))) % ok.length];
  c.last = i;
  return [c.bufs[i]!, i];
}
const kidCue = (name: string) => bank.kid?.[name];

export interface SayOpts {
  /** who gets the mouth (default 5, a toy's line): 1 chatter while you build · 2-4 the machines' own noises ·
   *  4.5 "let's see" · 5 toy lines · 6 the game talking to you · 9 the win cheer. Higher cuts in; equal never does */
  prio?: number;
  /** an ordered take (0-based): ding 0-2 low/mid/high, countdown 0-3 three/two/one/GO, lap 0-1 lap two/last lap */
  take?: number;
  gain?: number;
  /** playback rate: pitch and speed together (0.85 a bigger voice, 1.15 a smaller one) */
  rate?: number;
  /** if the mouth's busy, wait up to this many seconds for it (instead of not saying it at all) */
  wait?: number;
}
const saidAt: Record<string, number> = {};
const waiting: { line: string; o: SayOpts; prio: number; until: number }[] = [];
/** a line on the kid's one-mouth voice bus: the recording, or (still loading) the old synth for the toys' first
 *  18 lines; any other name with nothing to play stays quiet. True if it played or is waiting its turn */
export function say(line: string, o: SayOpts = {}): boolean {
  if (!ctx) { note('miss', line); return false; }
  const now = ctx.currentTime;
  if (now - (saidAt[line] ?? -9) < 0.25) return false;   // the same line twice in a blink is one shout
  const prio = o.prio ?? 5, c = kidCue(line);
  if (c?.st === READY && c.bufs.some(Boolean)) {
    saidAt[line] = now;
    if (mouthFor(prio, now)) return sayNow(c, prio, o);
    if (o.wait) { waiting.push({ line, o, prio, until: now + o.wait }); note('wait', line); return true; }
    note('drop', line);
    return false;
  }
  if (c) need(c);
  const s = SAY[line];
  if (s) { saidAt[line] = now; s(); note('synth', line); return true; }
  note(c ? 'miss' : unknown(), line);
  return false;
}
/** no recording of that name (or the list of recordings hasn't come in yet) */
const unknown = (): SoundKind => (ls.manifest ? 'silent' : 'miss');
function sayNow(c: Cue, prio: number, o: SayOpts) {
  const p = pick(c, o.take);
  if (!p) return false;
  voiceStart('say:' + c.name, p[0], prio, false, true, 0.9 * (o.gain ?? 1), o.rate ?? 1);
  note('say', c.name, p[1]);
  return true;
}
/** lines waiting for the mouth: the most important (the first asked, among equals) gets it as soon as the rules let it */
function pumpWaiting(t: number) {
  for (let i = waiting.length - 1; i >= 0; i--) if (t > waiting[i].until) note('drop', waiting.splice(i, 1)[0].line);
  if (!waiting.length) return;
  let b = 0;
  for (let i = 1; i < waiting.length; i++) if (waiting[i].prio > waiting[b].prio) b = i;
  if (!mouthFor(waiting[b].prio, t)) return;
  const w = waiting.splice(b, 1)[0], c = kidCue(w.line);
  if (c) { saidAt[w.line] = t; sayNow(c, w.prio, w.o); }
}

// ───────── fx: one-shots that aren't the mouth (overlap freely, but never machine-gun) ─────────
export interface FxOpts { gain?: number; rate?: number; take?: number; /** override the cue's minimum gap (s) */ gap?: number }
// the shortest gap between two of the same cue: a toy firing it every frame gets one every this many seconds
const FX_GAP: Record<string, number> = { click: 0.06, ding: 0.1, hup: 0.12, crack: 0.12, fwip: 0.12, eep: 0.1, stomp: 0.15, bloop: 0.15,
  pchoo: 0.15, boing: 0.15, splash: 0.2, tiktik: 0.3, bigsplash: 0.35, sizzle: 0.35, crash: 0.4, creak: 0.5 };
const FX_VOL: Record<string, number> = { click: 0.5, hup: 0.7, tiktik: 0.7, bloop: 0.7, ding: 0.8 };
const fxAt: Record<string, number> = {};
let fxLive: { name: string; src: AudioBufferSourceNode; g: GainNode; end: number }[] = [];
/** a recorded cue as a plain one-shot: overlapping is fine, too-fast repeats are skipped. Silent if not recorded */
export function fx(name: string, o: FxOpts = {}): boolean {
  if (!ctx) { note('miss', name); return false; }
  const c = kidCue(name);
  if (!c) { note(unknown(), name); return false; }
  const now = ctx.currentTime;
  if (now - (fxAt[name] ?? -9) < (o.gap ?? FX_GAP[name] ?? 0.1)) return false;
  const p = pick(c, o.take);
  if (!p) { note('miss', name); return false; }
  fxAt[name] = now;
  // never more than three of one cue at once, or ten in all: the oldest gives way
  fxLive = fxLive.filter(f => f.end > now);
  const same = fxLive.filter(f => f.name === name);
  for (const f of [same.length >= 3 ? same[0] : null, fxLive.length >= 10 ? fxLive[0] : null]) {
    if (!f || !fxLive.includes(f)) continue;
    f.g.gain.setTargetAtTime(0, now, 0.01); try { f.src.stop(now + 0.05); } catch { /* */ }
    fxLive.splice(fxLive.indexOf(f), 1);
  }
  const rate = o.rate ?? 1;
  const src = ctx.createBufferSource(); src.buffer = p[0]; src.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.value = (FX_VOL[name] ?? 0.85) * (o.gain ?? 1);
  src.connect(g); g.connect(master); src.start(now);
  fxLive.push({ name, src, g, end: now + p[0].duration / rate });
  note('fx', name, p[1]);
  return true;
}

// ───────── toy loops: a bed (the sea, a snore, a saucer's hum) that plays while a toy keeps asking for it ─────────
// A toy calls loop(name, level) every frame it wants it; soundTick() (once a frame) fades out any that weren't asked
// for (gone within ~0.2 s), so a toy put down, a paused game, the result screen or the menu all go quiet by themselves.
const LOOP_VOL = 0.8;
type TLoop = { src: AudioBufferSourceNode; g: GainNode; want: number; rate: number; seen: boolean; quietAt: number; setG: number; setR: number };
const tLoops = new Map<string, TLoop>();
/** keep a recorded loop going this frame: level 0..1, rate bends the pitch (1 = as recorded) */
export function loop(name: string, level: number, rate = 1) {
  if (!ctx) return;
  let L = tLoops.get(name);
  if (!L) {
    if (!(level > 0.001)) return;
    const c = kidCue(name);
    if (!c) { note(unknown(), name); return; }
    const b = c.st === READY ? c.bufs.find(Boolean) : (need(c), null);
    if (!b) { note('miss', name); return; }
    const src = ctx.createBufferSource(); src.buffer = seamOf(b); src.loop = true; src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(g); g.connect(master); src.start();
    L = { src, g, want: 0, rate, seen: true, quietAt: 0, setG: 0, setR: rate };
    tLoops.set(name, L);
    note('loop-start', name, 0);
  }
  L.seen = true; L.want = Math.max(0, Math.min(1, level)); L.rate = rate;
}
function loopsTick(t: number) {
  const duck = cur?.line && t < cur.end ? 0.6 : 1;   // (a line being said sits on top of the bed)
  for (const [name, L] of tLoops) {
    if (L.seen) {
      L.quietAt = 0;
      const g = L.want * LOOP_VOL * duck;
      if (Math.abs(g - L.setG) > 0.004) { L.g.gain.setTargetAtTime(g, t, 0.06); L.setG = g; }
      if (Math.abs(L.rate - L.setR) > 0.002) { L.src.playbackRate.setTargetAtTime(L.rate, t, 0.08); L.setR = L.rate; }
    } else if (!L.quietAt) { L.quietAt = t; L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, 0.045); L.setG = 0; }
    else if (t - L.quietAt > 0.35) { try { L.src.stop(); } catch { /* */ } L.g.disconnect(); tLoops.delete(name); note('loop-stop', name); }
    L.seen = false;
  }
}
/** a loop's take made seamless: the last 0.15 s crossfaded over the start, so the end runs straight into the
 *  beginning, and levelled by loudness like the engine bed (made once per take, the first time it loops) */
const seams = new WeakMap<AudioBuffer, AudioBuffer>();
function seamOf(b: AudioBuffer): AudioBuffer {
  const hit = seams.get(b); if (hit) return hit;
  const sr = b.sampleRate, n = b.length, X = Math.min(Math.floor(sr * 0.15), Math.floor(n / 4)), len = n - X;
  const out = ctx!.createBuffer(1, len, sr), x = b.getChannelData(0), y = out.getChannelData(0);
  y.set(x.subarray(0, len));
  for (let i = 0; i < X; i++) { const u = (i / X) * Math.PI / 2; y[i] = x[i] * Math.sin(u) + x[len + i] * Math.cos(u); }
  let a = 0, pk = 0; for (let i = 0; i < len; i++) { a += y[i] * y[i]; pk = Math.max(pk, Math.abs(y[i])); }
  const rms = Math.sqrt(a / Math.max(1, len));
  if (rms > 1e-5) { const k = Math.min(0.15 / rms, 0.95 / pk); for (let i = 0; i < len; i++) y[i] *= k; }
  seams.set(b, out);
  return out;
}

/** once a frame: fades loops nobody asked for, and gives the mouth to whatever's waiting for it */
export function soundTick() {
  if (!ctx) return;
  const t = ctx.currentTime;
  loopsTick(t);
  pumpWaiting(t);
  if (meter) readMeter();
}

// ───────── the output meter (testing): how loud the sound effects came out, after the limiter ─────────
let meterBuf: Float32Array<ArrayBuffer> | null = null;
const met = { peak: 0, hot: 0, reduction: 0, reads: 0 };
function readMeter() {
  if (!meter) return;
  if (meterBuf?.length !== meter.fftSize) meterBuf = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(meterBuf);
  let pk = 0; for (let i = 0; i < meterBuf.length; i++) pk = Math.max(pk, Math.abs(meterBuf[i]));
  met.peak = Math.max(met.peak, pk); if (pk >= 0.99) met.hot++;
  met.reduction = Math.min(met.reduction, limiter.reduction); met.reads++;
}
/** testing: the loudest the sound effects got since the last call (0..1, after the limiter; music has its own bus),
 *  how many frames reached full scale, and the most the limiter took off (dB). The first call switches it on */
export function outputMeter() {
  const r = { peak: +met.peak.toFixed(3), hotFrames: met.hot, limiterDb: +met.reduction.toFixed(2), frames: met.reads };
  if (!meter && ctx) { meter = ctx.createAnalyser(); meter.fftSize = 2048; outBus.connect(meter); }
  met.peak = 0; met.hot = 0; met.reduction = 0; met.reads = 0;
  return r;
}

/** leaving a screen (or the tab): forget lines waiting for the mouth and fade every toy loop now */
export function hush() {
  waiting.length = 0;
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const L of tLoops.values()) { L.seen = false; if (!L.quietAt) { L.quietAt = t; L.g.gain.cancelScheduledValues(t); L.g.gain.setTargetAtTime(0, t, 0.045); L.setG = 0; } }
}

/** the player pressed G: the line being said fades out and nothing waiting gets its turn, so the toy run's own
 *  sounds (its opening line, or "let's see") have the mouth. Loops and machine noises carry on */
export function quiet() {
  waiting.length = 0;
  if (ctx && cur?.line) voiceStop(ctx.currentTime);
}

const lastPlayed: Partial<Record<Ev | 'splash', number>> = {};
const MIN_GAP: Partial<Record<Ev, number>> = { slide: 1.4, plop: 0.35, tip: 1.2, clunk: 0.15 };
function play(ev: Ev, a?: number) {
  if (!ctx) return;
  const now = ctx.currentTime;
  if (pack === 'kid' && vehicle !== 'wagon' && VOICE_EVS.has(ev) && overrides.kid?.[ev]?.length) { if (voiceAction(ev)) note('say', ev); return; }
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
    note('fx', ev);
    return;
  }
  SYNTH[pk][ev](a);
  note('synth', ev);
}

/**
 * The number crunching for one recording, self-contained (no outside names, just Math) so it can run in a worker
 * (see crunch()). In order, exactly as it always ran on the main thread:
 * - refuse (strict: the kid's own recordings): one that came in clipped all through (more than 0.05% of its samples at
 *   full scale: the phone's mic overloaded) is distortion, not a voice. No takes come back, so the cue plays its other
 *   takes, or the old synth line, instead (bugle.m4a: 318 clipped samples, 0.16%, and over half of it hiss above 8 kHz);
 * - trim: cut the leading/trailing silence so voice clips land on the beat, and normalise (phone recordings come in quiet);
 * - pitch-shift by k (> 1 = younger) without changing the length: WSOLA time-stretch by k (keeps the pitch), then
 *   resample by 1/k (raises the pitch by k, restores the length). Good enough for mouth noises; first channel only;
 * - level a continuous bed by loudness (RMS, when rms > 0), so every pack's engine sits at the same level;
 * - split: several quick hits recorded in one go (stomp… stomp… stomp…) are cut apart at the silences into takes of
 *   their own, each normalised. Returns the takes (usually just the one), each a list of channels.
 */
function crunchAudio(ch: Float32Array[], sr: number, k: number, rms: number, split: boolean, strict = false): Float32Array[][] {
  const d = ch[0];
  let peak = 0, clipped = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; if (v >= 0.99) clipped++; }
  if (strict && clipped > d.length * 0.0005) return [];
  const th = peak * 0.04;
  let a = 0, e = d.length - 1;
  while (a < e && Math.abs(d[a]) < th) a++;
  while (e > a && Math.abs(d[e]) < th) e--;
  const pad = Math.floor(sr * 0.015);
  a = Math.max(0, a - pad); e = Math.min(d.length - 1, e + pad * 3);
  const norm = peak > 0 ? Math.min(8, 0.8 / peak) : 1;
  let out = ch.map(c => { const s = c.slice(a, e + 1); for (let i = 0; i < s.length; i++) s[i] *= norm; return s; });
  if (k !== 1) {
    const x = out[0];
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
        for (let dd = -tol; dd <= tol; dd += 4) {
          const c0 = nominal + dd; if (c0 < 0 || c0 + N > x.length || want + Hs > x.length) continue;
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
    const n = Math.max(1, Math.floor(outLen / k)), z = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i * k, i0 = Math.floor(t), f = t - i0; z[i] = (y[i0] ?? 0) * (1 - f) + (y[i0 + 1] ?? 0) * f; }
    out = [z];
  }
  if (rms > 0) {
    const s0 = out[0];
    let q = 0; for (let i = 0; i < s0.length; i++) q += s0[i] * s0[i];
    const r = Math.sqrt(q / Math.max(1, s0.length));
    if (r >= 1e-5) { const g = Math.min(6, rms / r); for (const s of out) for (let i = 0; i < s.length; i++) s[i] = Math.max(-1, Math.min(1, s[i] * g)); }
  }
  if (!split) return [out];
  // loudness in 10 ms windows; a hit is a loud run, and 0.1 s of quiet ends it
  const s0 = out[0], W = Math.max(1, Math.floor(sr * 0.01)), nW = Math.ceil(s0.length / W), env = new Float32Array(nW);
  let pk = 0;
  for (let q = 0; q < nW; q++) { let v = 0; for (let i = q * W; i < Math.min(s0.length, (q + 1) * W); i++) v = Math.max(v, Math.abs(s0[i])); env[q] = v; pk = Math.max(pk, v); }
  const runs: [number, number][] = [];
  let a0 = -1, last = -1;
  for (let q = 0; q < nW; q++) {
    if (env[q] <= pk * 0.08) continue;
    if (a0 >= 0 && q - last > 10) { runs.push([a0, last]); a0 = -1; }
    if (a0 < 0) a0 = q;
    last = q;
  }
  if (a0 >= 0) runs.push([a0, last]);
  // (a real hit, not a breath or a lip smack between them)
  const hits = runs.filter(([u, v]) => { let m = 0; for (let q = u; q <= v; q++) m = Math.max(m, env[q]); return m > pk * 0.3 && v - u >= 5; });
  if (hits.length < 2) return [out];
  const pre = Math.floor(sr * 0.015), post = Math.floor(sr * 0.045);
  return hits.map(([u, v]) => {
    const i0 = Math.max(0, u * W - pre), i1 = Math.min(s0.length, (v + 1) * W + post);
    let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, Math.abs(s0[i]));
    const g = m > 0 ? Math.min(8, 0.8 / m) : 1;
    return out.map(c => { const t = c.slice(i0, i1); for (let i = 0; i < t.length; i++) t[i] *= g; return t; });
  });
}

function resetNodes() {
  grains = []; nextGrain = 0; loopGain = null; loopPack = null;
  wLoops = null;
  sandSrc = null; sandGain = null; sandPack = null; sandLevel = 0;
  grindSrc = null; grindGain = null; grindPack = null; grindLevel = 0;
  revSrc = null; revGain = null; cur = null;
  tLoops.clear(); fxLive = []; waiting.length = 0;
}

// ───────── loading the recordings ─────────
// Every file in public/audio/manifest.json, grouped into cues (horn, horn_2… are takes of "horn"). It starts with the
// first click or key (the browser's rule for sound): the machine noises first, then the game's own reactions
// (click, "Let's see!", "Aww"…), then the rest, three cues at a time so only a few raw recordings sit in memory.
// Fetching and decoding are the browser's (off the main thread); the trimming and the +30% voice pitch shift
// (crunchAudio) run in a worker, so nothing stalls a frame (no workers: on the main thread in idle time, a clip at a
// time). A cue that's wanted before its turn jumps the queue (and is silent, or the old synth, that once).
const WAITING = 0, LOADING = 1, READY = 2, FAILED = 3;
type Cue = { pack: Pack; name: string; files: string[]; bufs: (AudioBuffer | null)[]; st: number; last: number; pri: number };
const bank: Partial<Record<Pack, Record<string, Cue>>> = {};
const FIRST = new Set(['click', 'readygo', 'letssee', 'aww', 'ding', 'nice', 'nope', 'backtowork', 'ooh', 'tada', 'newtoy', 'righted',
  'crash', 'tipping', 'beepboop', 'hmm', 'splash', 'bigsplash']);
/** continuous beds, levelled by loudness */
const BED_RMS: Record<string, number> = { engine: 0.2, struggle: 0.2, grind: 0.2, slide: 0.12 };
/** quick hits that came in several to a file (six stomps, five hups): each hit becomes a take of its own */
const SPLIT = new Set(['stomp', 'hup', 'crack', 'boing', 'bloop', 'eep', 'splash']);
let loadQ: Cue[] = [], inflight = 0;
const ls = { start: 0, manifest: 0, machines: 0, all: 0, files: 0, decoded: 0, failed: [] as string[], blown: [] as string[], mainMs: 0, maxMainMs: 0, worker: false };
const allCues = () => Object.values(bank).flatMap(p => Object.values(p!));

/** wanted now: fetch it straight away, or move its crunching to the front */
function need(c: Cue) {
  if (c.pri < 0) return;
  c.pri = -1;
  if (c.st === WAITING) { loadQ = loadQ.filter(q => q !== c); fetchCue(c); }
  else if (c.st === LOADING) crunchQ.sort((x, y) => x.c.pri - y.c.pri);
}

function fetchCue(c: Cue) {
  c.st = LOADING; inflight++;
  const base: string = (globalThis as any).AUDIO_BASE ?? 'audio/';
  Promise.all(c.files.map(async f => {
    try {
      const r = await fetch(base + c.pack + '/' + (f.includes('.') ? f : f + '.mp3'));
      if (!r.ok || !ctx) throw new Error('HTTP ' + r.status);
      const b = await crunch(c, f, await ctx.decodeAudioData(await r.arrayBuffer()));
      ls.decoded++;
      return b;
    } catch (e) { ls.failed.push(c.pack + '/' + f); console.warn('sound: could not load ' + c.pack + '/' + f, e); return [null]; }
  })).then(takes => {
    const bufs = takes.flat();
    c.bufs = bufs; inflight--;
    c.st = bufs.some(Boolean) ? READY : FAILED;
    if (c.st === READY && EVS.has(c.name)) (overrides[c.pack] ??= {})[c.name as Ev] = bufs.filter((x): x is AudioBuffer => !!x);
    const now = performance.now(), all = allCues();
    if (!ls.machines && all.every(q => !EVS.has(q.name) || q.st >= READY)) ls.machines = now;
    if (all.every(q => q.st >= READY)) { ls.all = now; allLoaded(); }
    pump();
  });
}
function pump() { while (inflight < 3 && loadQ.length) { const c = loadQ.shift()!; if (c.st === WAITING) fetchCue(c); } }

// the crunching: a worker made from crunchAudio's own source, two clips at a time (so a wanted cue isn't stuck
// behind a long queue in there); if workers aren't allowed or it breaks, the main thread does it in idle time
type Crunch = { c: Cue; file: string; ch: Float32Array[]; sr: number; k: number; rms: number; split: boolean; strict: boolean; done: (b: AudioBuffer[]) => void };
const crunchQ: Crunch[] = [], sent = new Map<number, Crunch>();
let worker: Worker | null | undefined, sentId = 0;
function crunch(c: Cue, file: string, b: AudioBuffer): Promise<AudioBuffer[]> {
  const own = c.pack === 'kid' && file.endsWith('.m4a'), k = own && voicePitch !== 1 ? voicePitch : 1;   // (the developer's own recordings)
  // (a pitched voice comes out of the first channel only, so that's all it needs)
  const ch = Array.from({ length: k !== 1 ? 1 : b.numberOfChannels }, (_, i) => b.getChannelData(i).slice());
  return new Promise(done => {
    crunchQ.push({ c, file, ch, sr: b.sampleRate, k, rms: BED_RMS[c.name] ?? 0, split: c.pack === 'kid' && SPLIT.has(c.name), strict: own, done });
    crunchQ.sort((x, y) => x.c.pri - y.c.pri);
    feed();
  });
}
function cruncher(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    const src = 'const crunchAudio = ' + crunchAudio.toString() + ';\n'
      + 'onmessage = e => { const j = e.data, out = crunchAudio(j.ch, j.sr, j.k, j.rms, j.split, j.strict); postMessage({ id: j.id, out }, out.flat().map(c => c.buffer)); };';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = e => { const j = sent.get(e.data.id); sent.delete(e.data.id); if (j) finish(j, e.data.out); };
    // broken: everything it had goes back to the front of the queue, for the main thread
    worker.onerror = e => { console.warn('sound: the loading worker failed, loading on the main thread', e.message); worker?.terminate(); worker = null; crunchQ.unshift(...sent.values()); sent.clear(); feed(); };
    ls.worker = true;
  } catch { worker = null; }
  return worker;
}
let mainBusy = false;
function feed() {
  const w = cruncher();
  if (w) {
    while (crunchQ.length && sent.size < 2) { const j = crunchQ.shift()!, id = ++sentId; sent.set(id, j); w.postMessage({ id, ch: j.ch, sr: j.sr, k: j.k, rms: j.rms, split: j.split, strict: j.strict }); }
    return;
  }
  if (mainBusy || !crunchQ.length) return;
  mainBusy = true;
  const run = () => {
    const j = crunchQ.shift();
    if (j) { const t0 = performance.now(); finish(j, crunchAudio(j.ch, j.sr, j.k, j.rms, j.split, j.strict)); const ms = performance.now() - t0; ls.mainMs += ms; ls.maxMainMs = Math.max(ls.maxMainMs, ms); }
    mainBusy = false; feed();
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 200 }); else setTimeout(run, 16);
}
function finish(j: Crunch, takes: Float32Array[][]) {
  if (!takes.length) { ls.blown.push(j.c.pack + '/' + j.file); console.warn(`sound: ${j.c.pack}/${j.file} is clipped all through (the mic overloaded), so it isn't played: record it again, quieter`); }
  j.done(takes.map(out => {
    const b = ctx!.createBuffer(out.length, out[0].length, j.sr);
    out.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    return b;
  }));
  feed();
}

/** start loading every recording (once a page); resolves when they've all loaded (the game doesn't wait for it) */
export function loadManifest(): Promise<void> {
  return (loading ??= new Promise<void>(done => { allLoaded = done; readManifest(); }));
}
let loading: Promise<void> | null = null, allLoaded = () => {};
async function readManifest() {
  try {
    const base: string = (globalThis as any).AUDIO_BASE ?? 'audio/';
    ls.start = performance.now();
    const r = await fetch(base + 'manifest.json');
    if (!r.ok) return allLoaded();
    manifest = await r.json();
    ls.manifest = performance.now();
    for (const [p, list] of Object.entries(manifest ?? {})) {
      const cues = (bank[p as Pack] ??= {});
      for (const f of list) {
        // horn, horn_2, horn_3: takes 0, 1, 2 of "horn" (the order an ordered cue plays in)
        const stem = f.replace(/\.[a-z0-9]+$/, ''), name = stem.replace(/_\d+$/, ''), n = stem === name ? 0 : +stem.slice(name.length + 1) - 1;
        const c = (cues[name] ??= { pack: p as Pack, name, files: [], bufs: [], st: WAITING, last: -1, pri: EVS.has(name) ? 0 : FIRST.has(name) ? 1 : 2 });
        c.files[n] = f; ls.files++;
      }
    }
    const all = allCues();
    for (const c of all) c.files = c.files.filter(Boolean);   // (a gap in the take numbers)
    loadQ = all.filter(c => c.st === WAITING).sort((a, b) => a.pri - b.pri);
    if (!loadQ.length) allLoaded();
    pump();
  } catch { allLoaded(); /* no recordings: synth only */ }
}

/** how the loading went: seconds from the first gesture, and the main-thread time it cost */
export function audioLoadStats() {
  const s = (t: number) => (t ? +((t - ls.start) / 1000).toFixed(2) : null), all = allCues();
  return { files: ls.files, cues: all.length, ready: all.filter(c => c.st === READY).length, decoded: ls.decoded, failed: [...ls.failed], blown: [...ls.blown],
    manifestS: s(ls.manifest), machinesReadyS: s(ls.machines), allReadyS: s(ls.all), worker: ls.worker,
    mainThreadMs: Math.round(ls.mainMs), maxMainMs: +ls.maxMainMs.toFixed(1) };
}

/** the kid's recorded cues: how many takes, each take's length (trimmed, pitched), and whether it's loaded */
export function cueInfo() {
  return Object.values(bank.kid ?? {}).map(c => ({ name: c.name, takes: c.files.length, st: ['waiting', 'loading', 'ready', 'failed'][c.st],
    len: c.bufs.map(b => (b ? +b.duration.toFixed(2) : null)) }));
}
/** is there a recording of this cue (listed in the manifest)? */
export const recorded = (name: string) => !!kidCue(name);
/** recorded, and loaded: it can play this instant */
export const cueReady = (name: string) => kidCue(name)?.st === READY;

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
  say: (line: string, o?: SayOpts) => say(line, o),
  /** a toy run's "beep beep": the kid's horn waits its turn (up to 0.9 s) behind a line being said instead of cutting
   *  it, and gives up if it can't get a word in: a toy's start line said on the same frame wins */
  go: () => { if (pack === 'kid' && vehicle !== 'wagon' && kidCue('horn')?.st === READY) say('horn', { prio: 2, wait: 0.9 }); else play('horn'); },
};
