// Background music: three sequenced, synthesized loops that follow the tier.
//   Sandbox  → kid      : glockenspiel tune, toy-piano oom-pah, bouncy bass, woodblock; kazoo hums along when working hard
//   Backyard → teenage  : pop — pumping bass, synth pad/stabs, plucky verse, saw-lead chorus hook, four-on-the-floor
//   Job Site → adult    : metal — palm-muted chugs, power chords, gallops, double kick, lead guitar
// Notes are plain strings (one token per step, '.' rest, '-' hold, '|' ignored, 'C4+E4' chord, 'E2!' palm-muted,
// drums use x/X/o for normal/accent/ghost). Everything is Web Audio — no files, no dependencies.
// Music sits on its own bus straight to the destination, under the SFX. M / d-pad up toggles it (saved).

import { audioCtx } from './audio';
import type { TierId } from './themes';

type Group = 'core' | 'drums' | 'hype';
interface Ev { beat: number; dur: number; midi: number[]; vel: number; mute: boolean }
type Play = (t: number, ev: Ev, spb: number) => void;
type Inst = (c: BaseAudioContext, out: AudioNode, kit: Kit) => Play;
interface Kit { noise: AudioBuffer; delay: AudioNode }
interface Part { inst: Inst; group: Group; div: number; notes: string; vol?: number; tr?: number }
interface TrackDef { name: string; level: number; bpm: number; bars: number; swing?: number; delay?: number; parts: Part[] }

export type MusicMode = 'menu' | 'play';

// ---------- note parsing ----------
const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midiOf(s: string) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
  if (!m) throw new Error('bad note ' + s);
  return 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function parse(p: Part, bars: number): Ev[] {
  const toks = p.notes.split(/\s+/).filter(x => x && x !== '|');
  const want = bars * 4 * p.div;
  if (toks.length !== want) console.warn(`music: part has ${toks.length} steps, expected ${want}`, p.notes.slice(0, 40));
  const out: Ev[] = [];
  let cur: Ev | null = null;
  toks.forEach((tk, i) => {
    const beat = i / p.div, step = 1 / p.div;
    if (tk === '.') { cur = null; return; }
    if (tk === '-') { if (cur) cur.dur += step; return; }
    const vel = tk === 'X' ? 1 : tk === 'x' ? 0.75 : tk === 'o' ? 0.4 : 0.8;
    const mute = tk.endsWith('!');
    const midi = /^[xXo]$/.test(tk) ? [] : tk.replace('!', '').split('+').map(n => midiOf(n) + (p.tr ?? 0));
    cur = { beat, dur: step, midi, vel, mute };
    out.push(cur);
  });
  return out;
}
/** repeat a pattern string n times */
const rep = (s: string, n: number) => Array(n).fill(s).join(' | ');

// ---------- synth helpers ----------
function osc(c: BaseAudioContext, type: OscillatorType, f: number, t: number, end: number, dest: AudioNode, cents = 0) {
  const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents;
  o.connect(dest); o.start(t); o.stop(end); return o;
}
function gain(c: BaseAudioContext, dest: AudioNode | AudioParam, v = 0) { const g = c.createGain(); g.gain.value = v; g.connect(dest as AudioNode); return g; }
function filt(c: BaseAudioContext, type: BiquadFilterType, f: number, q: number, dest: AudioNode, db = 0) {
  const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(dest); return b;
}
/** attack, hold until `off`, release */
function ar(g: GainNode, t: number, peak: number, a: number, off: number, r: number) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, Math.max(t + a, off)); g.gain.exponentialRampToValueAtTime(0.0001, Math.max(t + a, off) + r);
  return Math.max(t + a, off) + r + 0.02;
}
/** attack then exponential decay */
function ad(g: GainNode, t: number, peak: number, a: number, d: number) {
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  return t + a + d + 0.02;
}
function shaper(c: BaseAudioContext, k: number, dest: AudioNode) {
  const ws = c.createWaveShaper(); const n = 2048; const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
  ws.curve = curve; ws.oversample = '4x'; ws.connect(dest); return ws;
}
function noise(c: BaseAudioContext, kit: Kit, t: number, d: number, dest: AudioNode) {
  const s = c.createBufferSource(); s.buffer = kit.noise; s.connect(dest);
  s.start(t, Math.random() * 1.5); s.stop(t + d); return s;
}

// ---------- instruments ----------
const bell = (parts: [number, number, number][], level: number, click = 0): Inst => (c, out, kit) => (t, ev) => {
  for (const m of ev.midi) {
    const f = hz(m);
    for (const [r, a, d] of parts) {
      if (f * r > 12000) continue;
      const g = gain(c, out); osc(c, 'sine', f * r, t, ad(g, t, a * ev.vel * level / ev.midi.length ** 0.5, 0.003, d), g);
    }
    if (click) { const g = gain(c, filt(c, 'bandpass', f * 4, 2, out)); noise(c, kit, t, ad(g, t, click * ev.vel, 0.001, 0.02), g); }
  }
};
const glock = bell([[1, 1, 1.1], [2.756, 0.35, 0.35], [5.404, 0.18, 0.12]], 0.22);
const toyPiano = bell([[1, 1, 0.55], [2, 0.25, 0.25], [3.9, 0.3, 0.12]], 0.22, 0.08);

const kazoo: Inst = (c, out) => {
  const body = filt(c, 'peaking', 2500, 2, filt(c, 'bandpass', 1000, 1.2, out), 8);
  const buzz = shaper(c, 3, body);
  return (t, ev, spb) => {
    for (const m of ev.midi) {
      const f = hz(m), off = t + ev.dur * spb * 0.92;
      const g = gain(c, buzz); const end = ar(g, t, 0.07 * ev.vel, 0.04, off, 0.07);
      const o = osc(c, 'sawtooth', f, t, end, g);
      osc(c, 'sine', 5.5, t, end, gain(c, o.frequency, f * 0.012));
    }
  };
};

const bounceBass: Inst = (c, out) => (t, ev, spb) => {
  for (const m of ev.midi) {
    const f = hz(m), len = Math.min(ev.dur * spb, 0.3);
    const g = gain(c, out); const end = ad(g, t, 0.42 * ev.vel, 0.004, len + 0.1);
    const lp = filt(c, 'lowpass', 900, 1, g);
    const o1 = osc(c, 'triangle', f, t, end, lp), o2 = osc(c, 'square', f, t, end, gain(c, lp, 0.25));
    for (const o of [o1, o2]) { o.frequency.setValueAtTime(f * 1.15, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); }
  }
};

