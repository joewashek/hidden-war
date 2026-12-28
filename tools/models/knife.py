"""Commando knife, Fairbairn-Sykes.

Sources say raiders carried knives at Vemork but name no type, so this design is our choice. See
docs/missions/vemork.md. Documented: 175 mm blade on an early example
(https://westhighlandmuseum.org.uk/object/?itemid=296) and 28 to 29.5 cm overall
(https://emuseum.aberdeencity.gov.uk/objects/102547/commando-daggerfairbairnsykes-fighting-knufe).
Our estimates: widths, thicknesses, colours. The grip is chequered, because ringed grips came later.
"""
import math
import os
import sys

import numpy as np

sys.path.append(os.path.dirname(__file__))
import gun
import kit
from gun import Gun

HILT, LENGTH = 0.1115, 0.2865
HANDLE = [(0.0030, 0.0), (0.0062, 0.0015), (0.0070, 0.0050), (0.0070, 0.0085), (0.0062, 0.0105), (0.0082, 0.0180), (0.0088, 0.0300),
          (0.0084, 0.0480), (0.0080, 0.0620), (0.0086, 0.0800), (0.0084, 0.0950), (0.0070, 0.1045), (0.0066, 0.1100)]
STEEL, EDGE = np.array((0.075, 0.078, 0.082)), np.array((0.30, 0.30, 0.295))
BRASS, HOLLOW = np.array((0.060, 0.052, 0.040)), np.array((0.016, 0.014, 0.012))  # blackened


def build(fine, materials):
    g = Gun(2 if fine else 1, (0.066, 0.0), materials, ["body"])

    sides, count = (120, 240) if fine else (12, 0)
    radii, spots = zip(*HANDLE)
    rings, colors = [], []
    for s in (np.linspace(0, spots[-1], count) if fine else spots):
        r = np.interp(s, spots, radii)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            bump = 1.0
            if fine and 0.017 < s < 0.100:  # small raised diamonds
                bump = min(abs(math.sin(a * 11 + s * 1350)), abs(math.sin(a * 11 - s * 1350))) ** 0.6
            ring.append(g.at((r - 0.0004 * (1 - bump)) * math.cos(a), s, (r - 0.0004 * (1 - bump)) * math.sin(a)))
            colors.append(HOLLOW + (BRASS - HOLLOW) * bump)
        rings.append(ring)
    g.add("body", kit.loft("handle", rings, g.metal), colors if fine else BRASS)

    g.body("body", [(0.1092, 0.0245, -0.0245, 0.0125), (0.1100, 0.0254, -0.0254, 0.0135), (0.1112, 0.0254, -0.0254, 0.0135), (0.1120, 0.0245, -0.0245, 0.0125)],
           BRASS, square=2.0, steps=8, wood=False)

    # Blade: a long flat diamond, widest at the hilt, brighter where it was ground
    rings, colors = [], []
    for s, half, thick in ((HILT, 0.0100, 0.0031), (0.160, 0.0094, 0.0029), (0.205, 0.0083, 0.0025), (0.245, 0.0064, 0.0020), (0.270, 0.0040, 0.0013), (0.2815, 0.0018, 0.0007), (LENGTH, 0.0003, 0.0002)):
        ring = []
        for out, up in (((0, 1), (0.20, 0.80), (1, 0), (0.20, -0.80), (0, -1), (-0.20, -0.80), (-1, 0), (-0.20, 0.80)) if fine else ((0, 1), (1, 0), (0, -1), (-1, 0))):
            ring.append(g.at(out * thick, s, up * half))
            colors.append(EDGE if abs(up) == 1 else STEEL)
        rings.append(ring)
    g.add("body", kit.loft("blade", rings, g.metal), colors if fine else STEEL)
    return g.parts


gun.make("knife", build, {}, reach=0.002, sharp=32)
