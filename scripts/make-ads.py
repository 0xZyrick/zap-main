"""Builds the pitch-side ad boards from the banners in scripts/assets/ads/.
Each banner is cut to a board-shaped band around its lettering (`top` and `band` are fractions of its height).
Run: python3 scripts/make-ads.py   (needs Pillow). Outputs public/sponsors/board_<north|south|west|east>.jpg"""
from PIL import Image
import os
A = os.path.join(os.path.dirname(__file__), 'assets', 'ads'); OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sponsors')
W, H = 1280, 175  # one board tile; three tiles stay under the 4096 px texture limit of older phones
BANNERS = {'zap': dict(top=165, band=308, full=701), 'starknet': dict(top=196, band=297, full=724), 'wippo': dict(top=172, band=320, full=724)}

def tile(name):
    b = BANNERS[name]; im = Image.open(f'{A}/{name}.jpg').convert('RGB'); k = im.height / b['full']
    cut = im.crop((0, round(b['top'] * k), im.width, round((b['top'] + b['band']) * k)))
    w = min(W, round(cut.width * H / cut.height)); out = Image.new('RGB', (W, H), cut.getpixel((2, 2)))
    out.paste(cut.resize((w, H), Image.LANCZOS), ((W - w) // 2, 0)); return out

SHEETS = {'north': ['zap', 'starknet', 'wippo'], 'south': ['wippo', 'zap', 'starknet'], 'west': ['starknet', 'wippo', 'zap'], 'east': ['zap', 'starknet', 'wippo']}
for board, names in SHEETS.items():
    sheet = Image.new('RGB', (W * len(names), H))
    for i, n in enumerate(names): sheet.paste(tile(n), (i * W, 0))
    sheet.save(f'{OUT}/board_{board}.jpg', quality=90)
print('ok')
