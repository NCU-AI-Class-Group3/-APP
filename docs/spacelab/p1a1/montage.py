import sys
from PIL import Image, ImageDraw
# 用法：montage.py <dir> <out> <view> <variant...>  → 2 欄網格，各縮半
d, out, view, *vs = sys.argv[1:]
w, h = 650, 480
cols = 2; rows = (len(vs) + 1) // 2
sheet = Image.new('RGB', (w * cols, h * rows))
for i, v in enumerate(vs):
    im = Image.open(f'{d}/{v}-{view}.png').convert('RGB').resize((w, h), Image.LANCZOS)
    ImageDraw.Draw(im).text((8, 8), f'{v} {view}', fill=(0, 255, 120))
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(out)