interface KickOpt { f0: number; f1: number; d: number; lvl: number; click?: number }
const kick = (k: KickOpt): Inst => (c, out, kit) => (t, ev) => {
  const g = gain(c, out); const end = ad(g, t, k.lvl * ev.vel, 0.002, k.d);
  const o = osc(c, 'sine', k.f0, t, end, g); o.frequency.setValueAtTime(k.f0, t); o.frequency.exponentialRampToValueAtTime(k.f1, t + k.d * 0.5);
  if (k.click) { const cg = gain(c, filt(c, 'highpass', 3000, 0.7, out)); noise(c, kit, t, ad(cg, t, k.click * ev.vel, 0.001, 0.012), cg); }
};
/** a big metal kick: saturated pitch-dropping body, a long sub tail, and a hard beater click */
interface BigKickOpt { lvl: number; d: number; sub: number; click: number; sat?: number }
const bigKick = (k: BigKickOpt): Inst => (c, out, kit) => {
  const sat = shaper(c, k.sat ?? 3, gain(c, out, 0.8));
  return (t, ev) => {
    const v = k.lvl * ev.vel;
    const g = gain(c, sat); const end = ad(g, t, v, 0.001, k.d);
    const o = osc(c, 'sine', 210, t, end, g); o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(58, t + 0.05); o.frequency.exponentialRampToValueAtTime(46, t + k.d);
    const sg = gain(c, out); osc(c, 'sine', 48, t, ad(sg, t, k.sub * ev.vel, 0.006, k.d * 1.6), sg);
    const bg = gain(c, out); const b = osc(c, 'triangle', 2200, t, ad(bg, t, k.click * 0.6 * ev.vel, 0.0005, 0.012), bg); b.frequency.exponentialRampToValueAtTime(500, t + 0.012);
    const cg = gain(c, filt(c, 'bandpass', 4500, 1, out)); noise(c, kit, t, ad(cg, t, k.click * ev.vel, 0.0005, 0.008), cg);
  };
};
interface HitOpt { type: BiquadFilterType; f: number; q: number; d: number; lvl: number; tone?: number; toneLvl?: number }
const hit = (h: HitOpt): Inst => (c, out, kit) => (t, ev) => {
  const g = gain(c, filt(c, h.type, h.f, h.q, out)); noise(c, kit, t, ad(g, t, h.lvl * ev.vel, 0.001, h.d), g);
  if (h.tone) {
    const tg = gain(c, out); const end = ad(tg, t, (h.toneLvl ?? 0.3) * ev.vel, 0.001, Math.min(h.d, 0.12));
    const o = osc(c, 'triangle', h.tone, t, end, tg); o.frequency.exponentialRampToValueAtTime(h.tone * 0.8, end);
  }
};
/** a big rock snare: drum body (two tones), wire buzz, and a bright crack */
const snare = (lvl: number, d = 0.28): Inst => (c, out, kit) => (t, ev) => {
  const v = lvl * ev.vel;
  const body = gain(c, out); const e1 = ad(body, t, 0.5 * v, 0.001, 0.12);
  const o1 = osc(c, 'triangle', 190, t, e1, body); o1.frequency.exponentialRampToValueAtTime(150, t + 0.1);
  osc(c, 'sine', 330, t, e1, gain(c, body, 0.4));
  const wires = gain(c, filt(c, 'lowpass', 9000, 0.7, filt(c, 'bandpass', 2800, 0.5, out))); noise(c, kit, t, ad(wires, t, 0.9 * v, 0.001, d), wires);
  const crack = gain(c, filt(c, 'highpass', 5000, 0.7, out)); noise(c, kit, t, ad(crack, t, 0.6 * v, 0.001, 0.04), crack);
};
const clap: Inst = (c, out, kit) => (t, ev) => {
  const bp = filt(c, 'bandpass', 1500, 1.2, out);
  for (const [dt, l, d] of [[0, 0.9, 0.01], [0.011, 0.9, 0.01], [0.022, 1.1, 0.14]]) {
    const g = gain(c, bp); noise(c, kit, t + dt, ad(g, t + dt, l * ev.vel * 0.9, 0.001, d) - t - dt, g);
  }
};

// pop
const sawLead: Inst = (c, out, kit) => (t, ev, spb) => {
  for (const m of ev.midi) {
    const f = hz(m), off = t + ev.dur * spb * 0.9;
    const g = gain(c, out); g.connect(kit.delay);
    const end = ar(g, t, 0.11 * ev.vel, 0.01, off, 0.12);
    const lp = filt(c, 'lowpass', 4200, 2, g);
    lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(1800, t + 0.35);
    osc(c, 'sawtooth', f, t, end, lp, -8); osc(c, 'sawtooth', f, t, end, lp, 8); osc(c, 'square', f / 2, t, end, gain(c, lp, 0.4));
  }
};
const pluck = (lvl: number, decay: number, toDelay = true): Inst => (c, out, kit) => (t, ev) => {
  for (const m of ev.midi) {
    const f = hz(m);
    const g = gain(c, out); if (toDelay) g.connect(kit.delay);
    const end = ad(g, t, lvl * ev.vel / ev.midi.length ** 0.5, 0.003, decay);
    const lp = filt(c, 'lowpass', 3500, 3, g); lp.frequency.setValueAtTime(3500, t); lp.frequency.exponentialRampToValueAtTime(500, t + decay);
    osc(c, 'square', f, t, end, lp); osc(c, 'sawtooth', f, t, end, lp, 6);
  }
};
const pad: Inst = (c, out) => (t, ev, spb) => {
  const off = t + ev.dur * spb * 0.95;
  const g = gain(c, out); const short = ev.dur * spb < 0.3;
  const end = ar(g, t, 0.07 * ev.vel * (short ? 1.4 : 1), short ? 0.005 : 0.08, off, short ? 0.08 : 0.3);
  const lp = filt(c, 'lowpass', short ? 3000 : 1900, 0.8, g);
  for (const m of ev.midi) { const f = hz(m); osc(c, 'sawtooth', f, t, end, lp, -11); osc(c, 'sawtooth', f, t, end, lp, 11); }
};
const synthBass: Inst = (c, out) => (t, ev, spb) => {
  for (const m of ev.midi) {
    const f = hz(m), off = t + ev.dur * spb * 0.85;
    const g = gain(c, out); const end = ar(g, t, 0.15 * ev.vel, 0.004, off, 0.05);
    const lp = filt(c, 'lowpass', 1500, 4, g); lp.frequency.setValueAtTime(1500, t); lp.frequency.exponentialRampToValueAtTime(350, t + 0.15);
    osc(c, 'sawtooth', f, t, end, lp); osc(c, 'sine', f, t, end, gain(c, g, 0.6));
  }
};

