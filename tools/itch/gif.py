# Assemble the itch.io GIF from captured frames (Pillow + numpy only, no extra installs).
# usage: python tools/itch/gif.py <out.gif> <width> <colors> <threshold> <spec> [<spec> ...]
#   spec = <glob>@<ms per frame>[/<step>]   e.g. ".scratch/itchframes/gifB/f_0[5-8]?_*@90"
#   frames of each spec are taken in name order (every <step>th one) and shown <ms> each; the last frame holds 1.5 s.
# One global palette (no colour flicker). Each frame only redraws the pixels that moved: anything within
# <threshold> (RGB distance) of what's already on screen is left transparent, so a still camera costs very little.
import sys, glob, os
import numpy as np
from PIL import Image

out, width, colors, thr = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])
frames, durs = [], []
for spec in sys.argv[5:]:
    pat, rest = spec.rsplit('@', 1)
    ms, step = (rest.split('/') + ['1'])[:2]
    for f in sorted(glob.glob(pat))[::int(step)]:
        im = Image.open(f).convert('RGB')
        frames.append(im.resize((width, round(im.height * width / im.width)), Image.LANCZOS))
        durs.append(int(ms))
durs[-1] = 1500
W, H = frames[0].size

# the palette: colors-1 entries from a strip of sample frames, the last index is "transparent"
samples = frames[::max(1, len(frames) // 16)]
strip = Image.new('RGB', (W, H * len(samples)))
for i, f in enumerate(samples): strip.paste(f, (0, i * H))
pal_im = strip.quantize(colors=colors - 1, method=Image.Quantize.MEDIANCUT)
pal = np.array(pal_im.getpalette()[:3 * (colors - 1)], dtype=np.int32).reshape(-1, 3)
T = colors - 1
flat_pal = list(pal.flatten()) + [255, 0, 255]
flat_pal += [0] * (768 - len(flat_pal))

def nearest(rgb):
    # rgb: (N,3) int32 -> palette index per pixel (chunked to keep memory sane)
    out = np.empty(len(rgb), dtype=np.uint8)
    for s in range(0, len(rgb), 65536):
        c = rgb[s:s + 65536, None, :] - pal[None, :, :]
        out[s:s + 65536] = np.argmin((c * c).sum(-1), axis=1)
    return out

canvas = None   # what's on screen (RGB)
ims = []
for k, f in enumerate(frames):
    rgb = np.asarray(f, dtype=np.int32).reshape(-1, 3)
    idx = nearest(rgb)
    shown = pal[idx]
    if canvas is None:
        canvas = shown.copy()
    else:
        d = np.sqrt(((rgb - canvas) ** 2).sum(-1))
        keep = d < thr
        idx = idx.copy(); idx[keep] = T
        canvas[~keep] = shown[~keep]
    p = Image.frombytes('P', (W, H), idx.astype(np.uint8).tobytes())
    p.putpalette(flat_pal)
    p.info['transparency'] = T
    ims.append(p)
ims[0].save(out, save_all=True, append_images=ims[1:], duration=durs, loop=0, optimize=False, disposal=1, transparency=T)
print(out, len(ims), 'frames', round(sum(durs) / 1000, 2), 's', round(os.path.getsize(out) / 1e6, 2), 'MB', f'{W}x{H}')
