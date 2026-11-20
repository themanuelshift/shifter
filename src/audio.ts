// Tiny procedural engine + clunks. No assets needed.
let ctx: AudioContext | null = null;
let osc1: OscillatorNode, osc2: OscillatorNode, filt: BiquadFilterNode, gain: GainNode, lfo: OscillatorNode, lfoGain: GainNode;
let master: GainNode;
let tone = 1;
/** engine character per tier: >1 whiny toy motor, <1 big diesel */
export function setEngineTone(t: number) { tone = t; }

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  osc1 = ctx.createOscillator(); osc1.type = 'sawtooth';
  osc2 = ctx.createOscillator(); osc2.type = 'square';
  filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 400; filt.Q.value = 4;
  gain = ctx.createGain(); gain.gain.value = 0;
  osc1.connect(filt); osc2.connect(filt); filt.connect(gain); gain.connect(master);
  // diesel chug: amplitude-modulate the engine at a firing rate that follows rpm
  lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 8;
  lfoGain = ctx.createGain(); lfoGain.gain.value = 0;
  lfo.connect(lfoGain); lfoGain.connect(gain.gain);
  osc1.start(); osc2.start(); lfo.start();
}

export function engine(rpm: number, load: number, on: boolean) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const f = (32 + rpm * 55 - Math.min(load, 1.5) * 8) * tone;
  osc1.frequency.setTargetAtTime(f, t, 0.05);
  osc2.frequency.setTargetAtTime(f * 0.5 + 1.5, t, 0.05);
  filt.frequency.setTargetAtTime((250 + rpm * 700 + load * 200) * Math.sqrt(tone), t, 0.05);
  const base = on ? 0.05 + rpm * 0.05 : 0;
  gain.gain.setTargetAtTime(base, t, 0.1);
  lfoGain.gain.setTargetAtTime(base * (0.7 - rpm * 0.3), t, 0.1);
  lfo.frequency.setTargetAtTime((6 + rpm * 22 - Math.min(load, 1.5) * 4) * tone, t, 0.05);
}

function noiseBurst(dur: number, freq: number, vol: number) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master); src.start();
}

export const sfx = {
  shift: () => noiseBurst(0.08, 1800, 0.6),
  clunk: () => noiseBurst(0.15, 300, 0.8),
  stall: () => { noiseBurst(0.4, 120, 1.0); noiseBurst(0.2, 900, 0.3); },
  plop: (v = 0.3) => noiseBurst(0.12, 700, v),
  horn: () => {
    if (!ctx) return;
    [0, 0.16].forEach(dt => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), f = ctx!.createBiquadFilter();
      o.type = 'square'; o.frequency.value = 520; f.type = 'lowpass'; f.frequency.value = 1400;
      const t = ctx!.currentTime + dt;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.01); g.gain.setValueAtTime(0.09, t + 0.11); g.gain.linearRampToValueAtTime(0, t + 0.13);
      o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t + 0.15);
    });
  },
  slide: (amt: number) => noiseBurst(0.25, 500, Math.min(0.25, amt * 0.4)),
  win: () => {
    if (!ctx) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      const t = ctx!.currentTime + i * 0.12;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.45);
    });
  },
};