// metal
/** a distorted guitar rig shared by every note of the part, so chords intermodulate like the real thing.
 *  Rhythm parts are double-tracked: two rigs, slightly different tuning and a few ms apart, for width and weight. */
const guitar = (power: boolean, lvl: number, drive = power ? 22 : 10): Inst => (c, out) => {
  const rig = () => {
    const post = gain(c, out, lvl);
    // cab: tight lows, a mid push (not the hollow scoop), presence, fizz rolled off
    const cab = filt(c, 'lowshelf', 120, 0.7, filt(c, 'peaking', 900, 0.9, filt(c, 'peaking', 2600, 1.2,
      filt(c, 'lowpass', power ? 4600 : 5200, 0.7, filt(c, 'highpass', 55, 0.7, post)), 3), power ? 2 : 1), power ? 6 : 0);
    const amp = shaper(c, drive, cab);
    return filt(c, 'highpass', power ? 75 : 250, 0.7, amp); // tighten before the gain stage
  };
  const rigs = power ? [{ pre: rig(), dt: 0, det: [-6, 5] }, { pre: rig(), dt: 0.008, det: [-3, 9] }] : [{ pre: rig(), dt: 0, det: [-5, 5] }];
  return (t0, ev, spb) => {
    for (const { pre, dt, det } of rigs) for (const m of ev.midi) {
      const t = t0 + dt;
      const f = hz(m), intervals = power ? (ev.mute ? [0, 7] : [0, 7, 12]) : [0];
      const len = ev.dur * spb;
      const lp = filt(c, 'lowpass', ev.mute ? 900 : 3800, ev.mute ? 1.2 : 0.7, pre);
      const g = gain(c, lp);
      const end = ev.mute ? ad(g, t, 0.8 * ev.vel, 0.001, Math.min(len, 0.13)) : ar(g, t, 0.45 * ev.vel, 0.003, t + len * 0.95, 0.06);
      const oscs: OscillatorNode[] = [];
      for (const iv of intervals) {
        const fi = f * Math.pow(2, iv / 12);
        for (const cents of det) {
          const o = osc(c, 'sawtooth', fi, t, end, g, cents); oscs.push(o);
          if (!power) { o.frequency.setValueAtTime(fi * 0.97, t); o.frequency.exponentialRampToValueAtTime(fi, t + 0.03); }
        }
      }
      if (!power && len > 0.3) { // delayed vibrato on held lead notes (±30 cents)
        const vg = c.createGain(); vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(30, t + 0.25);
        osc(c, 'sine', 6.5, t, end, vg);
        for (const o of oscs) vg.connect(o.detune);
      }
    }
  };
};
/** 90s alt-rock instruments */
const funkBass: Inst = (c, out) => {
  const drive = shaper(c, 2, gain(c, out, 0.45));
  return (t, ev, spb) => {
    for (const m of ev.midi) {
      const f = hz(m), len = ev.dur * spb;
      const g = gain(c, drive);
      const end = ev.mute ? ad(g, t, 0.35 * ev.vel, 0.002, 0.07) : ar(g, t, 0.5 * ev.vel, 0.003, t + len * 0.9, 0.05);
      const lp = filt(c, 'lowpass', 2600, 3, g); lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.18);
      osc(c, 'sawtooth', f, t, end, lp); osc(c, 'square', f, t, end, gain(c, lp, 0.35)); osc(c, 'sine', f, t, end, gain(c, g, 0.7));
    }
  };
};
/** choppy funk/wah guitar: light crunch, a bandpass that sweeps open on every stroke */
const wahGtr = (lvl: number): Inst => (c, out) => {
  const amp = shaper(c, 5, filt(c, 'lowpass', 4500, 0.7, gain(c, out, lvl)));
  return (t, ev, spb) => {
    const len = ev.dur * spb;
    const bp = filt(c, 'bandpass', 450, 3.5, amp);
    bp.frequency.setValueAtTime(450, t); bp.frequency.exponentialRampToValueAtTime(1900, t + Math.min(0.18, len));
    const g = gain(c, bp);
    const end = ev.mute ? ad(g, t, 0.7 * ev.vel, 0.001, 0.06) : ar(g, t, 0.6 * ev.vel, 0.003, t + len * 0.9, 0.05);
    for (const m of ev.midi) { osc(c, 'sawtooth', hz(m), t, end, g, -4); osc(c, 'sawtooth', hz(m), t, end, g, 5); }
  };
};
/** drawbar organ with a leslie-ish wobble */
const organ: Inst = (c, out) => {
  const trem = gain(c, out, 0.75);
  osc(c, 'sine', 5.8, c.currentTime, c.currentTime + 3600, gain(c, trem.gain, 0.25));
  return (t, ev, spb) => {
    const g = gain(c, filt(c, 'lowpass', 3500, 0.7, trem));
    const end = ar(g, t, 0.12 * ev.vel, 0.02, t + ev.dur * spb * 0.97, 0.1);
    for (const m of ev.midi) for (const [h, a] of [[1, 1], [2, 0.7], [3, 0.5], [4, 0.35], [6, 0.2]]) osc(c, 'sine', hz(m) * h, t, end, gain(c, g, a / ev.midi.length ** 0.5));
  };
};
const metalBass: Inst = (c, out) => {
  const drive = shaper(c, 3, filt(c, 'lowpass', 750, 0.7, gain(c, out, 0.5)));
  return (t, ev, spb) => {
    for (const m of ev.midi) {
      const f = hz(m), len = ev.dur * spb;
      const g = gain(c, drive);
      const end = ev.mute ? ad(g, t, 0.5 * ev.vel, 0.002, Math.min(len, 0.15)) : ar(g, t, 0.4 * ev.vel, 0.004, t + len * 0.95, 0.06);
      osc(c, 'sawtooth', f, t, end, g); osc(c, 'sine', f, t, end, gain(c, g, 0.8));
    }
  };
};

