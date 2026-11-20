# python tools/montage.py out.png scale a.png b.png ... (grid, 2 columns) — for quick visual comparisons
import sys
from PIL import Image, ImageDraw
out, scale, files = sys.argv[1], float(sys.argv[2]), sys.argv[3:]
ims = [Image.open(f).convert('RGB') for f in files]
w, h = int(ims[0].width * scale), int(ims[0].height * scale)
cols = 2 if len(ims) > 1 else 1
rows = (len(ims) + cols - 1) // cols
M = Image.new('RGB', (w * cols, h * rows), 'white')
for i, (im, f) in enumerate(zip(ims, files)):
    x, y = (i % cols) * w, (i // cols) * h
    M.paste(im.resize((w, h), Image.LANCZOS), (x, y))
    ImageDraw.Draw(M).text((x + 6, y + h - 16), f.split('/')[-1], fill='white')
M.save(out)
