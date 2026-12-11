"""Original, seamless material tiles for the ZAP visual kit. Run: python3 scripts/make-textures.py"""
import random, pathlib
from PIL import Image, ImageDraw
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'tex'
OUT.mkdir(parents=True, exist_ok=True)
random.seed(7)

def grain(size=128):
    # speckle on transparency: sits over charcoal
    im = Image.new('RGBA', (size, size))
    px = im.load()
    for y in range(size):
        for x in range(size):
            r = random.random()
            if r < .20: px[x, y] = (255, 255, 255, random.choice((5, 8, 11)))
            elif r < .40: px[x, y] = (0, 0, 0, random.choice((14, 22, 30)))
    return im

def paper(size=192):
    # warm stock: fine tooth plus short fibres, wrapped so it tiles
    im = Image.new('RGBA', (size, size))
    px = im.load()
    for y in range(size):
        for x in range(size):
            r = random.random()
            if r < .22: px[x, y] = (110, 88, 55, random.choice((9, 14, 20)))
            elif r < .34: px[x, y] = (255, 255, 255, 60)
    d = ImageDraw.Draw(im)
    for _ in range(150):
        x, y = random.randrange(size), random.randrange(size)
        dx, dy = random.randint(-7, 7), random.randint(-3, 3)
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                d.line((x + ox, y + oy, x + dx + ox, y + dy + oy), fill=(122, 96, 58, 34), width=1)
    return im

def mesh(size=12):
    # athletic knit: offset dimples
    s = size * 4
    im = Image.new('RGBA', (s, s))
    d = ImageDraw.Draw(im)
    for cx, cy in ((s * .25, s * .25), (s * .75, s * .75)):
        r = s * .17
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(0, 0, 0, 52))
        d.arc((cx - r, cy - r + 3, cx + r, cy + r + 3), 20, 160, fill=(255, 255, 255, 40), width=3)
    return im.resize((size, size), Image.LANCZOS)

for name, im in (('grain', grain()), ('paper', paper()), ('mesh', mesh())):
    im.save(OUT / f'{name}.png', optimize=True)
    print(name, (OUT / f'{name}.png').stat().st_size, 'bytes')