// ---------- the tracks ----------
// kid: C major, bouncy shuffle
const KID_MEL = [
  'E5 G5 C6 G5 A5 G5 E5 .', 'F5 A5 C6 A5 G5 F5 D5 .', 'D5 E5 F5 G5 A5 G5 F5 D5', 'E5 - C5 - C5 . . .',
  'E5 G5 C6 G5 A5 G5 E5 .', 'F5 A5 C6 A5 D6 C6 A5 .', 'G5 F5 E5 D5 B4 D5 G5 F5', 'E5 - D5 - C5 . . .',
  'A5 . A5 B5 C6 . A5 .', 'F5 . F5 G5 A5 . F5 .', 'G5 . E5 G5 C6 . G5 E5', 'D5 . G5 . B5 - - .',
  'A5 G5 F5 A5 C6 - A5 .', 'B5 A5 G5 B5 D6 - B5 .', 'C6 G5 E5 G5 C6 E6 C6 G5', 'C6 - - . G5 . C5 .',
].join(' | ');
const KID_CH: [string, string, string][] = [ // bass root, bass fifth, chord
  ['C3', 'G2', 'E4+G4+C5'], ['F2', 'C3', 'F4+A4+C5'], ['G2', 'D3', 'D4+G4+B4'], ['C3', 'G2', 'E4+G4+C5'],
  ['C3', 'G2', 'E4+G4+C5'], ['F2', 'C3', 'F4+A4+C5'], ['G2', 'D3', 'D4+F4+B4'], ['C3', 'G2', 'E4+G4+C5'],
  ['A2', 'E3', 'E4+A4+C5'], ['F2', 'C3', 'F4+A4+C5'], ['C3', 'G2', 'E4+G4+C5'], ['G2', 'D3', 'D4+G4+B4'],
  ['F2', 'C3', 'F4+A4+C5'], ['G2', 'D3', 'D4+G4+B4'], ['C3', 'G2', 'E4+G4+C5'], ['C3', 'G2', 'E4+G4+C5'],
];
const KID: TrackDef = {
  name: 'kid', level: 1, bpm: 112, bars: 16, swing: 0.16, parts: [
    { inst: glock, group: 'core', div: 2, notes: KID_MEL },
    { inst: bounceBass, group: 'core', div: 2, notes: KID_CH.map(([r, f]) => `${r} . ${f} . ${r} . ${f} .`).join(' | ') },
    { inst: toyPiano, group: 'core', div: 2, notes: KID_CH.map(([, , ch]) => `. . ${ch} . . . ${ch} .`).join(' | ') },
    { inst: kazoo, group: 'hype', div: 2, notes: KID_MEL, tr: -12 },
    { inst: kick({ f0: 140, f1: 60, d: 0.18, lvl: 0.45 }), group: 'drums', div: 2, notes: rep('x . . . x . . .', 16) },
    { inst: hit({ type: 'bandpass', f: 1100, q: 6, d: 0.05, lvl: 1.4, tone: 950, toneLvl: 0.4 }), group: 'drums', div: 2, notes: rep('. . x . . . x o', 16) },
    { inst: hit({ type: 'highpass', f: 6500, q: 0.7, d: 0.05, lvl: 0.18 }), group: 'hype', div: 4, notes: rep('o o x o o o x o o o x o o o x o', 16) },
  ],
};

// teenage: A minor / C major pop, vi–IV–I–V
const POP_CH = ['A', 'F', 'C', 'G'];
const POP_ROOT: Record<string, string> = { A: 'A1', F: 'F1', C: 'C2', G: 'G1' };
const POP_UP: Record<string, string> = { A: 'A2', F: 'F2', C: 'C3', G: 'G2' };
const POP_VOX: Record<string, string> = { A: 'A3+C4+E4', F: 'A3+C4+F4', C: 'G3+C4+E4', G: 'G3+B3+D4' };
const POP_ARP: Record<string, string[]> = { A: ['A4', 'C5', 'E5', 'A5'], F: ['F4', 'A4', 'C5', 'F5'], C: ['E4', 'G4', 'C5', 'E5'], G: ['D4', 'G4', 'B4', 'D5'] };
const prog = (f: (ch: string) => string, times: number) => Array(times).fill(0).flatMap(() => POP_CH.map(f)).join(' | ');
const POP_VERSE = [
  '. . E5 . E5 D5 C5 .', '. . C5 . C5 D5 A4 .', '. . E5 . E5 G5 E5 D5', 'D5 - - . . . . .',
  '. . E5 . E5 D5 C5 .', '. . C5 . C5 D5 E5 .', 'G5 . E5 . D5 . C5 .', 'D5 - - - B4 - D5 .',
];
const POP_HOOK = [
  'A5 - G5 A5 . C6 . A5', '. G5 F5 - E5 F5 G5 .', 'E5 - D5 E5 . G5 . E5', '. D5 B4 - D5 - - .',
  'A5 - G5 A5 . C6 . E6', '. D6 C6 - A5 C6 D6 .', 'E6 - D6 C6 G5 - E5 G5', 'D6 - - - B5 - D6 .',
];
const silent = (bars: number, div: number) => rep(Array(4 * div).fill('.').join(' '), bars);
const POP: TrackDef = {
  name: 'teenage', level: 0.65, bpm: 118, bars: 16, delay: 0.75, parts: [
    { inst: synthBass, group: 'core', div: 2, notes: prog(c => { const r = POP_ROOT[c], u = POP_UP[c]; return `${r} ${r} ${u} ${r} ${r} ${r} ${u} ${r}`; }, 4) },
    // verse: held pads; chorus: syncopated stabs
    { inst: pad, group: 'core', div: 4, notes: prog(c => `${POP_VOX[c]} - - - - - - - - - - - - - - .`, 2) + ' | ' + prog(c => { const v = POP_VOX[c]; return `${v} . . ${v} . . ${v} . . . ${v} . ${v} . . .`; }, 2) },
    { inst: pluck(0.12, 0.28), group: 'core', div: 2, notes: POP_VERSE.join(' | ') + ' | ' + silent(8, 2) },
    { inst: sawLead, group: 'core', div: 2, notes: silent(8, 2) + ' | ' + POP_HOOK.join(' | ') },
    { inst: pluck(0.06, 0.12, false), group: 'hype', div: 4, notes: prog(c => { const [a, b, d, e] = POP_ARP[c]; return `${a} ${b} ${d} ${e} ${d} ${b} ${a} ${b} ${d} ${e} ${d} ${b} ${a} ${b} ${d} ${e}`; }, 4) },
    { inst: kick({ f0: 160, f1: 45, d: 0.28, lvl: 0.8, click: 0.15 }), group: 'drums', div: 4, notes: rep('X . . . . . x . x . . . . . . .', 8) + ' | ' + rep('X . . . X . . . X . . . X . . x', 8) },
    { inst: clap, group: 'drums', div: 4, notes: rep('. . . . X . . . . . . . X . . .', 16) },
    { inst: hit({ type: 'bandpass', f: 1900, q: 0.8, d: 0.16, lvl: 0.35, tone: 190, toneLvl: 0.25 }), group: 'drums', div: 4, notes: rep('. . . . x . . . . . . . x . . .', 16) },
    { inst: hit({ type: 'highpass', f: 8000, q: 0.7, d: 0.04, lvl: 0.22 }), group: 'drums', div: 4, notes: rep('. . x . . . x . . . x . . . x .', 8) + ' | ' + rep('o . x o o . x o o . x o o . x o', 8) },
    { inst: hit({ type: 'highpass', f: 7000, q: 0.7, d: 0.25, lvl: 0.12 }), group: 'hype', div: 4, notes: rep('. . x . . . x . . . x . . . x .', 16) },
  ],
};

