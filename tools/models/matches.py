"""A box of matches with its tray partly open, and one loose match beside it.

No source says what lit the fuses at Vemork: matches are our choice. See docs/missions/vemork.md.
Documented: a wartime box of 58 x 37 x 11 mm (https://www.iwm.org.uk/collections/item/object/30084198).
The plain label is made up, so that it doesn't pretend to be a real brand.
"""
import math
import os
import sys

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import Gun

LONG, WIDE, HIGH, CARD = 0.058, 0.037, 0.011, 0.0007
OPEN = 0.020
PAPER, LABEL, STRIKER, TRAY, WOOD, HEAD, GAP = (0.36, 0.30, 0.19), (0.20, 0.045, 0.030), (0.075, 0.035, 0.025), (0.42, 0.36, 0.26), (0.55, 0.40, 0.22), (0.16, 0.022, 0.016), (0.10, 0.065, 0.035)


def build(fine, materials):
    g = Gun(2 if fine else 1, (LONG / 2, 0), materials, ["body", "tray", "match"])
    half = WIDE / 2
    for z in ((0, CARD), (HIGH - CARD, HIGH)):
        g.box("body", (-half, half), (0, LONG), z, PAPER)
    for x in ((-half, -half + CARD), (half - CARD, half)):
        g.box("body", x, (0, LONG), (CARD, HIGH - CARD), STRIKER)
    if fine:  # a plain printed label, front and back
        for z in ((-0.0001, 0.0002), (HIGH - 0.0002, HIGH + 0.0001)):
            g.box("body", (-half + 0.0030, half - 0.0030), (0.0030, LONG - 0.0030), z, LABEL)
            z = (z[0] - 0.0001, z[1] + 0.0001)
            g.box("body", (-half + 0.0070, half - 0.0070), (0.0085, LONG - 0.0085), z, PAPER)
            z = (z[0] - 0.0001, z[1] + 0.0001)
            g.box("body", (-half + 0.0080, half - 0.0080), (0.0095, LONG - 0.0095), z, LABEL)

    inner, low, top = half - CARD * 1.6, CARD * 1.4, HIGH - CARD * 1.6
    start, end = OPEN + 0.0005, OPEN + LONG - 0.0005
    g.box("tray", (-inner, inner), (start, end), (low, low + CARD), TRAY)
    for x in ((-inner, -inner + CARD), (inner - CARD, inner)):
        g.box("tray", x, (start, end), (low + CARD, top), TRAY)
    for s in ((start, start + CARD), (end - CARD, end)):
        g.box("tray", (-inner + CARD, inner - CARD), s, (low + CARD, top), TRAY)

    def match(part, x, s, z, thick=0.0010, length=0.047):
        neck = s + length - 0.0036
        g.box(part, (x - thick, x + thick), (s, neck), (z - thick, z + thick), WOOD)
        rings = [[g.at(x + r * math.cos(a), d, z + r * math.sin(a)) for a in (2 * math.pi * k / 8 for k in range(8))]
                 for d, r in ((neck - 0.0003, 0.0014), (neck + 0.0012, 0.0018), (neck + 0.0028, 0.0016), (neck + 0.0038, 0.0007))]
        g.add(part, kit.loft("head", rings, g.metal), HEAD)
    # A few whole matches lie on a flat layer. The rest are painted onto that layer.
    bed = low + CARD + 0.0042
    g.box("tray", (-inner + CARD, inner - CARD), (start + CARD, end - CARD), (low + CARD, bed), GAP)
    if fine:
        for k in range(13):
            x, far = -inner + CARD + 0.0014 + k * 0.00252, end - CARD - 0.0015 - 0.0012 * ((k * 7) % 5) / 5
            g.box("tray", (x - 0.0010, x + 0.0010), (start + CARD, far - 0.0030), (bed - 0.0002, bed + 0.0001), WOOD)
            g.box("tray", (x - 0.0012, x + 0.0012), (far - 0.0030, far), (bed - 0.0002, bed + 0.0001), HEAD)
    for x, s in ((-0.0085, 0.0035), (0.0020, 0.0050), (0.0092, 0.0028)):
        match("tray", x, start + s, bed + 0.0012)
    match("match", -half - 0.012, 0.006, 0.0018)
    return g.parts


at = Gun(1, (LONG / 2, 0), None, []).at
gun.make("matches", build, {"tray": at(0, OPEN + LONG / 2, 0), "match": at(-WIDE / 2 - 0.012, 0.006, 0.0018)}, reach=0.0012)
