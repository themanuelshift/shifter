# Listen by numbers: peak, clipped samples, DC offset, RMS over time, and the loudest moments, for one or more WAVs.
# usage: python tools/sound/stats.py a.wav [b.wav ...] [--win 0.1] [--log]   (--log: print the RMS/peak timeline)
# With a <name>.log.json beside a WAV (from record.mjs), each loud moment lists the cues started in the 1.5 s before it.
import sys, json, os
import numpy as np
from scipy.io import wavfile

args = [a for a in sys.argv[1:] if not a.startswith('--')]
win = float(sys.argv[sys.argv.index('--win') + 1]) if '--win' in sys.argv else 0.1
if '--win' in sys.argv: args.remove(sys.argv[sys.argv.index('--win') + 1])
db = lambda x: 20 * np.log10(max(float(x), 1e-9))

for f in args:
    sr, x = wavfile.read(f)
    if np.issubdtype(x.dtype, np.integer): x = x / 32768.0
    x = x.astype(np.float64)
    if x.ndim == 1: x = x[:, None]
    m = np.abs(x).max(axis=1)   # per frame, the louder channel
    n = len(m); W = int(sr * win); nw = n // W
    rms = np.sqrt((x[:nw * W] ** 2).mean(axis=1).reshape(nw, W).mean(axis=1))
    pk = m[:nw * W].reshape(nw, W).max(axis=1)
    clip99 = int((m >= 0.99).sum()); over1 = int((m > 1.0).sum())
    dc = x.mean(axis=0)
    # hiss: the share of each window's energy above 4 kHz (a voice sits mostly under 4 kHz; distortion and noise don't)
    mono = x.mean(axis=1)[:nw * W].reshape(nw, W)
    P = np.abs(np.fft.rfft(mono * np.hanning(W), axis=1)) ** 2; fr = np.fft.rfftfreq(W, 1 / sr)
    hiss = 100 * P[:, fr > 4000].sum(axis=1) / (P.sum(axis=1) + 1e-20)
    loud = rms > rms.max() * 0.1
    print(f'== {f}  {n / sr:.2f}s @ {sr}')
    print(f'  peak {m.max():.3f} ({db(m.max()):+.1f} dBFS)  samples |x|>=0.99: {clip99}  >1.0: {over1}  '
          f'RMS {db(np.sqrt((x ** 2).mean())):+.1f} dBFS  max {win:g}s-RMS {db(rms.max()):+.1f} dBFS  DC {", ".join(f"{d:+.4f}" for d in dc)}  '
          f'crest {db(m.max()) - db(np.sqrt((x[m > 0] ** 2).mean()) if (m > 0).any() else 1e-9):.1f} dB  '
          f'hiss >4kHz {(hiss[loud] * rms[loud] ** 2).sum() / (rms[loud] ** 2).sum():.1f}%')
    log = f[:-4] + '.log.json'
    ev = json.load(open(log)) if os.path.exists(log) else []
    worst = np.argsort(-pk)[:6]
    for w in sorted(worst):
        t = w * win
        near = [f"{e['name']}({e['kind']}@{e['t']:.2f})" for e in ev if t - 1.5 <= e['t'] <= t + win and e['kind'] in ('say', 'fx', 'loop-start', 'synth')]
        print(f'  {t:5.2f}s  peak {pk[w]:.3f}  rms {db(rms[w]):+.1f}  hiss {hiss[w]:4.1f}%  {" ".join(near[-6:])}')
    if '--log' in sys.argv:
        for i in range(nw):
            bar = '#' * int(max(0, db(rms[i]) + 60) / 2)
            print(f'  {i * win:5.2f} rms {db(rms[i]):+6.1f} pk {pk[i]:.3f} hiss {hiss[i]:4.1f}% {"CLIP" if pk[i] >= 0.99 else "    "} {bar}')