// teenage, take 2: 2000s pop-punk in C, 168 bpm, I–V–vi–IV. Intro, palm-muted verse, open-chord chorus, stop-hit outro.
const PP_CH = ['C3', 'G2', 'A2', 'F2'];
const ppBar = (f: (r: string) => string, n: number) => Array(n).fill(0).flatMap(() => PP_CH.map(f)).join(' | ');
const PP_GTR = [
  ppBar(r => `${r} ${r} ${r} ${r} ${r} ${r} ${r} ${r}`, 1),
  ppBar(r => `${r}! ${r}! ${r}! ${r}! ${r}! ${r}! ${r}! ${r}!`, 2),
  ppBar(r => `${r} ${r} ${r} ${r} ${r} ${r} ${r} ${r}`, 2),
  'C3 - - . . . C3 . | G2 - - . . . G2 . | A2 - - . . . A2 . | F2 - - - G2 - G2 G2',
].join(' | ');
const PP_LEAD = silent(4, 2) + ' | ' + [
  'E5 . E5 . D5 C5 D5 .', 'D5 . D5 . C5 B4 D5 .', 'C5 . C5 . B4 A4 C5 .', 'A4 - - - . . . .',
  'E5 . E5 . D5 C5 D5 E5', 'G5 . G5 . F5 E5 D5 .', 'E5 . E5 . D5 C5 D5 .', 'C5 - - - D5 - - -',
  'G5 - - - E5 - G5 -', 'G5 - A5 G5 - - D5 -', 'A5 - G5 A5 - - C6 -', 'C6 - - - A5 - G5 -',
  'G5 - - - E5 - G5 -', 'G5 - A5 G5 - - D5 -', 'E5 - D5 C5 - - E5 -', 'D5 - - - C5 - - -',
].join(' | ') + ' | ' + silent(4, 2);
const PP_BASS = PP_GTR.replace(/!/g, '');
const PUNK: TrackDef = {
  name: 'teenage', level: 0.2, bpm: 168, bars: 24, parts: [
    { inst: guitar(true, 0.3, 12), group: 'core', div: 2, notes: PP_GTR },
    { inst: metalBass, group: 'core', div: 2, notes: PP_BASS, tr: -12, vol: 0.5 },
    { inst: guitar(false, 0.25, 7), group: 'core', div: 2, notes: PP_LEAD },
    { inst: pluck(0.15, 0.15, false), group: 'hype', div: 2, notes: PP_LEAD, tr: 12 },
    { inst: kick({ f0: 160, f1: 48, d: 0.2, lvl: 1.3, click: 0.35 }), group: 'drums', div: 2,
      notes: rep('X . . x X . . .', 3) + ' | X . . . X . . . | ' + rep('X . . x X . . .', 8) + ' | ' + rep('X . x . x . x .', 8) + ' | X . . . . . X . | X . . . . . X . | X . . . . . X . | X . . . X . X X' },
    { inst: snare(1.6), group: 'drums', div: 2,
      notes: rep('. . X . . . X .', 3) + ' | . . X . X X X X | ' + rep('. . X . . . X .', 8) + ' | ' + rep('. x . x . x . x', 8) + ' | ' + rep('. . . . . . X .', 3) + ' | . . . . . . X X' },
    { inst: hit({ type: 'highpass', f: 8000, q: 0.7, d: 0.05, lvl: 0.5 }), group: 'drums', div: 2, notes: rep('x x x x x x x x', 12) + ' | ' + rep('. . . . . . . .', 12) },
    { inst: hit({ type: 'highpass', f: 4500, q: 0.5, d: 1.4, lvl: 0.3 }), group: 'drums', div: 1,
      notes: 'X . . . | . . . . | . . . . | . . . . | ' + rep('. . . .', 8) + ' | ' + rep('X . X . | X . X .', 4) + ' | X . . . | X . . . | X . . . | X . . .' },
    { inst: hit({ type: 'highpass', f: 7000, q: 0.7, d: 0.25, lvl: 0.12 }), group: 'hype', div: 2, notes: rep('. x . x . x . x', 24) },
  ],
};

