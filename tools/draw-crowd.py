"""Draws public/crowd.jpg: a crowded beach with one penguin hiding in it. Needs Pillow. Run: python tools/draw-crowd.py"""
import math
import random
from pathlib import Path
from PIL import Image, ImageDraw

W, H, S = 2000, 1300, 2  # drawn at twice the size, then shrunk, for smooth edges
R = random.Random(12)
img = Image.new("RGB", (W * S, H * S), "#f3d59a")
d = ImageDraw.Draw(img)

SKIN = ["#f6cfae", "#e8b48c", "#c98d62", "#9b6340", "#6d432b", "#ffdcc0"]
HAIR = ["#2a1c16", "#5b3520", "#a4622c", "#e2b04a", "#c9c4bd", "#b5432a", "#17171c"]
CLOTH = ["#e8483f", "#2f7fd6", "#ffc22e", "#1fa37a", "#ff7fa3", "#7a4fc0", "#ff8a3c", "#19b5c9", "#ffffff", "#24436b", "#a6d64a"]
INK = "#2b2430"


def pts(p): return [(x * S, y * S) for x, y in p]
def oval(x, y, rx, ry, c, line=1.5): d.ellipse([(x - rx) * S, (y - ry) * S, (x + rx) * S, (y + ry) * S], fill=c, outline=INK if line else None, width=int(line * S))
def poly(p, c, line=1.5):
    d.polygon(pts(p), fill=c)
    if line: d.line(pts(p + [p[0]]), fill=INK, width=int(line * S), joint="curve")
def limb(p, c, w):
    for color, width in ((INK, w + 3), (c, w)):
        d.line(pts(p), fill=color, width=int(width * S), joint="curve")
        for x, y in p: d.ellipse([(x - width / 2) * S, (y - width / 2) * S, (x + width / 2) * S, (y + width / 2) * S], fill=color)
def shadow(x, y, r): d.ellipse([(x - r) * S, (y - r * .28) * S, (x + r) * S, (y + r * .28) * S], fill="#dcb877")


def head(x, y, skin, k):
    r = 11 * k
    hair, style = R.choice(HAIR), R.randrange(6)
    if style == 0: poly([(x - r - 3 * k, y - 2 * k), (x + r + 3 * k, y - 2 * k), (x + r + 5 * k, y + 17 * k), (x + 6 * k, y + 13 * k), (x - 6 * k, y + 13 * k), (x - r - 5 * k, y + 17 * k)], hair)  # long hair
    if style == 1: oval(x, y - r - 3 * k, 6 * k, 6 * k, hair)  # bun
    oval(x, y, r, r, skin)
    if style < 4: d.pieslice([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], 180, 360, fill=hair, outline=INK, width=int(1.5 * S))
    if style == 4:  # sun hat
        c = R.choice(CLOTH + ["#f0d890"] * 4)
        oval(x, y - 5 * k, r * 1.75, 4.5 * k, c); d.pieslice([(x - r) * S, (y - r - 5 * k) * S, (x + r) * S, (y + r - 5 * k) * S], 180, 360, fill=c, outline=INK, width=int(1.5 * S))
    if style == 5:  # cap
        c = R.choice(CLOTH)
        d.pieslice([(x - r) * S, (y - r - k) * S, (x + r) * S, (y + r - k) * S], 180, 360, fill=c, outline=INK, width=int(1.5 * S)); limb([(x, y - k), (x + 15 * k, y - k)], c, 3 * k)
    for sx in (-4, 4): oval(x + sx * k, y + 2 * k, 1.4 * k, 1.7 * k, INK, 0)
    d.arc([(x - 4 * k) * S, (y + 1 * k) * S, (x + 4 * k) * S, (y + 7 * k) * S], 20, 160, fill=INK, width=int(1.4 * S))


