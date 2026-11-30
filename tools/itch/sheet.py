# Contact sheets of captured frames, to pick the best moments by eye.
# usage: python tools/itch/sheet.py <dir> [prefix] [cols] [thumbW] [perSheet]   -> <dir>/sheet_<n>.jpg
import sys, os, glob
from PIL import Image, ImageDraw

d = sys.argv[1]
prefix = sys.argv[2] if len(sys.argv) > 2 else 'f_'
cols = int(sys.argv[3]) if len(sys.argv) > 3 else 4
tw = int(sys.argv[4]) if len(sys.argv) > 4 else 400
per = int(sys.argv[5]) if len(sys.argv) > 5 else 20
files = sorted(f for f in glob.glob(os.path.join(d, prefix + '*')) if f.lower().endswith(('.png', '.jpg')) and 'sheet_' not in f)
for old in glob.glob(os.path.join(d, f'sheet_{prefix}*.jpg')): os.remove(old)
for s in range(0, len(files), per):
    chunk = files[s:s + per]
    ims = [Image.open(f).convert('RGB') for f in chunk]
    th = int(tw * ims[0].height / ims[0].width)
    rows = (len(ims) + cols - 1) // cols
    M = Image.new('RGB', (tw * cols, (th + 18) * rows), 'white')
    dr = ImageDraw.Draw(M)
    for i, (im, f) in enumerate(zip(ims, chunk)):
        x, y = (i % cols) * tw, (i // cols) * (th + 18)
        M.paste(im.resize((tw, th), Image.LANCZOS), (x, y))
        dr.text((x + 4, y + th + 3), os.path.basename(f), fill='black')
    M.save(os.path.join(d, f'sheet_{prefix}{s // per}.jpg'), quality=85)
    print(os.path.join(d, f'sheet_{prefix}{s // per}.jpg'))