// teenage, take 3: mid-90s alt-rock in E dorian / G, 104 bpm. Quiet tense verse (busy funk bass, choppy wah,
// ghost-note drums), loud crunchy chorus (power chords, angsty lead, organ when working hard).
const ALT_V = { Em: 'E3+B3+D4+G4', C: 'C3+G3+B3+E4', D: 'D3+A3+D4+F#4' };
const wahBar = (ch: string) => `. . ${ch}! . ${ch} - . ${ch}! . . ${ch}! . ${ch} - . ${ch}!`;
const ALT_VERSE_CH = [ALT_V.Em, ALT_V.Em, ALT_V.C, ALT_V.D];
const ALT_BASS_V = [
  'E2 - . E2! . E2 G2 . A2 . B2! . D3 . B2 A2', 'E2 - . E2! . E2 G2 . A2 . B2 . E3! D3 B2 G2',
  'C2 - . C2! . C2 E2 . G2 . C3! . B2 . G2 E2', 'D2 - . D2! . D2 F#2 . A2 . D3 . C3 B2 A2 F#2',
].join(' | ');
const ALT_LOW_V = ['E2', 'E2', 'C3', 'D3'].map(r => `${r} - - - . . . ${r}! . . ${r} - - . ${r}! .`).join(' | '); // played tr -12
const ALT_BASS_C = [
  'G2 - G2 - G2 - D3 - G2 - G2 - B2 - D3 -', 'D2 - D2 - D2 - A2 - D2 - D2 - F#2 - A2 -',
  'A2 - A2 - A2 - E3 - A2 - A2 - C3 - E3 -', 'C3 - C3 - C3 - G2 - C3 - B2 - A2 - G2 -',
  'G2 - G2 - G2 - D3 - G2 - G2 - B2 - D3 -', 'D2 - D2 - D2 - A2 - D2 - D2 - F#2 - A2 -',
  'A2 - A2 - A2 - E3 - A2 - A2 - C3 - E3 -', 'C3 - C3 - C3 - G2 - D3 - - - D2 - D2 -',
].join(' | ');
const ALT_CH_C = ['G2', 'D3', 'A2', 'C3'];
const ALT_GTR_C = [...ALT_CH_C, ...ALT_CH_C].map((r, i) => i === 7 ? `C3 - - - - - ${r} - D3 - - - D3 - D3 -` : `${r} - - - - - ${r} - - - ${r} - ${r} - - -`).join(' | ');
const ALT_LEAD = [
  '. . E4 G4 A4 - G4 E4', 'D4 - E4 - - - . .', '. . E4 G4 A4 - B4 A4', 'G4 - E4 - - - . .',
  '. . E4 G4 A4 - G4 E4', 'D4 - E4 - - - . .', '. . G4 A4 B4 - D5 B4', 'A4 - - - B4 - - -',
  'B4 - D5 - E5 D5 B4 -', 'A4 - - - F#4 A4 B4 A4', 'C5 - - - B4 A4 G4 A4', 'G4 - - - E4 - - -',
  'B4 - D5 - E5 D5 G5 -', 'F#5 - E5 D5 - - A4 B4', 'C5 - E5 - D5 C5 B4 A4', 'G4 - - - A4 - B4 -',
].join(' | ');
const ALT_ORGAN = rep(`${ALT_V.Em} - - - | ${ALT_V.Em} - - - | ${ALT_V.C} - - - | ${ALT_V.D} - - -`, 2) + ' | ' +
  rep('G3+B3+D4 - - - | F#3+A3+D4 - - - | E3+A3+C4 - - - | E3+G3+C4 - - -', 2);
const ALT: TrackDef = {
  name: 'teenage', level: 0.24, bpm: 104, bars: 16, parts: [
    // verse riff on a crunchy electric guitar, an octave up; a real low bass underneath, locked to the kick
    { inst: guitar(false, 0.5, 8), group: 'core', div: 4, notes: rep(ALT_BASS_V, 2) + ' | ' + silent(8, 4), tr: 12 },
    { inst: funkBass, group: 'core', div: 4, notes: rep(ALT_LOW_V, 2) + ' | ' + ALT_BASS_C.replace(/(\S)!/g, '$1'), tr: -12 },
    { inst: wahGtr(0.35), group: 'core', div: 4, notes: rep(ALT_VERSE_CH.map(wahBar).join(' | '), 2) + ' | ' + silent(8, 4), tr: 12 },
    { inst: guitar(true, 0.3, 11), group: 'core', div: 4, notes: silent(8, 4) + ' | ' + ALT_GTR_C, tr: 12 },
    { inst: guitar(false, 0.22, 5), group: 'core', div: 2, notes: ALT_LEAD },
    { inst: organ, group: 'hype', div: 1, notes: ALT_ORGAN },
    { inst: kick({ f0: 150, f1: 48, d: 0.22, lvl: 1.2, click: 0.25 }), group: 'drums', div: 4,
      notes: rep('X . . . . . . x . . X . . . . .', 8) + ' | ' + rep('X . . . . . X . X . X . . . . .', 8) },
    { inst: snare(1.4), group: 'drums', div: 4,
      notes: rep('. . . . X . . o . o . . X . . o', 7) + ' | . . . . X . . o . o . . X X X X | ' + rep('. . . . X . . . . . . . X . . .', 7) + ' | . . . . X . . . X . X . X X X X' },
    { inst: hit({ type: 'highpass', f: 8000, q: 0.7, d: 0.04, lvl: 0.9 }), group: 'drums', div: 4,
      notes: rep('x o x o x o x o x o x o x o x o', 8) + ' | ' + rep('. . . . . . . . . . . . . . . .', 8) },
    { inst: hit({ type: 'highpass', f: 6000, q: 0.6, d: 0.35, lvl: 0.4 }), group: 'drums', div: 2,
      notes: rep('. . . . . . . .', 8) + ' | ' + rep('x x x x x x x x', 8) },
    { inst: hit({ type: 'highpass', f: 4500, q: 0.5, d: 1.5, lvl: 0.32 }), group: 'drums', div: 1,
      notes: 'X . . . | ' + rep('. . . .', 7) + ' | ' + rep('X . . . | . . . .', 4) },
    { inst: hit({ type: 'highpass', f: 7000, q: 0.7, d: 0.22, lvl: 0.3 }), group: 'hype', div: 4, notes: rep('. . . . . . x . . . . . . . x .', 16) },
  ],
};