def person(x, y, k=1.0):
    """Standing, with feet at x, y."""
    skin, top, low = R.choice(SKIN), R.choice(CLOTH), R.choice(CLOTH)
    shadow(x, y, 20 * k)
    step = R.uniform(4, 10) * k
    for sx in (-1, 1): limb([(x + sx * 5 * k, y - 32 * k), (x + sx * step, y - 2 * k)], skin, 7 * k)
    hip, neck = y - 30 * k, y - 66 * k
    pose = R.randrange(5)
    arm = {0: [(-19, 22), (-17, 40)], 1: [(-24, 2), (-28, -20)], 2: [(-21, 16), (-8, 27)], 3: [(-26, 10), (-40, 6)], 4: [(-18, 22), (-22, 38)]}
    for sx, a in ((1, arm[pose]), (-1, arm[R.choice([0, 0, 4, pose])])):
        limb([(x + sx * 10 * k, neck + 6 * k)] + [(x + sx * -ax * k, neck + ay * k) for ax, ay in a], skin, 6 * k)
    body = [(x - 12 * k, neck), (x + 12 * k, neck), (x + 13 * k, hip), (x - 13 * k, hip)]
    if R.random() < .3: body[2:] = [(x + 19 * k, hip + 10 * k), (x - 19 * k, hip + 10 * k)]  # a dress
    poly(body, top)
    if R.random() < .3:
        for i in range(1, 4): limb([(x - 10 * k, neck + i * 9 * k), (x + 10 * k, neck + i * 9 * k)], low, 1)
    if len(body) == 4 and body[2][0] < x + 15 * k: poly([(x - 13 * k, hip - 3 * k), (x + 13 * k, hip - 3 * k), (x + 13 * k, hip + 11 * k), (x + 1 * k, hip + 11 * k), (x, hip + 5 * k), (x - k, hip + 11 * k), (x - 13 * k, hip + 11 * k)], low)
    head(x, neck - 12 * k, skin, k)
    if pose == 3: ax = x + 40 * k; poly([(ax - 5 * k, neck + 2 * k), (ax + 5 * k, neck + 2 * k), (ax, neck + 16 * k)], "#d99a4e"); oval(ax, neck - 3 * k, 7 * k, 7 * k, R.choice(["#ffb3c7", "#fff3d0", "#8a5a3a", "#bfe8c4"]))


def sunbather(x, y):
    a, b = R.sample(CLOTH, 2)
    poly([(x - 58, y - 20), (x + 48, y - 20), (x + 58, y + 16), (x - 48, y + 16)], a)
    for i in range(-2, 3): poly([(x + i * 20 - 6, y - 20), (x + i * 20 + 1, y - 20), (x + i * 20 + 9, y + 16), (x + i * 20 + 2, y + 16)], b, 0)
    skin = R.choice(SKIN)
    limb([(x + 8, y - 3), (x + 46, y - 6)], skin, 7); limb([(x + 8, y + 4), (x + 48, y + 6)], skin, 7)
    limb([(x - 22, y - 7), (x - 6, y - 17)], skin, 6)
    limb([(x - 20, y), (x + 8, y)], R.choice(CLOTH), 17)
    oval(x - 38, y, 11, 11, skin); d.pieslice([(x - 49) * S, (y - 11) * S, (x - 27) * S, (y + 11) * S], 90, 270, fill=R.choice(HAIR))
    limb([(x - 40, y - 5), (x - 40, y + 5)], INK, 2)


def umbrella(x, y):
    a, b = R.choice(CLOTH[:8]), R.choice(["#ffffff", "#ffe9b0"])
    shadow(x + 14, y, 60); limb([(x, y), (x, y - 120)], "#f5efe2", 4)
    r, top, low = 74, y - 152, y - 98
    def rib(i):  # from the tip down to the rim, bulging like stretched cloth
        end = -r * math.cos(math.pi * i / 6)
        return [(x + end * math.sin(u * math.pi / 16), top + (low - top) * (1 - math.cos(u * math.pi / 16))) for u in range(9)]
    for i in range(6):
        left, right = rib(i), rib(i + 1)
        dip = ((left[-1][0] + right[-1][0]) / 2, low - 7)
        poly(left + [dip] + right[::-1], b if i % 2 else a)
    oval(x, top - 2, 4, 5, a)


