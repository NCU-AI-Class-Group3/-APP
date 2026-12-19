"""前後對照拼圖：python -I montage.py <beforeDir> <afterDir> <out.jpg>（檔名 p1a1-<view>.png / p1b-<view>.png）"""
import sys
from PIL import Image, ImageDraw, ImageFont
font = ImageFont.truetype('C:/Windows/Fonts/msjh.ttc', 15)
before, after, out = sys.argv[1:4]
views = [("fulldisk", "全日面 d4（對準活動區）"), ("spotGroup", "黑子群 d1.35"), ("spot", "黑子特寫 d1.1"), ("granule", "米粒特寫 d1.05"), ("limb", "臨邊 d2")]
W, H = 650, 480
sheet = Image.new("RGB", (W * 2 + 30, (H + 36) * len(views) + 40), (16, 16, 20))
d = ImageDraw.Draw(sheet)
d.text((10, 8), "BEFORE  P1A.1 (a7dfc6f)", fill=(220, 220, 220), font=font); d.text((W + 30, 8), "AFTER  P1B", fill=(220, 220, 220), font=font)
for i, (v, label) in enumerate(views):
    y = 30 + i * (H + 36)
    for j, (dr, tag) in enumerate(((before, "p1a1"), (after, "p1b"))):
        im = Image.open(f"{dr}/{tag}-{v}.png").convert("RGB").resize((W, H), Image.LANCZOS)
        sheet.paste(im, (10 + j * (W + 10), y + 18))
    d.text((10, y), label, fill=(255, 200, 80), font=font)
sheet.save(out, quality=88)
print(out, sheet.size)