// adult: headbanger metal in drop-B (written in E, played tr -5), 120 bpm — big riff, huge backbeat, guitar up front.
const TUNE = -5;
const RA = [
  'E2 - - E2! E2! . E2! E2! G2 - - E2! E2! . F2 -',
  'E2 - - E2! E2! . E2! E2! A2 - - G2 - - F2 -',
  'E2 - - E2! E2! . E2! E2! G2 - - E2! E2! . F2 -',
  'E2 - - E2! E2! . E2! E2! G2 - - E2! Bb2 - A2 -',
].join(' | ');
const RB = [
  'E2 - - - - - - - G2 - - - - - E2! E2!', 'C3 - - - - - - - D3 - - - - - - -',
  'E2 - - - - - - - G2 - - - - - E2! E2!', 'A2 - - - - - G2 - F2 - - - E2! E2! E2! E2!',
].join(' | ');
const GTR = [RA, RA, RB, RA].join(' | ');
const LICK = [
  'E5 G5 A5 G5 E5 G5 A5 B5 D6 B5 A5 G5 A5 - - -', 'E5 G5 A5 Bb5 A5 G5 E5 D5 E5 - - - G5 - E5 -',
  'E5 G5 A5 G5 E5 G5 A5 B5 D6 E6 D6 B5 D6 - E6 -', 'E6 - - - D6 B5 A5 G5 A5 G5 E5 D5 E5 - - -',
].join(' | ');
const SOLO = silent(12, 4) + ' | ' + LICK;
const MET_KICK = rep('X . . . . . X . X . . . . . . .', 8) + ' | ' + rep('X . . . X . . . X . . . X . . .', 4) + ' | ' + rep('X . . . . . X . X . . . . . . .', 4);
/** a bass line that plays on the kick's hits, taking the note the riff is on at that moment, held until just before the next hit */
function lockTo(kickStr: string, riffStr: string) {
  const tk = (x: string) => x.split(/\s+/).filter(t => t && t !== '|');
  const k = tk(kickStr), r = tk(riffStr), out: string[] = [];
  let note = 'E2';
  for (let i = 0; i < k.length; i++) {
    if (r[i] !== '.' && r[i] !== '-') note = r[i].replace('!', '');
    if (k[i] !== '.') out.push(note);
    else out.push(k[i + 1] && k[i + 1] !== '.' ? '.' : out.length && out[out.length - 1] !== '.' ? '-' : '.');
  }
  return out.join(' ');
}
const MET: TrackDef = {
  name: 'adult', level: 0.14, bpm: 120, bars: 16, parts: [
    // riff an octave up in electric-guitar range; a low bass (B1) hits with the kick on the riff's roots
    { inst: guitar(true, 0.42), group: 'core', div: 4, notes: GTR, tr: TUNE + 12 },
    { inst: metalBass, group: 'core', div: 4, notes: lockTo(MET_KICK, GTR), tr: TUNE, vol: 1.5 },
    { inst: guitar(false, 0.24), group: 'core', div: 4, notes: SOLO, tr: TUNE },
    { inst: guitar(false, 0.13), group: 'hype', div: 4, notes: SOLO, tr: TUNE - 5 }, // parallel fourths below
    // headbang groove: kick on 1 and the "and" of 2, stomp in the big section
    { inst: bigKick({ lvl: 2, d: 0.28, sub: 1.3, click: 1.1 }), group: 'drums', div: 4,
      notes: MET_KICK },
    { inst: bigKick({ lvl: 0.8, d: 0.12, sub: 0.3, click: 0.7 }), group: 'hype', div: 4, notes: rep('x x x x x x x x x x x x x x x x', 16) },
    { inst: snare(2.2, 0.34), group: 'drums', div: 4,
      notes: rep('. . . . X . . . . . . . X . . .', 7) + ' | . . . . X . . . . . . . X . X X | ' + rep('. . . . X . . . . . . . X . . .', 3) + ' | . . . . X . . . X . X . X X X X | ' + rep('. . . . X . . . . . . . X . . .', 4) },
    { inst: hit({ type: 'highpass', f: 4500, q: 0.5, d: 1.6, lvl: 0.32 }), group: 'drums', div: 1,
      notes: rep('X . . . | . . . .', 4) + ' | ' + rep('X . . .', 4) + ' | ' + rep('X . . . | . . . .', 2) },
    { inst: hit({ type: 'highpass', f: 8500, q: 0.7, d: 0.06, lvl: 0.5 }), group: 'drums', div: 2, notes: rep('x x x x x x x x', 16) },
  ],
};

/** for offline balance checks: render only part #solo of each track */
export const musicDebug = { solo: -1, teen: 'alt' as 'alt' | 'punk' | '80s' };

/** Backyard: 90s alt-rock by default; the pop-punk (PUNK) and 80s synth-pop (POP) takes are kept as alternatives */
const trackFor = (id: TierId) => id === 'Sandbox' ? KID : id === 'Backyard' ? { alt: ALT, punk: PUNK, '80s': POP }[musicDebug.teen] : MET;

// ---------- engine ----------
const LOOKAHEAD = 0.3, FADE = 1.5;
/** overall music volume (tracks are levelled to ~0.025 RMS here, about 10 dB under a working diesel) */
const BASE_VOL = 0.25;
interface Running { def: TrackDef; spb: number; loop: number; evs: { ev: Ev; play: Play }[]; gain: GainNode; groups: Record<Group, GainNode>; start: number; until: number; stopAt: number }

let c: BaseAudioContext | null = null;
let bus: GainNode, out: GainNode, kitNoise: AudioBuffer;
let playing: Running[] = [];
let tier: TierId = 'Sandbox';
let mode: MusicMode = 'menu';
let work = 0;
let on = (() => { try { return localStorage.getItem('shifter.music') !== '0'; } catch { return true; } })();
const lastTarget = new Map<AudioParam, number>();

function attach(cx: BaseAudioContext) {
  c = cx; playing = []; lastTarget.clear();
  out = cx.createGain(); out.gain.value = on ? BASE_VOL : 0; out.connect(cx.destination);
  const comp = cx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.15;
  comp.connect(out);
  bus = cx.createGain(); bus.gain.value = 1; bus.connect(comp);
  kitNoise = cx.createBuffer(1, cx.sampleRate * 2, cx.sampleRate);
  const d = kitNoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startTrack(tier, 0.02);
}