def ball(x, y):
    shadow(x, y + 13, 14); oval(x, y, 15, 15, "#ffffff")
    for i, c in enumerate(R.sample(CLOTH[:8], 3)): d.pieslice([(x - 14) * S, (y - 14) * S, (x + 14) * S, (y + 14) * S], i * 120, i * 120 + 60, fill=c)


def castle(x, y):
    shadow(x, y, 44); sand = "#d9a95a"
    for cx, h in ((-26, 34), (26, 34), (0, 52)):
        poly([(x + cx - 13, y - h), (x + cx + 13, y - h), (x + cx + 15, y), (x + cx - 15, y)], sand)
        for i in (-10, 0, 10): poly([(x + cx + i - 3, y - h - 6), (x + cx + i + 3, y - h - 6), (x + cx + i + 3, y - h), (x + cx + i - 3, y - h)], sand)
    limb([(x, y - 58), (x, y - 80)], INK, 1); poly([(x, y - 80), (x + 18, y - 74), (x, y - 67)], "#e8483f")


def dog(x, y):
    c = R.choice(["#8a5a3a", "#d9b27c", "#4a3a35", "#f2ece0"]); shadow(x, y, 26)
    for i in (-14, -8, 10, 16): limb([(x + i, y - 14), (x + i, y - 2)], c, 5)
    limb([(x - 16, y - 20), (x - 28, y - 34)], c, 4); limb([(x - 13, y - 19), (x + 14, y - 19)], c, 15)
    oval(x + 24, y - 30, 10, 9, c); oval(x + 33, y - 28, 5, 4, c); oval(x + 37, y - 29, 2, 2, INK, 0); oval(x + 18, y - 32, 4, 8, INK, 0); oval(x + 26, y - 33, 1.6, 1.6, INK, 0)


def lifeguard(x, y):
    for sx in (-1, 1): limb([(x + sx * 30, y - 130), (x + sx * 46, y)], "#fdf6e8", 7)
    for h in (30, 65, 100): limb([(x - 42 + h * .1, y - h), (x + 42 - h * .1, y - h)], "#fdf6e8", 5)
    poly([(x - 38, y - 140), (x + 38, y - 140), (x + 38, y - 126), (x - 38, y - 126)], "#e8483f"); person(x, y - 136, .95)


def ice_cream(x, y):
    shadow(x, y, 80); limb([(x + 44, y - 70), (x + 44, y - 170)], "#fdf6e8", 5)
    poly([(x - 66, y - 72), (x + 66, y - 72), (x + 60, y - 12), (x - 60, y - 12)], "#ff9fbb"); poly([(x - 70, y - 82), (x + 70, y - 82), (x + 70, y - 70), (x - 70, y - 70)], "#fdf6e8")
    for sx in (-36, 36): oval(x + sx, y - 8, 17, 17, "#fdf6e8"); oval(x + sx, y - 8, 5, 5, INK)
    poly([(x - 9, y - 50), (x + 9, y - 50), (x, y - 20)], "#d99a4e"); oval(x, y - 54, 11, 10, "#fff3d0")
    for i in range(6): poly([(x + 44 + (i - 3) * 24 * .3, y - 196), (x + 44 + (i - 2) * 24 * .3, y - 196), (x + 44 + (i - 2) * 24, y - 160), (x + 44 + (i - 3) * 24, y - 160)], "#19b5c9" if i % 2 else "#ffffff")


def penguin(x, y, k=1.0):
    shadow(x, y, 20 * k)
    for sx in (-1, 1): oval(x + sx * 8 * k, y - 2 * k, 8 * k, 4 * k, "#ff8a1f")
    for sx in (-1, 1): limb([(x + sx * 15 * k, y - 46 * k), (x + sx * 24 * k, y - 22 * k)], "#1d2230", 7 * k)
    oval(x, y - 32 * k, 20 * k, 30 * k, "#1d2230"); oval(x, y - 27 * k, 13 * k, 23 * k, "#ffffff", 0)
    oval(x, y - 66 * k, 14 * k, 14 * k, "#1d2230")
    for sx in (-1, 1): oval(x + sx * 5 * k, y - 66 * k, 5 * k, 6 * k, "#ffffff", 0); oval(x + sx * 4 * k, y - 66 * k, 2 * k, 2.4 * k, INK, 0)
    poly([(x - 5 * k, y - 62 * k), (x + 5 * k, y - 62 * k), (x, y - 54 * k)], "#ff8a1f")


# Sea, with foam where it meets the sand
SHORE = 330
def shore(x, o=0): return SHORE + 16 * math.sin(x / 130) + 8 * math.sin(x / 47) + o
for o, c in ((26, "#e0bd80"), (12, "#ffffff"), (0, "#5fd0d6"), (-70, "#35b4cc"), (-150, "#1f93bd")):
    d.polygon(pts([(0, 0)] + [(x, shore(x + o * 3, o)) for x in range(0, W + 20, 20)][:] + [(W, 0)]), fill=c)
d.rectangle([0, 0, W * S, 70 * S], fill="#bfe9f7")
for _ in range(90):
    x, y = R.uniform(0, W), R.uniform(90, 310); d.arc([x * S, y * S, (x + 26) * S, (y + 9) * S], 200, 340, fill="#d8f6f6", width=2 * S)
for x, y, c in ((180, 104, "#e8483f"), (760, 92, "#ffc22e"), (1240, 108, "#ffffff"), (1730, 96, "#ff7fa3")):
    limb([(x, y - 6), (x, y - 82)], "#fdf6e8", 3); poly([(x + 5, y - 80), (x + 5, y - 14), (x + 44, y - 14)], c); poly([(x - 5, y - 70), (x - 5, y - 14), (x - 28, y - 14)], "#fdf6e8")
    poly([(x - 38, y - 8), (x + 48, y - 8), (x + 34, y + 10), (x - 28, y + 10)], "#8a5a3a")
swim = []
for _ in range(700):
    x, y = R.uniform(30, W - 30), R.uniform(150, 295)
    if all(abs(x - a) > 62 or abs(y - b) > 34 for a, b in swim): swim.append((x, y))
for x, y in sorted(swim, key=lambda p: p[1]):
    skin = R.choice(SKIN)
    if R.random() < .3: oval(x, y + 12, 26, 11, R.choice(CLOTH)); oval(x, y + 10, 14, 5, "#35b4cc")
    elif R.random() < .6: limb([(x + 9, y + 12), (x + 22, y - 12)], skin, 6)
    head(x, y, skin, 1); d.arc([(x - 24) * S, (y + 5) * S, (x + 24) * S, (y + 21) * S], 10, 170, fill="#ffffff", width=2 * S)

# The beach. Big things get their places first, then people fill every gap.
things = [(1500, 640, lifeguard, 70), (420, 700, ice_cream, 100)]
HIDEOUT = (1322, 1003)
things.append((*HIDEOUT, penguin, 26))
def free(x, y, r): return all(math.hypot(x - a, (y - b) * 1.7) > r + q for a, b, _, q in things)
for kind, count, r, low in ((umbrella, 17, 62, 540), (sunbather, 26, 58, 400), (castle, 7, 44, 420), (dog, 9, 30, 400), (ball, 12, 20, 400), (person, 900, 25, 415)):
    made = tries = 0
    while made < count and tries < 14000:
        tries += 1
        x, y = R.uniform(20, W - 20), R.uniform(low, H + 40)
        if free(x, y, r): things.append((x, y, kind, r)); made += 1
for x, y, kind, _ in sorted(things, key=lambda t: t[1]): kind(x, y)

out = Path(__file__).parent.parent / "public" / "crowd.jpg"
img.resize((W, H), Image.LANCZOS).save(out, quality=78, optimize=True)
print(len(things), "things,", out.stat().st_size // 1024, "KB, penguin at", HIDEOUT)