function startTrack(id: TierId, fadeIn: number) {
  const cx = c!, def = trackFor(id), spb = 60 / def.bpm;
  const g = cx.createGain(); g.connect(bus);
  const now = cx.currentTime;
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(def.level, now + fadeIn);
  const groups = { core: gain(cx, g, 1), drums: gain(cx, g, mode === 'menu' ? 0 : 1), hype: gain(cx, g, 0) } as Record<Group, GainNode>;
  // per-track echo (pop lead, plucks)
  const dIn = cx.createGain(); dIn.gain.value = def.delay ? 0.28 : 0;
  const dl = cx.createDelay(2); dl.delayTime.value = (def.delay ?? 0.5) * spb;
  const fb = gain(cx, dl, 0.32); const dlp = filt(cx, 'lowpass', 3000, 0.7, fb);
  dIn.connect(dl); dl.connect(dlp); dlp.connect(g);
  const kit: Kit = { noise: kitNoise, delay: dIn };
  const evs: Running['evs'] = [];
  for (const [i, p] of def.parts.entries()) {
    if (musicDebug.solo >= 0 && i !== musicDebug.solo) continue;
    const vol = gain(cx, groups[p.group], p.vol ?? 1);
    const play = p.inst(cx, vol, kit);
    for (const ev of parse(p, def.bars)) evs.push({ ev, play });
  }
  evs.sort((a, b) => a.ev.beat - b.ev.beat);
  const start = now + 0.05;
  playing.push({ def, spb, loop: def.bars * 4, evs, gain: g, groups, start, until: 0, stopAt: Infinity });
}

function schedule(r: Running, now: number) {
  const horizon = Math.min(now + LOOKAHEAD, r.stopAt);
  const nowBeat = (now - r.start) / r.spb;
  if (r.until < nowBeat - 0.25) r.until = Math.max(0, nowBeat); // we were starved (hidden tab); skip rather than burst
  const to = (horizon - r.start) / r.spb;
  if (to <= r.until) return;
  for (let k = Math.floor(r.until / r.loop); k <= Math.floor(to / r.loop); k++) {
    for (const { ev, play } of r.evs) {
      const b = k * r.loop + ev.beat;
      if (b < r.until || b >= to) continue;
      const swung = r.def.swing && Math.abs((ev.beat % 1) - 0.5) < 1e-6 ? r.def.swing : 0;
      const t = r.start + (b + swung) * r.spb;
      if (t < now - 0.02) continue;
      play(Math.max(t, now), ev, r.spb);
    }
  }
  r.until = to;
}

function target(p: AudioParam, v: number, tau: number) {
  if (Math.abs((lastTarget.get(p) ?? -1) - v) < 0.01) return;
  lastTarget.set(p, v); p.setTargetAtTime(v, c!.currentTime, tau);
}

/** tier change: crossfade to that tier's track */
export function musicTier(id: TierId) {
  if (id === tier && (!c || playing.some(r => r.stopAt === Infinity))) return;
  tier = id;
  if (!c) return;
  const now = c.currentTime;
  for (const r of playing) if (r.stopAt === Infinity) {
    r.gain.gain.cancelScheduledValues(now); r.gain.gain.setValueAtTime(r.gain.gain.value, now); r.gain.gain.linearRampToValueAtTime(0, now + FADE);
    r.stopAt = now + FADE;
  }
  startTrack(id, FADE);
}

export function musicOn() { return on; }
export function toggleMusic() {
  on = !on;
  try { localStorage.setItem('shifter.music', on ? '1' : '0'); } catch { /* private mode */ }
  if (c) target(out.gain, on ? BASE_VOL : 0, 0.15);
  showIndicator(true);
}

let padWas = false;
/** call every frame. work: 0..1, how hard the machine is labouring (brings in the extra layer) */
export function musicUpdate(m: MusicMode, w = 0, dt = 1 / 60) {
  const cx = audioCtx();
  if (pollPad()) toggleMusic();
  if (!cx) return;
  if (cx !== c) attach(cx);
  mode = m;
  work += (w - work) * Math.min(1, dt / (w > work ? 0.4 : 2.5));
  const now = cx.currentTime;
  for (const r of playing) {
    target(r.groups.drums.gain, mode === 'menu' ? 0 : 1, 0.5);
    target(r.groups.hype.gain, mode === 'menu' ? 0 : Math.max(0, Math.min(1, (work - 0.2) / 0.4)), 0.3);
    schedule(r, now);
  }
  playing = playing.filter(r => {
    if (now < r.stopAt + 0.5) return true;
    r.gain.disconnect(); return false;
  });
  showIndicator(false);
}

// ---------- M key, d-pad up, and a little HUD button ----------
function pollPad() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
  let down = false;
  for (const p of navigator.getGamepads()) if (p?.buttons[12]?.pressed) down = true;
  const edge = down && !padWas; padWas = down; return edge;
}
let btn: HTMLButtonElement | null = null, flashT = 0;
function showIndicator(flash: boolean) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'musicBtn';
    btn.title = 'Music on/off (M, or d-pad up)';
    // under the clock, top right: top-centre is where the crew buttons go on multi-machine jobs
    btn.style.cssText = 'position:fixed;top:88px;right:18px;z-index:5;font:800 13px Nunito,sans-serif;' +
      'background:rgba(255,246,227,.92);border:3px solid #2b2118;border-radius:10px;padding:3px 10px;cursor:pointer;box-shadow:3px 3px 0 #2b2118;opacity:.75';
    btn.onclick = e => { e.stopPropagation(); toggleMusic(); btn!.blur(); };
    document.body.appendChild(btn);
  }
  if (flash) flashT = performance.now() + 1500;
  const label = (on ? '♪' : '♪̸') + (performance.now() < flashT ? (on ? ' music on' : ' music off') : '') + ' <kbd style="font-size:10px;opacity:.6">M</kbd>';
  if (btn.dataset.l !== label) { btn.dataset.l = label; btn.innerHTML = label; btn.style.textDecoration = on ? 'none' : 'line-through'; }
}
if (typeof addEventListener !== 'undefined') addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) toggleMusic(); });
